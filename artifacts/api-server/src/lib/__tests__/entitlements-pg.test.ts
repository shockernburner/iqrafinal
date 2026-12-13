/**
 * Question limits, packs and Plus, against a real database.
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
    delete process.env.PLUS_QUESTIONS_PER_MONTH;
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

  it("gives 5 free Sonnet questions, then 1 a month on Haiku, then refuses", async () => {
    expect(await take(7)).toEqual([
      ...Array(5).fill("free:sonnet"),
      "monthly:haiku",
      "402:quota_exhausted",
    ]);
    const status = await ent.questionStatus(user());
    expect(status).toMatchObject({ unlimited: false, freeSonnetLeft: 0, packCredits: 0, monthlyFreeLeft: 0, plusUntil: null });
  });

  it("spends pack credits on Sonnet before the monthly question, and adds a pack only once", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, free_sonnet_used) VALUES ($1, 5)", [userId]);
    const pack = { sessionId: `cs_${userId}`, userId, product: "pack20", credits: 2, amountUsdCents: 200 };
    expect(await ent.addPackCredits(pack)).toBe(true);
    expect(await ent.addPackCredits(pack)).toBe(false); // webhook delivered twice
    expect(await take(4)).toEqual(["pack:sonnet", "pack:sonnet", "monthly:haiku", "402:quota_exhausted"]);
  });

  it("starts a new free monthly question when the month changes", async () => {
    await pool.query(
      `INSERT INTO user_entitlements (user_id, free_sonnet_used, monthly_free_month, monthly_free_used)
       VALUES ($1, 5, '2000-01', 1)`,
      [userId],
    );
    expect(await take(2)).toEqual(["monthly:haiku", "402:quota_exhausted"]);
  });

  it("lets admins and past donors ask without limit, spending nothing", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, free_sonnet_used) VALUES ($1, 5)", [userId]);
    const admin = await ent.takeQuestion({ id: userId, role: "admin" });
    expect(admin).toMatchObject({ ok: true, source: "admin", tier: "sonnet" });

    await pool.query("INSERT INTO donations (user_id, session_id, amount_cents) VALUES ($1, $2, 500)", [userId, `don_${userId}`]);
    expect(await take(3)).toEqual(["donor:sonnet", "donor:sonnet", "donor:sonnet"]);
    expect((await ent.questionStatus(user())).unlimited).toBe(true);
  });

  it("gives Plus its questions for the month, then packs, then refuses until next month", async () => {
    process.env.PLUS_QUESTIONS_PER_MONTH = "2";
    await pool.query(
      "INSERT INTO user_entitlements (user_id, plus_until, free_sonnet_used, pack_credits, monthly_free_month, monthly_free_used) VALUES ($1, now() + interval '1 day', 5, 1, $2, 1)",
      [userId, ent.monthKey()],
    );
    expect((await ent.questionStatus(user())).plusQuestionsLeft).toBe(2);
    expect(await take(4)).toEqual(["plus:sonnet", "plus:sonnet", "pack:sonnet", "429:plus_limit"]);
    expect((await ent.questionStatus(user())).plusQuestionsLeft).toBe(0);

    // Last month's Plus questions don't count this month.
    await pool.query("UPDATE question_usage SET created_at = now() - interval '40 days' WHERE user_id = $1", [userId]);
    expect(await take(1)).toEqual(["plus:sonnet"]);
  });

  it("doesn't use up a Plus subscriber's free questions", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, plus_until) VALUES ($1, now() + interval '1 day')", [userId]);
    expect(await take(2)).toEqual(["plus:sonnet", "plus:sonnet"]);
    expect((await ent.questionStatus(user())).freeSonnetLeft).toBe(5);
  });

  it("can't spend the same last question twice when asked at once", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, free_sonnet_used, monthly_free_month, monthly_free_used) VALUES ($1, 4, $2, 1)", [
      userId,
      ent.monthKey(),
    ]);
    // Open the connections first, so the six questions really run at the same time.
    await Promise.all(Array.from({ length: 6 }, () => pool.query("SELECT pg_sleep(0.05)")));
    const grants = await Promise.all(Array.from({ length: 6 }, () => ent.takeQuestion(user())));
    expect(grants.filter((grant) => grant.ok)).toHaveLength(1);
  });

  it("gives a question back when its answer failed", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, free_sonnet_used, pack_credits) VALUES ($1, 5, 1)", [userId]);
    const grant = await ent.takeQuestion(user());
    expect(grant).toMatchObject({ ok: true, source: "pack" });
    if (!grant.ok) return;
    await ent.refundQuestion(userId, grant);
    expect((await ent.questionStatus(user())).packCredits).toBe(1);
    const { rows } = await pool.query("SELECT 1 FROM question_usage WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(0);
  });

  it("never records a pack or Plus purchase as a donation", async () => {
    const { recordDonationFromSession } = await import("../donations.js");
    const session = {
      id: `cs_pack_${userId}`,
      amount_total: 200,
      currency: "usd",
      metadata: { kind: "pack", product: "pack20", userId },
      customer_details: { email: "buyer@example.com" },
    } as unknown as Stripe.Checkout.Session;
    expect(await recordDonationFromSession(session)).toBe(false);
    const { rows } = await pool.query("SELECT 1 FROM donations WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(0);
  });

  it("fulfils a pack checkout once, and keeps Plus in step with the subscription", async () => {
    const stripe = {
      subscriptions: { retrieve: vi.fn() },
    } as unknown as Stripe;
    const packSession = {
      id: `cs_full_${userId}`,
      payment_status: "paid",
      metadata: { kind: "pack", product: "pack100", userId },
    } as unknown as Stripe.Checkout.Session;
    await billing.fulfilCheckout(stripe, packSession);
    await billing.fulfilCheckout(stripe, packSession);
    expect((await ent.questionStatus(user())).packCredits).toBe(100);

    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
    const subscription = (id: string, status: string) =>
      ({ id, status, customer: "cus_1", metadata: { userId }, items: { data: [{ current_period_end: periodEnd }] } }) as unknown as Stripe.Subscription;
    vi.mocked(stripe.subscriptions.retrieve).mockResolvedValueOnce(subscription("sub_new", "active") as never);
    await billing.fulfilCheckout(stripe, {
      id: `cs_plus_${userId}`,
      subscription: "sub_new",
      customer: "cus_1",
      metadata: { kind: "plus", product: "plus_monthly", userId },
    } as unknown as Stripe.Checkout.Session);
    const plus = await ent.questionStatus(user());
    expect(plus.plusUntil).toBe(new Date(periodEnd * 1000).toISOString());
    expect(await ent.billingIdsFor(userId)).toEqual({ customerId: "cus_1", subscriptionId: "sub_new" });

    // An older subscription ending doesn't end the current one...
    await billing.syncSubscription(subscription("sub_old", "canceled"));
    expect((await ent.questionStatus(user())).plusUntil).not.toBeNull();
    // ...but the current one ending does.
    await billing.syncSubscription(subscription("sub_new", "canceled"));
    expect((await ent.questionStatus(user())).plusUntil).toBeNull();
    expect((await take(1))[0]).toBe("free:sonnet");
  });
});
