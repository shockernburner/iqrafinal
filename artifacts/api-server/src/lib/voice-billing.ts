import { pool } from "@workspace/db";

/**
 * Voice calls are paid with voice minutes, bought in packs (lib/billing.ts). A
 * question asked in a call uses minutes, not a question credit.
 *
 * A call is billed in whole minutes, rounded up, for the time the user spoke
 * plus the time IQRA's spoken reply plays. Each turn counts at least 30 seconds,
 * so a minute never pays for more than two answers: that is what the minute's
 * price was worked out for (docs/PRICING.md). A call ends after 10 quiet minutes;
 * the next question starts a new one. Admins call without limit.
 */
export const MIN_TURN_SECONDS = 30;
export const CALL_IDLE_MINUTES = 10;

export type CallRefusal = { ok: false; status: 402; code: "voice_minutes_exhausted"; error: string };

type User = { id: string; role: string };

/**
 * The call this turn belongs to (a new one if callId is missing, someone
 * else's, or quiet too long), or a refusal when no minutes are left.
 */
export async function openCall(user: User, callId: string | null): Promise<{ ok: true; callId: string } | CallRefusal> {
  const { rows: calls } = callId
    ? await pool.query<{ id: string; spare: number }>(
        `SELECT id, minutes_charged * 60 - seconds AS spare FROM voice_calls
          WHERE id = $1 AND user_id = $2 AND updated_at > now() - make_interval(mins => $3)`,
        [callId, user.id, CALL_IDLE_MINUTES],
      )
    : { rows: [] };
  const call = calls[0];
  if (user.role !== "admin" && !(call && Number(call.spare) >= MIN_TURN_SECONDS)) {
    const { rows } = await pool.query<{ voice_minutes: number }>(
      "SELECT voice_minutes FROM user_entitlements WHERE user_id = $1",
      [user.id],
    );
    if ((rows[0]?.voice_minutes ?? 0) <= 0) {
      return {
        ok: false,
        status: 402,
        code: "voice_minutes_exhausted",
        error: "You have no voice call minutes left. Buy a voice pack to keep talking.",
      };
    }
  }
  if (call) return { ok: true, callId: call.id };
  const { rows } = await pool.query<{ id: string }>("INSERT INTO voice_calls (user_id) VALUES ($1) RETURNING id", [user.id]);
  return { ok: true, callId: rows[0]!.id };
}

/**
 * Bills an answered turn: adds its seconds to the call and spends the minutes
 * the call now needs. If the balance runs out mid-turn, the rest is not charged.
 */
export async function chargeTurn(
  user: User,
  callId: string,
  seconds: number,
): Promise<{ minutesLeft: number; callMinutes: number }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO user_entitlements (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    const { rows: ent } = await client.query<{ voice_minutes: number }>(
      "SELECT voice_minutes FROM user_entitlements WHERE user_id = $1 FOR UPDATE",
      [user.id],
    );
    const { rows: calls } = await client.query<{ seconds: string; minutes_charged: number }>(
      "SELECT seconds, minutes_charged FROM voice_calls WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [callId, user.id],
    );
    const call = calls[0]!;
    const total = Number(call.seconds) + Math.max(seconds, MIN_TURN_SECONDS);
    const needed = Math.max(Math.ceil(total / 60) - call.minutes_charged, 0);
    const balance = ent[0]!.voice_minutes;
    const spend = user.role === "admin" ? 0 : Math.min(needed, balance);
    await client.query(
      "UPDATE voice_calls SET seconds = $2, minutes_charged = minutes_charged + $3, updated_at = now() WHERE id = $1",
      [callId, total, user.role === "admin" ? needed : spend],
    );
    if (spend > 0) {
      await client.query("UPDATE user_entitlements SET voice_minutes = voice_minutes - $2, updated_at = now() WHERE user_id = $1", [
        user.id,
        spend,
      ]);
    }
    // Counted with the questions on the admin page.
    await client.query("INSERT INTO question_usage (user_id, source, tier) VALUES ($1, 'voice', 'sonnet')", [user.id]);
    await client.query("COMMIT");
    return { minutesLeft: balance - spend, callMinutes: call.minutes_charged + (user.role === "admin" ? needed : spend) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
