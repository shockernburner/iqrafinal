import { createHmac } from "node:crypto";
import { pool } from "@workspace/db";

/**
 * Questions from visitors who haven't signed up: a few, on Haiku, before
 * they're asked to create an account (which brings the Sonnet free trial).
 *
 * A visitor is the random id in their `iqra_guest` cookie. Clearing the cookie
 * gives a new id, so each IP also has a daily cap, high enough for a shared
 * network (a mosque, a campus). Only a salted hash of the IP is stored.
 * Both limits are settings.
 */

export const GUEST_COOKIE_NAME = "iqra_guest";
export const GUEST_PROMPT_MAX_CHARS = 2000;

function intSetting(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function guestLimits() {
  return {
    questions: intSetting("GUEST_QUESTIONS", 10),
    perIpPerDay: intSetting("GUEST_QUESTIONS_PER_IP_PER_DAY", 40),
  };
}

export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required but was not provided.");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export type GuestGrant = { ok: true; usageId: string; left: number };
export type GuestRefusal = { ok: false; status: 402 | 429; code: "guest_limit_reached" | "guest_ip_limit_reached"; error: string };

async function usedBy(query: (sql: string, values: unknown[]) => Promise<{ rows: { n: string }[] }>, guestId: string) {
  const { rows } = await query("SELECT count(*) AS n FROM question_usage WHERE guest_id = $1", [guestId]);
  return Number(rows[0]?.n ?? 0);
}

/** How many questions this visitor has left. */
export async function guestQuestionsLeft(guestId: string | null): Promise<number> {
  const { questions } = guestLimits();
  if (!guestId) return questions;
  return Math.max(questions - (await usedBy((s, v) => pool.query(s, v), guestId)), 0);
}

/** Uses up one of the visitor's questions, or refuses. */
export async function takeGuestQuestion(guestId: string, ipHash: string | null): Promise<GuestGrant | GuestRefusal> {
  const limits = guestLimits();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Two questions sent at once take turns, so neither can go past a limit.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('guest:' || $1))", [guestId]);
    if (ipHash) await client.query("SELECT pg_advisory_xact_lock(hashtext('guest-ip:' || $1))", [ipHash]);

    const used = await usedBy((s, v) => client.query(s, v), guestId);
    if (used >= limits.questions) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 402,
        code: "guest_limit_reached",
        error: `You've used your ${limits.questions} free questions. Create a free account to keep asking.`,
      };
    }
    if (ipHash) {
      const { rows } = await client.query<{ n: string }>(
        "SELECT count(*) AS n FROM question_usage WHERE ip_hash = $1 AND created_at > now() - interval '24 hours'",
        [ipHash],
      );
      if (Number(rows[0]?.n ?? 0) >= limits.perIpPerDay) {
        await client.query("ROLLBACK");
        return {
          ok: false,
          status: 429,
          code: "guest_ip_limit_reached",
          error: "Many questions have been asked from your network today. Create a free account to keep asking.",
        };
      }
    }

    const { rows: usage } = await client.query<{ id: string }>(
      "INSERT INTO question_usage (user_id, source, tier, guest_id, ip_hash) VALUES (NULL, 'guest', 'haiku', $1, $2) RETURNING id",
      [guestId, ipHash],
    );
    await client.query("COMMIT");
    return { ok: true, usageId: usage[0]!.id, left: limits.questions - used - 1 };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Gives back a question whose answer failed. */
export async function refundGuestQuestion(usageId: string): Promise<void> {
  await pool.query("DELETE FROM question_usage WHERE id = $1 AND source = 'guest'", [usageId]);
}

export async function recordGuestQuestionCost(usageId: string, usd: number): Promise<void> {
  await pool.query("UPDATE question_usage SET cost_usd = $2 WHERE id = $1", [usageId, usd]);
}
