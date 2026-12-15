import { pool } from "@workspace/db";
import type { ModelTier } from "./iqra-llm";

/**
 * Who may ask a question, and on which model.
 *
 * In order: admins and past donors ask without limit; everyone else first uses
 * the free trial (a few Sonnet questions, within a set number of days of their
 * first question), then bought question packs, then a free question a day on the
 * cheaper model. Prices and these limits are worked out together in
 * docs/PRICING.md. The limits are settings, so they can change without a code change.
 */

export type QuestionSource = "admin" | "donor" | "trial" | "pack" | "daily";

export type Grant = { ok: true; source: QuestionSource; tier: ModelTier; usageId: string; day: string };
export type Refusal = { ok: false; status: 402; code: "quota_exhausted"; error: string };

export type QuestionStatus = {
  unlimited: boolean;
  trialLeft: number;
  trialEndsAt: string | null;
  trialQuestions: number;
  trialDays: number;
  packCredits: number;
  dailyFreeLeft: number;
  dailyFreeQuestions: number;
  dailyFreeModel: ModelTier;
};

function intSetting(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function questionLimits() {
  return {
    trialQuestions: intSetting("FREE_TRIAL_QUESTIONS", 5),
    trialDays: intSetting("FREE_TRIAL_DAYS", 90),
    dailyFree: intSetting("FREE_DAILY_QUESTIONS", 1),
    dailyFreeModel: (process.env.FREE_DAILY_MODEL === "sonnet" ? "sonnet" : "haiku") as ModelTier,
  };
}

/** UTC day, e.g. "2026-12-15": the free daily question resets when it changes. */
export function dayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

type Row = {
  trial_used: number;
  trial_started_at: Date;
  pack_credits: number;
  daily_free_day: string | null;
  daily_free_used: number;
};

function trialEnds(row: Pick<Row, "trial_started_at">, days: number): Date {
  return new Date(row.trial_started_at.getTime() + days * 24 * 60 * 60 * 1000);
}

async function isPastDonor(userId: string): Promise<boolean> {
  const { rows } = await pool.query("SELECT 1 FROM donations WHERE user_id = $1 AND amount_cents > 0 LIMIT 1", [userId]);
  return rows.length > 0;
}

/**
 * Uses up one question for this user, or refuses. The user's row is locked for
 * the decision, so two questions sent at once can't spend the same credit.
 */
export async function takeQuestion(user: { id: string; role: string }): Promise<Grant | Refusal> {
  const limits = questionLimits();
  const day = dayKey();
  const unlimited: QuestionSource | null =
    user.role === "admin" ? "admin" : (await isPastDonor(user.id)) ? "donor" : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // The row is made at the first question (or first purchase), which starts the trial.
    await client.query("INSERT INTO user_entitlements (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    const { rows } = await client.query<Row>(
      `SELECT trial_used, trial_started_at, pack_credits, daily_free_day, daily_free_used
         FROM user_entitlements WHERE user_id = $1 FOR UPDATE`,
      [user.id],
    );
    const row = rows[0]!;

    let source: QuestionSource | null = unlimited;
    let tier: ModelTier = "sonnet";
    if (!source) {
      const dailyUsed = row.daily_free_day === day ? row.daily_free_used : 0;
      if (row.trial_used < limits.trialQuestions && trialEnds(row, limits.trialDays).getTime() > Date.now()) {
        source = "trial";
        await client.query("UPDATE user_entitlements SET trial_used = trial_used + 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (row.pack_credits > 0) {
        source = "pack";
        await client.query("UPDATE user_entitlements SET pack_credits = pack_credits - 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (dailyUsed < limits.dailyFree) {
        source = "daily";
        tier = limits.dailyFreeModel;
        await client.query(
          "UPDATE user_entitlements SET daily_free_day = $2, daily_free_used = $3, updated_at = now() WHERE user_id = $1",
          [user.id, day, dailyUsed + 1],
        );
      }
    }

    if (!source) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 402,
        code: "quota_exhausted",
        error: "You have used today's free question. Buy a question pack to keep asking.",
      };
    }

    const { rows: usage } = await client.query<{ id: string }>(
      "INSERT INTO question_usage (user_id, source, tier) VALUES ($1, $2, $3) RETURNING id",
      [user.id, source, tier],
    );
    await client.query("COMMIT");
    return { ok: true, source, tier, usageId: usage[0]!.id, day };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Gives back a question whose answer failed, so the user isn't charged for it. */
export async function refundQuestion(userId: string, grant: Grant): Promise<void> {
  await pool.query("DELETE FROM question_usage WHERE id = $1", [grant.usageId]);
  if (grant.source === "trial") {
    await pool.query(
      "UPDATE user_entitlements SET trial_used = GREATEST(trial_used - 1, 0), updated_at = now() WHERE user_id = $1",
      [userId],
    );
  } else if (grant.source === "pack") {
    await pool.query("UPDATE user_entitlements SET pack_credits = pack_credits + 1, updated_at = now() WHERE user_id = $1", [userId]);
  } else if (grant.source === "daily") {
    await pool.query(
      `UPDATE user_entitlements SET daily_free_used = GREATEST(daily_free_used - 1, 0), updated_at = now()
        WHERE user_id = $1 AND daily_free_day = $2`,
      [userId, grant.day],
    );
  }
}

export async function questionStatus(user: { id: string; role: string }): Promise<QuestionStatus> {
  const limits = questionLimits();
  const { rows } = await pool.query<Row>(
    `SELECT trial_used, trial_started_at, pack_credits, daily_free_day, daily_free_used
       FROM user_entitlements WHERE user_id = $1`,
    [user.id],
  );
  const row = rows[0];
  // No row yet: the trial starts with the first question.
  const ends = row ? trialEnds(row, limits.trialDays) : null;
  const trialOpen = !ends || ends.getTime() > Date.now();
  const dailyUsed = row?.daily_free_day === dayKey() ? row.daily_free_used : 0;
  return {
    unlimited: user.role === "admin" || (await isPastDonor(user.id)),
    trialLeft: trialOpen ? Math.max(limits.trialQuestions - (row?.trial_used ?? 0), 0) : 0,
    trialEndsAt: ends ? ends.toISOString() : null,
    trialQuestions: limits.trialQuestions,
    trialDays: limits.trialDays,
    packCredits: row?.pack_credits ?? 0,
    dailyFreeLeft: Math.max(limits.dailyFree - dailyUsed, 0),
    dailyFreeQuestions: limits.dailyFree,
    dailyFreeModel: limits.dailyFreeModel,
  };
}

/** Adds a bought pack's questions once per Checkout session. Returns false if already added. */
export async function addPackCredits(purchase: {
  sessionId: string;
  userId: string;
  product: string;
  credits: number;
  amountUsdCents: number;
}): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO purchases (session_id, user_id, product, amount_usd_cents) VALUES ($1, $2, $3, $4)
       ON CONFLICT (session_id) DO NOTHING`,
      [purchase.sessionId, purchase.userId, purchase.product, purchase.amountUsdCents],
    );
    if ((inserted.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      `INSERT INTO user_entitlements (user_id, pack_credits) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET pack_credits = user_entitlements.pack_credits + EXCLUDED.pack_credits, updated_at = now()`,
      [purchase.userId, purchase.credits],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
