import { pool } from "@workspace/db";
import type { ModelTier } from "./iqra-llm";

/** A checked-out connection, inside a transaction. */
type PoolClient = { query: (text: string, values?: unknown[]) => Promise<unknown> };

/**
 * Who may ask a question, and on which model.
 *
 * In order: admins and past donors ask without limit; everyone else first uses
 * the free trial (a few Sonnet questions, within a set number of days of their
 * first question), then bought question packs, then a free question a day on the
 * cheaper model (Haiku). Prices and these limits are worked out together in
 * docs/PRICING.md. The limits are settings, so they can change without a code change.
 *
 * A question with a file attached must be a bought question (from a pack; free
 * trial and daily questions can't carry a file), and it also spends attachment
 * credits, which are only bought, never free (admins excepted). A follow-up about the same file within
 * 5 minutes is not charged again: Claude reads it again from its cache.
 */

export type QuestionSource = "admin" | "donor" | "trial" | "pack" | "daily";

export type Grant = {
  ok: true;
  source: QuestionSource;
  tier: ModelTier;
  usageId: string;
  day: string;
  /** Attachment credits this question spent, given back with it if the answer fails. */
  attachmentCredits: number;
  /** The charged file's SHA-256, so a refund also forgets the charge. */
  attachmentSha256?: string;
};
export type Refusal = {
  ok: false;
  status: 402;
  code: "quota_exhausted" | "attachment_credits_exhausted";
  error: string;
};

/** A file attached to the question, as lib/attachments.ts priced it. */
export type AttachmentCharge = { credits: number; sha256: string };

/** A follow-up about the same file within this time spends no attachment credits. */
export const ATTACHMENT_FOLLOW_UP_MINUTES = 5;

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
  attachmentCredits: number;
  voiceMinutes: number;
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
    // After the trial, free questions are answered by Haiku unless set to "sonnet".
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
  attachment_credits: number;
  voice_minutes: number;
};

function trialEnds(row: Pick<Row, "trial_started_at">, days: number): Date {
  return new Date(row.trial_started_at.getTime() + days * 24 * 60 * 60 * 1000);
}

async function isPastDonor(userId: string): Promise<boolean> {
  const { rows } = await pool.query("SELECT 1 FROM donations WHERE user_id = $1 AND amount_cents > 0 LIMIT 1", [userId]);
  return rows.length > 0;
}

type Query = { query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }> };

/**
 * Spends a file's attachment credits inside the caller's transaction (the user's
 * row already locked), unless the same file was charged in the last 5 minutes.
 */
async function chargeAttachment(
  client: Query,
  user: { id: string; role: string },
  balance: number,
  attachment: AttachmentCharge | undefined,
): Promise<{ ok: true; credits: number } | Refusal> {
  if (!attachment || user.role === "admin") return { ok: true, credits: 0 };
  const { rows: recent } = await client.query(
    `SELECT 1 FROM attachment_charges
      WHERE user_id = $1 AND file_sha256 = $2 AND charged_at > now() - make_interval(mins => $3)`,
    [user.id, attachment.sha256, ATTACHMENT_FOLLOW_UP_MINUTES],
  );
  if (recent.length > 0) return { ok: true, credits: 0 };
  if (balance < attachment.credits) {
    return {
      ok: false,
      status: 402,
      code: "attachment_credits_exhausted",
      error: `This file needs ${attachment.credits} file credit${attachment.credits === 1 ? "" : "s"}, and you have ${balance}. Buy file credits to ask about files.`,
    };
  }
  await client.query(
    "UPDATE user_entitlements SET attachment_credits = attachment_credits - $2, updated_at = now() WHERE user_id = $1",
    [user.id, attachment.credits],
  );
  await client.query(
    `INSERT INTO attachment_charges (user_id, file_sha256) VALUES ($1, $2)
     ON CONFLICT (user_id, file_sha256) DO UPDATE SET charged_at = now()`,
    [user.id, attachment.sha256],
  );
  return { ok: true, credits: attachment.credits };
}

/**
 * Spends a file's attachment credits on their own, for a question paid another
 * way (a voice call). Returns the credits spent, to give back if the answer fails.
 */
