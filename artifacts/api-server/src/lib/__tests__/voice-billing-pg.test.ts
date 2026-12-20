/**
 * Voice call billing, against a real database.
 * Runs only when ENTITLEMENTS_PG_TEST_URL points at a throwaway database.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";

const url = process.env.ENTITLEMENTS_PG_TEST_URL;

describe.skipIf(!url)("Voice minutes (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let voice: typeof import("../voice-billing.js");
  let ent: typeof import("../entitlements.js");
  let userId: string;
  const user = () => ({ id: userId, role: "user" });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    voice = await import("../voice-billing.js");
    ent = await import("../entitlements.js");
  });

  beforeEach(async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('voice-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    userId = rows[0]!.id;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const minutes = async () => (await ent.questionStatus(user())).voiceMinutes;

  it("refuses a call with no minutes", async () => {
    expect(await voice.openCall(user(), null)).toMatchObject({ ok: false, code: "voice_minutes_exhausted" });
  });

  it("bills a call in whole minutes, rounded up, at least 30 seconds a turn", async () => {
    await ent.addPackCredits({ sessionId: `cs_v_${userId}`, userId, product: "voice30", credits: 30, amountUsdCents: 999, balance: "voice" });
    const call = await voice.openCall(user(), null);
    if (!call.ok) throw new Error("refused");
    expect(await voice.chargeTurn(user(), call.callId, 10)).toEqual({ minutesLeft: 29, callMinutes: 1 }); // 30 s
    expect(await voice.chargeTurn(user(), call.callId, 20)).toEqual({ minutesLeft: 29, callMinutes: 1 }); // 60 s
    expect(await voice.chargeTurn(user(), call.callId, 75)).toEqual({ minutesLeft: 27, callMinutes: 3 }); // 135 s
    expect(await minutes()).toBe(27);
    // The same call carries on; another user's call id starts a new one.
    expect(await voice.openCall(user(), call.callId)).toEqual({ ok: true, callId: call.callId });
    expect(await voice.openCall({ id: userId, role: "user" }, "00000000-0000-0000-0000-000000000000")).not.toMatchObject({
      callId: call.callId,
    });
  });

  it("starts a new call after 10 quiet minutes", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, voice_minutes) VALUES ($1, 5)", [userId]);
    const call = await voice.openCall(user(), null);
    if (!call.ok) throw new Error("refused");
    await pool.query("UPDATE voice_calls SET updated_at = now() - interval '11 minutes' WHERE id = $1", [call.callId]);
    const next = await voice.openCall(user(), call.callId);
    expect(next.ok && next.callId).not.toBe(call.callId);
  });

  it("lets a call finish the minute it has paid for, then stops at zero", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, voice_minutes) VALUES ($1, 1)", [userId]);
    const call = await voice.openCall(user(), null);
    if (!call.ok) throw new Error("refused");
    expect(await voice.chargeTurn(user(), call.callId, 25)).toEqual({ minutesLeft: 0, callMinutes: 1 });
    expect(await voice.openCall(user(), call.callId)).toMatchObject({ ok: true }); // 30 s still paid for
    expect(await voice.chargeTurn(user(), call.callId, 50)).toEqual({ minutesLeft: 0, callMinutes: 1 }); // can't go below zero
    expect(await voice.openCall(user(), call.callId)).toMatchObject({ ok: false });
  });

  it("lets admins call without minutes", async () => {
    const admin = { id: userId, role: "admin" };
    const call = await voice.openCall(admin, null);
    if (!call.ok) throw new Error("refused");
    expect(await voice.chargeTurn(admin, call.callId, 90)).toMatchObject({ minutesLeft: 0 });
  });
});
