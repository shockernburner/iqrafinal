import { pool } from "@workspace/db";
import type { ModelTier } from "./iqra-llm";

/**
 * Who may ask a question, and on which model.
 *
 * In order: admins and past donors ask without limit; Plus subscribers ask up
 * to a set number of questions each month (the price covers that many Sonnet
 * answers); everyone else, and Plus subscribers past their monthly number, first
 * use their free Sonnet questions, then bought question packs, then one free
 * question a month on the cheaper model. The limits are settings, so they can be raised (for
 * example once cloud credits pay for Sonnet) without a code change.
 */

export type QuestionSource = "admin" | "donor" | "plus" | "free" | "pack" | "monthly";

export type Grant = { ok: true; source: QuestionSource; tier: ModelTier; usageId: string; month: string };
export type Refusal = { ok: false; status: 402 | 429; code: "quota_exhausted" | "plus_limit"; error: string };

export type QuestionStatus = {
  unlimited: boolean;
  plusUntil: string | null;
  plusQuestionsLeft: number | null;
  freeSonnetLeft: number;
  packCredits: number;
  monthlyFreeLeft: number;
  monthlyFreeModel: ModelTier;
};

function intSetting(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function questionLimits() {
  return {
    freeSonnet: intSetting("FREE_SONNET_QUESTIONS", 5),
    monthlyFree: intSetting("FREE_MONTHLY_QUESTIONS", 1),
    monthlyFreeModel: (process.env.FREE_MONTHLY_MODEL === "sonnet" ? "sonnet" : "haiku") as ModelTier,
    plusPerMonth: intSetting("PLUS_QUESTIONS_PER_MONTH", 200),
  };
}

/** UTC month, e.g. "2026-12": the free monthly question resets when it changes. */
export function monthKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

type Row = {
  free_sonnet_used: number;
  pack_credits: number;
  monthly_free_month: string | null;
  monthly_free_used: number;
  plus_until: Date | null;
};

// Plus questions asked since the start of this UTC month.
async function plusUsedThisMonth(db: { query: typeof pool.query }, userId: string): Promise<number> {
  const { rows } = await db.query<{ n: string }>(
    `SELECT count(*) AS n FROM question_usage
      WHERE user_id = $1 AND source = 'plus'
        AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [userId],
  );
  return Number(rows[0]!.n);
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
  const month = monthKey();
  const unlimited: QuestionSource | null =
    user.role === "admin" ? "admin" : (await isPastDonor(user.id)) ? "donor" : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO user_entitlements (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    const { rows } = await client.query<Row>(
      `SELECT free_sonnet_used, pack_credits, monthly_free_month, monthly_free_used, plus_until
         FROM user_entitlements WHERE user_id = $1 FOR UPDATE`,
      [user.id],
    );
    const row = rows[0]!;

    let source: QuestionSource | null = unlimited;
    let tier: ModelTier = "sonnet";
    let refusal: Refusal | null = null;

    if (!source && row.plus_until && row.plus_until.getTime() > Date.now()) {
      if ((await plusUsedThisMonth(client, user.id)) < limits.plusPerMonth) source = "plus";
      else
        // Past this month's Plus questions: free questions or packs may still cover it.
        refusal = {
          ok: false,
          status: 429,
          code: "plus_limit",
          error: `You have used this month's ${limits.plusPerMonth} Plus questions. They renew on the 1st, or buy a question pack.`,
        };
    }
    if (!source) {
      const monthlyUsed = row.monthly_free_month === month ? row.monthly_free_used : 0;
      if (row.free_sonnet_used < limits.freeSonnet) {
        source = "free";
        await client.query("UPDATE user_entitlements SET free_sonnet_used = free_sonnet_used + 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (row.pack_credits > 0) {
        source = "pack";
        await client.query("UPDATE user_entitlements SET pack_credits = pack_credits - 1, updated_at = now() WHERE user_id = $1", [user.id]);
      } else if (monthlyUsed < limits.monthlyFree) {
        source = "monthly";
        tier = limits.monthlyFreeModel;
        await client.query(
          "UPDATE user_entitlements SET monthly_free_month = $2, monthly_free_used = $3, updated_at = now() WHERE user_id = $1",
          [user.id, month, monthlyUsed + 1],
        );
      }
    }

    if (!source) {
      await client.query("ROLLBACK");
      return (
        refusal ?? {
          ok: false,
          status: 402,
          code: "quota_exhausted",
          error: "You have used your free questions. Buy a question pack or subscribe to keep asking.",
        }
      );
    }

    const { rows: usage } = await client.query<{ id: string }>(
      "INSERT INTO question_usage (user_id, source, tier) VALUES ($1, $2, $3) RETURNING id",
      [user.id, source, tier],
    );
    await client.query("COMMIT");
    return { ok: true, source, tier, usageId: usage[0]!.id, month };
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
  if (grant.source === "free") {
    await pool.query(
      "UPDATE user_entitlements SET free_sonnet_used = GREATEST(free_sonnet_used - 1, 0), updated_at = now() WHERE user_id = $1",
      [userId],
    );
  } else if (grant.source === "pack") {
    await pool.query("UPDATE user_entitlements SET pack_credits = pack_credits + 1, updated_at = now() WHERE user_id = $1", [userId]);
  } else if (grant.source === "monthly") {
    await pool.query(
      `UPDATE user_entitlements SET monthly_free_used = GREATEST(monthly_free_used - 1, 0), updated_at = now()
        WHERE user_id = $1 AND monthly_free_month = $2`,
      [userId, grant.month],
    );
  }
}

export async function questionStatus(user: { id: string; role: string }): Promise<QuestionStatus> {
  const limits = questionLimits();
  const { rows } = await pool.query<Row>(
    `SELECT free_sonnet_used, pack_credits, monthly_free_month, monthly_free_used, plus_until
       FROM user_entitlements WHERE user_id = $1`,
    [user.id],
  );
  const row = rows[0];
  const plusUntil = row?.plus_until && row.plus_until.getTime() > Date.now() ? row.plus_until : null;
  const monthlyUsed = row?.monthly_free_month === monthKey() ? row.monthly_free_used : 0;
  return {
    unlimited: user.role === "admin" || (await isPastDonor(user.id)),
    plusUntil: plusUntil ? plusUntil.toISOString() : null,
    plusQuestionsLeft: plusUntil ? Math.max(limits.plusPerMonth - (await plusUsedThisMonth(pool, user.id)), 0) : null,
    freeSonnetLeft: Math.max(limits.freeSonnet - (row?.free_sonnet_used ?? 0), 0),
    packCredits: row?.pack_credits ?? 0,
    monthlyFreeLeft: Math.max(limits.monthlyFree - monthlyUsed, 0),
    monthlyFreeModel: limits.monthlyFreeModel,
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

/** Records a Plus subscription's state: Plus lasts until `plusUntil`. */
export async function setPlus(update: {
  userId: string;
  customerId: string | null;
  subscriptionId: string;
  plusUntil: Date;
}): Promise<void> {
  await pool.query(
    `INSERT INTO user_entitlements (user_id, stripe_customer_id, stripe_subscription_id, plus_until)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET
       stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, user_entitlements.stripe_customer_id),
       stripe_subscription_id = EXCLUDED.stripe_subscription_id,
       plus_until = EXCLUDED.plus_until,
       updated_at = now()`,
    [update.userId, update.customerId, update.subscriptionId, update.plusUntil],
  );
}

export async function userIdForSubscription(subscriptionId: string): Promise<string | null> {
  const { rows } = await pool.query<{ user_id: string }>(
    "SELECT user_id FROM user_entitlements WHERE stripe_subscription_id = $1",
    [subscriptionId],
  );
  return rows[0]?.user_id ?? null;
}

export async function billingIdsFor(userId: string): Promise<{ customerId: string | null; subscriptionId: string | null }> {
  const { rows } = await pool.query<{ stripe_customer_id: string | null; stripe_subscription_id: string | null }>(
    "SELECT stripe_customer_id, stripe_subscription_id FROM user_entitlements WHERE user_id = $1",
    [userId],
  );
  return { customerId: rows[0]?.stripe_customer_id ?? null, subscriptionId: rows[0]?.stripe_subscription_id ?? null };
}