export async function takeAttachmentCredits(
  user: { id: string; role: string },
  attachment: AttachmentCharge,
): Promise<{ ok: true; credits: number } | Refusal> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO user_entitlements (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    const { rows } = await client.query<{ attachment_credits: number }>(
      "SELECT attachment_credits FROM user_entitlements WHERE user_id = $1 FOR UPDATE",
      [user.id],
    );
    const result = await chargeAttachment(client, user, rows[0]!.attachment_credits, attachment);
    await client.query(result.ok ? "COMMIT" : "ROLLBACK");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Gives back attachment credits whose answer failed, and forgets the charge, so
 * asking again isn't taken for a free follow-up of an answer that never came.
 */
export async function giveBackAttachmentCredits(userId: string, credits: number, sha256?: string): Promise<void> {
  if (credits <= 0) return;
  if (sha256) await pool.query("DELETE FROM attachment_charges WHERE user_id = $1 AND file_sha256 = $2", [userId, sha256]);
  await pool.query(
    "UPDATE user_entitlements SET attachment_credits = attachment_credits + $2, updated_at = now() WHERE user_id = $1",
    [userId, credits],
  );
}

/**
 * Uses up one question for this user, or refuses. The user's row is locked for
 * the decision, so two questions sent at once can't spend the same credit.
 */
export async function takeQuestion(
  user: { id: string; role: string },
  attachment?: AttachmentCharge,
): Promise<Grant | Refusal> {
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
      `SELECT trial_used, trial_started_at, pack_credits, daily_free_day, daily_free_used, attachment_credits
         FROM user_entitlements WHERE user_id = $1 FOR UPDATE`,
      [user.id],
    );
    const row = rows[0]!;

    // The file is checked first, so a question isn't spent when the file can't be paid for.
    const charged = await chargeAttachment(client, user, row.attachment_credits, attachment);
    if (!charged.ok) {
      await client.query("ROLLBACK");
      return charged;
    }
    const attachmentCredits = charged.credits;

    let source: QuestionSource | null = unlimited;
    let tier: ModelTier = "sonnet";
    // A question about a file uses a bought question: free questions can't carry one.
    const free = !attachment;
    if (!source) {
      const dailyUsed = row.daily_free_day === day ? row.daily_free_used : 0;
      if (free && row.trial_used < limits.trialQuestions && trialEnds(row, limits.trialDays).getTime() > Date.now()) {
        source = "trial";
        await client.query("UPDATE user_entitlements SET trial_used = trial_used + 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (row.pack_credits > 0) {
        source = "pack";
        await client.query("UPDATE user_entitlements SET pack_credits = pack_credits - 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (free && dailyUsed < limits.dailyFree) {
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
        error: attachment
          ? "Questions about a file use a bought question. Buy a question pack to attach files."
          : "You have used today's free question. Buy a question pack to keep asking.",
      };
    }

    const { rows: usage } = await client.query<{ id: string }>(
      "INSERT INTO question_usage (user_id, source, tier) VALUES ($1, $2, $3) RETURNING id",
      [user.id, source, tier],
    );
    await client.query("COMMIT");
    return {
      ok: true,
      source,
      tier,
      usageId: usage[0]!.id,
      day,
      attachmentCredits,
      ...(attachmentCredits > 0 ? { attachmentSha256: attachment!.sha256 } : {}),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Stores what an answer's model calls cost, for the admin's 24-hour average. */
export async function recordQuestionCost(grant: Grant, usd: number): Promise<void> {
  await pool.query("UPDATE question_usage SET cost_usd = $2 WHERE id = $1", [grant.usageId, usd]);
}

/** Gives back a question whose answer failed, so the user isn't charged for it. */
export async function refundQuestion(userId: string, grant: Grant): Promise<void> {
  await pool.query("DELETE FROM question_usage WHERE id = $1", [grant.usageId]);
  await giveBackAttachmentCredits(userId, grant.attachmentCredits, grant.attachmentSha256);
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
    `SELECT trial_used, trial_started_at, pack_credits, daily_free_day, daily_free_used, attachment_credits, voice_minutes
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
    attachmentCredits: row?.attachment_credits ?? 0,
    voiceMinutes: row?.voice_minutes ?? 0,
  };
}

/** Adds a bought pack's questions once per Checkout session. Returns false if already added. */
/** Adds a pack's credits to a user's balance, inside the caller's transaction. */
export async function creditBalance(
  client: PoolClient,
  userId: string,
  balance: "questions" | "attachments" | "voice",
  credits: number,
): Promise<void> {
  const column = balance === "attachments" ? "attachment_credits" : balance === "voice" ? "voice_minutes" : "pack_credits";
  await client.query(
    `INSERT INTO user_entitlements (user_id, ${column}) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET ${column} = user_entitlements.${column} + EXCLUDED.${column}, updated_at = now()`,
    [userId, credits],
  );
}

export async function addPackCredits(purchase: {
  sessionId: string;
  userId: string;
  product: string;
  credits: number;
  amountUsdCents: number;
  /** What the pack adds: questions (the default) or attachment credits. */
  balance?: "questions" | "attachments" | "voice";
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
    await creditBalance(client, purchase.userId, purchase.balance ?? "questions", purchase.credits);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
