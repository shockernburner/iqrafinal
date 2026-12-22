import { createHmac } from "node:crypto";
import { pool } from "@workspace/db";

/**
 * Questions from visitors who haven't signed up: a few, on Haiku, before
 * they're asked to create an account (which brings the Sonnet free trial).
 *
 * The limit is a total per device, never refilled. A browser can't name a
 * device for good, so a device is the random id kept twice: in the
 * `iqra_guest` cookie and in the app's local storage (sent as the
 * `X-Iqra-Guest` header). Questions under either id count, so clearing one of
 * them gives nothing back. As a safety net against someone clearing both over
 * and over, each IP also has a high daily cap, well above what a shared
 * network (a mosque, a campus) uses. Only a salted hash of the IP is stored.
 * All visitors together also have a daily spending limit (US$, UTC day), so
 * a rush or abuse can't run up a surprise bill: once it is reached, visitors
 * are asked to sign up or come back tomorrow. These limits are settings.
 */

export const GUEST_COOKIE_NAME = "iqra_guest";
export const GUEST_HEADER_NAME = "x-iqra-guest";
export const GUEST_PROMPT_MAX_CHARS = 2000;

function intSetting(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function numberSetting(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** What an answer still being written is counted as, until its real cost is recorded. */
const IN_FLIGHT_ESTIMATE_USD = 0.002;

export function guestLimits() {
  return {
    questions: intSetting("GUEST_QUESTIONS", 10),
    perIpPerDay: intSetting("GUEST_QUESTIONS_PER_IP_PER_DAY", 200),
    dailyBudgetUsd: numberSetting("GUEST_DAILY_BUDGET_USD", 5),
  };
}

export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required but was not provided.");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export type GuestGrant = { ok: true; usageId: string; left: number };
export type GuestRefusal = { ok: false; status: 402 | 429; code: "guest_limit_reached" | "guest_ip_limit_reached" | "guest_budget_reached"; error: string };

async function usedBy(query: (sql: string, values: unknown[]) => Promise<{ rows: { n: string }[] }>, guestIds: string[]) {
  const { rows } = await query("SELECT count(*) AS n FROM question_usage WHERE guest_id = ANY($1::uuid[])", [guestIds]);
  return Number(rows[0]?.n ?? 0);
}

/** How many questions this device has left, counting all of its ids. */
export async function guestQuestionsLeft(guestIds: string[]): Promise<number> {
  const { questions } = guestLimits();
  if (guestIds.length === 0) return questions;
  return Math.max(questions - (await usedBy((s, v) => pool.query(s, v), guestIds)), 0);
}

/**
 * Uses up one of the device's questions, or refuses. The question is recorded
 * under the first id; all of them are counted.
 */
export async function takeGuestQuestion(guestIds: string[], ipHash: string | null): Promise<GuestGrant | GuestRefusal> {
  const guestId = guestIds[0]!;
  const limits = guestLimits();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Two questions sent at once take turns, so neither can go past a limit.
    for (const id of [...guestIds].sort()) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('guest:' || $1))", [id]);
    }
    if (ipHash) await client.query("SELECT pg_advisory_xact_lock(hashtext('guest-ip:' || $1))", [ipHash]);

    const used = await usedBy((s, v) => client.query(s, v), guestIds);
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

    const { rows: spent } = await client.query<{ usd: string | null }>(
      `SELECT sum(coalesce(cost_usd, $1)) AS usd FROM question_usage
        WHERE source = 'guest' AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
      [IN_FLIGHT_ESTIMATE_USD],
    );
    if (Number(spent[0]?.usd ?? 0) >= limits.dailyBudgetUsd) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        status: 429,
        code: "guest_budget_reached",
        error: "IQRA has answered a lot of visitors today. Create a free account to keep asking, or come back tomorrow.",
      };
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
