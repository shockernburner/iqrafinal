/**
 * Question limits and packs, against a real database.
 * Runs only when ENTITLEMENTS_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type Stripe from "stripe";

vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const url = process.env.ENTITLEMENTS_PG_TEST_URL;

describe.skipIf(!url)("Question limits (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let ent: typeof import("../entitlements.js");
  let billing: typeof import("../billing.js");
  let userId: string;
  const user = () => ({ id: userId, role: "user" });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    await runMigrations(); // migrations must be safe to re-run on every start
    ent = await import("../entitlements.js");
    billing = await import("../billing.js");
  });

  beforeEach(async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('ent-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    userId = rows[0]!.id;
  });

  afterAll(async () => {
    await pool?.end();
  });

  async function take(times: number) {
    const sources: string[] = [];
    for (let i = 0; i < times; i++) {
      const grant = await ent.takeQuestion(user());
      sources.push(grant.ok ? `${grant.source}:${grant.tier}` : `${grant.status}:${grant.code}`);
    }
    return sources;
  }

  it("gives a 5-question Sonnet trial, then 1 a day on Haiku, then refuses", async () => {
    expect((await ent.questionStatus(user())).trialEndsAt).toBeNull(); // the trial starts at the first question
    expect(await take(7)).toEqual([...Array(5).fill("trial:sonnet"), "daily:haiku", "402:quota_exhausted"]);
    const status = await ent.questionStatus(user());
    expect(status).toMatchObject({ unlimited: false, trialLeft: 0, packCredits: 0, dailyFreeLeft: 0, dailyFreeModel: "haiku" });
    const days = (new Date(status.trialEndsAt!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThanOrEqual(90);
  });

  it("ends the trial 90 days after the first question, even with questions left", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, trial_used, trial_started_at) VALUES ($1, 2, now() - interval '91 days')", [
      userId,
    ]);
    expect((await ent.questionStatus(user())).trialLeft).toBe(0);
    expect(await take(2)).toEqual(["daily:haiku", "402:quota_exhausted"]);
  });

  it("spends pack credits on Sonnet after the trial, and adds a pack only once", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, trial_used) VALUES ($1, 5)", [userId]);
    const pack = { sessionId: `cs_${userId}`, userId, product: "pack20", credits: 2, amountUsdCents: 1499 };
    expect(await ent.addPackCredits(pack)).toBe(true);
    expect(await ent.addPackCredits(pack)).toBe(false); // webhook delivered twice
    expect(await take(4)).toEqual(["pack:sonnet", "pack:sonnet", "daily:haiku", "402:quota_exhausted"]);
  });

  it("starts a new free daily question when the UTC day changes", async () => {
    await pool.query(
      "INSERT INTO user_entitlements (user_id, trial_used, daily_free_day, daily_free_used) VALUES ($1, 5, '2000-01-01', 1)",
      [userId],
    );
    expect(await take(2)).toEqual(["daily:haiku", "402:quota_exhausted"]);
  });

  it("lets admins and past donors ask without limit, spending nothing", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, trial_used) VALUES ($1, 5)", [userId]);
    const admin = await ent.takeQuestion({ id: userId, role: "admin" });
    expect(admin).toMatchObject({ ok: true, source: "admin", tier: "sonnet" });

    await pool.query("INSERT INTO donations (user_id, session_id, amount_cents) VALUES ($1, $2, 500)", [userId, `don_${userId}`]);
    expect(await take(3)).toEqual(["donor:sonnet", "donor:sonnet", "donor:sonnet"]);
    expect((await ent.questionStatus(user())).unlimited).toBe(true);
  });

  it("can't spend the same last question twice when asked at once", async () => {
    await pool.query(
      "INSERT INTO user_entitlements (user_id, trial_used, daily_free_day, daily_free_used) VALUES ($1, 4, $2, 1)",
      [userId, ent.dayKey()],
    );
    // Open the connections first, so the six questions really run at the same time.
    await Promise.all(Array.from({ length: 6 }, () => pool.query("SELECT pg_sleep(0.05)")));
    const grants = await Promise.all(Array.from({ length: 6 }, () => ent.takeQuestion(user())));
    expect(grants.filter((grant) => grant.ok)).toHaveLength(1);
  });

  it("gives a question back when its answer failed", async () => {
    for (const [setup, source, check] of [
      ["trial_used = 4", "trial", (s: { trialLeft: number }) => s.trialLeft === 1],
      ["trial_used = 5, pack_credits = 1", "pack", (s: { packCredits: number }) => s.packCredits === 1],
      ["trial_used = 5", "daily", (s: { dailyFreeLeft: number }) => s.dailyFreeLeft === 1],
    ] as const) {
      await pool.query(`INSERT INTO user_entitlements (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]);
      await pool.query(
        "UPDATE user_entitlements SET trial_used = 0, pack_credits = 0, daily_free_day = NULL, daily_free_used = 0 WHERE user_id = $1",
        [userId],
      );
      await pool.query(`UPDATE user_entitlements SET ${setup} WHERE user_id = $1`, [userId]);
      const grant = await ent.takeQuestion(user());
      expect(grant).toMatchObject({ ok: true, source });
      if (!grant.ok) return;
      await ent.refundQuestion(userId, grant);
      expect(check((await ent.questionStatus(user())) as never)).toBe(true);
    }
    const { rows } = await pool.query("SELECT 1 FROM question_usage WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(0);
  });

  it("charges a file's attachment credits, but not a follow-up within 5 minutes", async () => {
    const file = { credits: 3, sha256: `a-${userId}` };
    expect(await ent.takeQuestion(user(), file)).toMatchObject({ ok: false, code: "attachment_credits_exhausted" });
    expect((await ent.questionStatus(user())).trialLeft).toBe(5); // the question wasn't spent

    await ent.addPackCredits({ sessionId: `cs_att_${userId}`, userId, product: "attach20", credits: 20, amountUsdCents: 999, balance: "attachments" });
    await ent.addPackCredits({ sessionId: `cs_q_${userId}`, userId, product: "pack20", credits: 20, amountUsdCents: 1499 });
    expect(await ent.takeQuestion(user(), file)).toMatchObject({ ok: true, source: "pack", attachmentCredits: 3 });
    expect(await ent.takeQuestion(user(), file)).toMatchObject({ ok: true, source: "pack", attachmentCredits: 0 }); // follow-up
    const status = await ent.questionStatus(user());
    expect(status).toMatchObject({ attachmentCredits: 17, packCredits: 18, trialLeft: 5 }); // the free trial is untouched

    await pool.query("UPDATE attachment_charges SET charged_at = now() - interval '6 minutes' WHERE user_id = $1", [userId]);
    const later = await ent.takeQuestion(user(), file);
    expect(later).toMatchObject({ ok: true, attachmentCredits: 3 });
    if (!later.ok) return;
    await ent.refundQuestion(userId, later); // a failed answer gives the credits back
    expect((await ent.questionStatus(user())).attachmentCredits).toBe(17);
    // ...and asking again is charged, not taken for a free follow-up
    expect(await ent.takeQuestion(user(), file)).toMatchObject({ ok: true, attachmentCredits: 3 });
  });

  it("needs a bought question for a file: free trial and daily questions can't carry one", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, attachment_credits) VALUES ($1, 10)", [userId]);
    expect(await ent.takeQuestion(user(), { credits: 1, sha256: `b-${userId}` })).toMatchObject({ ok: false, code: "quota_exhausted" });
    const status = await ent.questionStatus(user());
    expect(status).toMatchObject({ attachmentCredits: 10, trialLeft: 5, dailyFreeLeft: 1 }); // nothing spent
  });

  it("lets a donor ask about a file without a pack, paying its attachment credits", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, attachment_credits) VALUES ($1, 10)", [userId]);
    await pool.query("INSERT INTO donations (user_id, session_id, amount_cents) VALUES ($1, $2, 500)", [userId, `don_f_${userId}`]);
    expect(await ent.takeQuestion(user(), { credits: 3, sha256: `d-${userId}` })).toMatchObject({ ok: true, source: "donor", attachmentCredits: 3 });
  });

  it("doesn't spend attachment credits when no bought question is left", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, trial_used, attachment_credits) VALUES ($1, 5, 10)", [userId]);
    expect(await ent.takeQuestion(user(), { credits: 1, sha256: `b-${userId}` })).toMatchObject({ ok: false, code: "quota_exhausted" });
    expect((await ent.questionStatus(user())).attachmentCredits).toBe(10);
  });

  it("adds a bought attachment pack to attachment credits, not questions", async () => {
    const session = { id: `cs_attach_${userId}`, payment_status: "paid", metadata: { kind: "pack", product: "attach100", userId } };
    await billing.fulfilCheckout(session as unknown as Stripe.Checkout.Session);
    expect(await ent.questionStatus(user())).toMatchObject({ attachmentCredits: 100, packCredits: 0 });
  });

  it("never records a pack purchase as a donation", async () => {
    const { recordDonationFromSession } = await import("../donations.js");
    const session = {
      id: `cs_pack_${userId}`,
      amount_total: 1499,
      currency: "usd",
      metadata: { kind: "pack", product: "pack20", userId },
      customer_details: { email: "buyer@example.com" },
    } as unknown as Stripe.Checkout.Session;
    expect(await recordDonationFromSession(session)).toBe(false);
    const { rows } = await pool.query("SELECT 1 FROM donations WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(0);
  });

  it("fulfils a paid pack checkout once, and ignores an unpaid one", async () => {
    const session = (id: string, payment_status: string, product: string) =>
      ({ id, payment_status, metadata: { kind: "pack", product, userId } }) as unknown as Stripe.Checkout.Session;
    await billing.fulfilCheckout(session(`cs_full_${userId}`, "paid", "pack1000"));
    await billing.fulfilCheckout(session(`cs_full_${userId}`, "paid", "pack1000"));
    await billing.fulfilCheckout(session(`cs_unpaid_${userId}`, "unpaid", "pack200"));
    expect((await ent.questionStatus(user())).packCredits).toBe(1000);
  });
});
