/**
 * Packs bought as gifts, against a real database.
 * Runs only when GIFTS_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type Stripe from "stripe";

const mail = vi.hoisted(() => ({ sendGiftEmail: vi.fn(), sendPackReceiptEmail: vi.fn() }));
vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../email.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../email.js")>()),
  sendGiftEmail: mail.sendGiftEmail,
  sendPackReceiptEmail: mail.sendPackReceiptEmail,
}));

const url = process.env.GIFTS_PG_TEST_URL;

describe.skipIf(!url)("Gifted packs (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let ent: typeof import("../entitlements.js");
  let billing: typeof import("../billing.js");
  let gifts: typeof import("../gifts.js");
  let buyerId: string;
  let tag: string;

  async function newUser(email: string, name: string | null = "Test") {
    const { rows } = await pool.query<{ id: string }>(`INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id`, [email, name]);
    return rows[0]!.id;
  }
  const status = (id: string) => ent.questionStatus({ id, role: "user" });
  const giftSession = (id: string, product: string, giftEmail: string, giftName?: string) =>
    ({
      id,
      payment_status: "paid",
      amount_total: 1499,
      created: Date.UTC(2026, 11, 22) / 1000,
      customer_details: { email: `buyer-${tag}@example.com` },
      metadata: { kind: "pack", product, userId: buyerId, giftEmail, ...(giftName ? { giftName } : {}) },
    }) as unknown as Stripe.Checkout.Session;
  /** The one-time code from the gift email's link. */
  const tokenFromEmail = () => new URL(mail.sendGiftEmail.mock.calls.at(-1)![1].claimUrl).searchParams.get("token")!;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    await runMigrations();
    ent = await import("../entitlements.js");
    billing = await import("../billing.js");
    gifts = await import("../gifts.js");
  });

  beforeEach(async () => {
    mail.sendGiftEmail.mockReset().mockResolvedValue("sent");
    mail.sendPackReceiptEmail.mockReset();
    tag = crypto.randomUUID();
    buyerId = await newUser(`buyer-${tag}@example.com`, "Yusuf Ali");
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("adds a gift to an existing account at once, and tells both people", async () => {
    const friend = await newUser(`friend-${tag}@example.com`);
    await billing.fulfilCheckout(giftSession(`cs_g1_${tag}`, "pack100", `Friend-${tag}@Example.com`, "Amina"));
    expect((await status(friend)).packCredits).toBe(100);
    expect((await status(buyerId)).packCredits).toBe(0);
    expect(mail.sendGiftEmail).toHaveBeenCalledWith(`Friend-${tag}@Example.com`, {
      fromName: "Yusuf Ali",
      recipientName: "Amina",
      packTitle: "100 questions",
      claimUrl: null,
    });
    expect(mail.sendPackReceiptEmail).toHaveBeenCalledWith(`buyer-${tag}@example.com`, {
      packName: "IQRA: 100 questions",
      amountCents: 1499,
      paidAt: new Date(Date.UTC(2026, 11, 22)),
      giftFor: `Amina (Friend-${tag}@Example.com)`,
    });
    const { rows } = await pool.query(`SELECT user_id FROM purchases WHERE session_id = $1`, [`cs_g1_${tag}`]);
    expect(rows).toEqual([{ user_id: buyerId }]);
  });

  it("does nothing twice when Stripe repeats the event", async () => {
    const friend = await newUser(`friend-${tag}@example.com`);
    await billing.fulfilCheckout(giftSession(`cs_g2_${tag}`, "voice30", `friend-${tag}@example.com`));
    await billing.fulfilCheckout(giftSession(`cs_g2_${tag}`, "voice30", `friend-${tag}@example.com`));
    expect((await status(friend)).voiceMinutes).toBe(30);
    expect(mail.sendGiftEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendPackReceiptEmail).toHaveBeenCalledTimes(1);
  });

  it("keeps a gift for someone new until they open the link, and the link works once", async () => {
    await billing.fulfilCheckout(giftSession(`cs_g3_${tag}`, "attach20", `new-${tag}@example.com`));
    const token = tokenFromEmail();
    expect(mail.sendPackReceiptEmail.mock.calls[0]![1].giftFor).toBe(`new-${tag}@example.com`);

    // They sign up (with any email) and open the link.
    const newcomer = await newUser(`other-${tag}@example.com`);
    expect((await status(newcomer)).attachmentCredits).toBe(0);
    expect(await gifts.claimGift(newcomer, token)).toEqual({ product: "attach20", fromName: "Yusuf Ali" });
    expect((await status(newcomer)).attachmentCredits).toBe(20);

    // Nobody can use the link again, the same person included.
    const someoneElse = await newUser(`else-${tag}@example.com`);
    expect(await gifts.claimGift(someoneElse, token)).toBeNull();
    expect(await gifts.claimGift(newcomer, token)).toBeNull();
    expect((await status(newcomer)).attachmentCredits).toBe(20);
    expect((await status(someoneElse)).attachmentCredits).toBe(0);
  });

  it("lets only one of two claims at the same moment take the gift", async () => {
    await billing.fulfilCheckout(giftSession(`cs_g4_${tag}`, "pack20", `new2-${tag}@example.com`));
    const token = tokenFromEmail();
    const a = await newUser(`a-${tag}@example.com`);
    const b = await newUser(`b-${tag}@example.com`);
    const results = await Promise.all([gifts.claimGift(a, token), gifts.claimGift(b, token)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const total = (await status(a)).packCredits + (await status(b)).packCredits;
    expect(total).toBe(20);
  });

  it("sends a new link when the gift email failed, once Stripe retries", async () => {
    mail.sendGiftEmail.mockResolvedValueOnce("failed");
    const session = giftSession(`cs_g6_${tag}`, "pack20", `new4-${tag}@example.com`);
    await expect(billing.fulfilCheckout(session)).rejects.toThrow(/Stripe will retry/u);
    const lostToken = tokenFromEmail();
    expect(mail.sendPackReceiptEmail).not.toHaveBeenCalled();

    await billing.fulfilCheckout(session); // Stripe's retry
    const token = tokenFromEmail();
    expect(token).not.toBe(lostToken);
    expect(mail.sendPackReceiptEmail).toHaveBeenCalledTimes(1);

    await billing.fulfilCheckout(session); // a later repeat sends nothing more
    expect(mail.sendGiftEmail).toHaveBeenCalledTimes(2);
    expect(mail.sendPackReceiptEmail).toHaveBeenCalledTimes(1);

    const someone = await newUser(`y-${tag}@example.com`);
    expect(await gifts.claimGift(someone, lostToken)).toBeNull();
    expect(await gifts.claimGift(someone, token)).not.toBeNull();
    expect((await status(someone)).packCredits).toBe(20);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM purchases WHERE session_id = $1`, [session.id]);
    expect(rows[0].n).toBe(1);
  });

  it("refuses a made-up code", async () => {
    const someone = await newUser(`x-${tag}@example.com`);
    expect(await gifts.claimGift(someone, "not-a-real-code")).toBeNull();
  });

  it("names the buyer by email when they have no name", async () => {
    await pool.query(`UPDATE users SET name = NULL WHERE id = $1`, [buyerId]);
    await billing.fulfilCheckout(giftSession(`cs_g5_${tag}`, "pack20", `new3-${tag}@example.com`));
    expect(mail.sendGiftEmail.mock.calls[0]![1].fromName).toBe(`buyer-${tag}@example.com`);
  });
});
