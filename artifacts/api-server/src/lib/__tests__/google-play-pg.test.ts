/**
 * Packs bought with Google Play, against a real database, with Google's API mocked.
 * Runs only when GOOGLE_PLAY_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";

vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const request = vi.fn();
vi.mock("google-auth-library", () => ({
  GoogleAuth: class {
    async getClient() {
      return { request };
    }
  },
}));

const url = process.env.GOOGLE_PLAY_PG_TEST_URL;

type Call = { url: string; method: string };
const PURCHASED = { purchaseState: 0, consumptionState: 0, orderId: "GPA.1234-5678-9012-34567" };

describe.skipIf(!url)("Google Play purchases (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let play: typeof import("../google-play.js");
  let userId: string;
  let token: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({ type: "service_account", client_email: "x@y", private_key: "k" });
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    play = await import("../google-play.js");
  });

  beforeEach(async () => {
    request.mockReset();
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('play-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    userId = rows[0]!.id;
    token = `token-${crypto.randomUUID()}`;
  });

  afterAll(async () => {
    await pool?.end();
  });

  /** Google answers the purchase check with `purchase`, and every consume with 204. */
  function google(purchase: object | null, status = 200) {
    request.mockImplementation(async ({ method }: Call) =>
      method === "GET" ? { status, data: purchase } : { status: 204, data: null },
    );
  }

  async function balances() {
    const { rows } = await pool.query<{ pack_credits: number; attachment_credits: number; voice_minutes: number }>(
      "SELECT pack_credits, attachment_credits, voice_minutes FROM user_entitlements WHERE user_id = $1",
      [userId],
    );
    return rows[0] ?? { pack_credits: 0, attachment_credits: 0, voice_minutes: 0 };
  }

  it("checks the purchase with Google, adds the pack once, and consumes it", async () => {
    google(PURCHASED);
    expect(await play.confirmPlayPurchase(userId, "pack20", token)).toEqual({ ok: true, status: "added" });
    expect((await balances()).pack_credits).toBe(20);

    const calls = request.mock.calls.map(([c]) => `${(c as Call).method} ${(c as Call).url}`);
    expect(calls).toEqual([
      `GET https://androidpublisher.googleapis.com/androidpublisher/v3/applications/live.iqra.app/purchases/products/pack20/tokens/${token}`,
      `POST https://androidpublisher.googleapis.com/androidpublisher/v3/applications/live.iqra.app/purchases/products/pack20/tokens/${token}:consume`,
    ]);
    const { rows } = await pool.query("SELECT store, store_order_id, product, user_id FROM purchases WHERE session_id = $1", [`play:${token}`]);
    expect(rows[0]).toEqual({ store: "play", store_order_id: PURCHASED.orderId, product: "pack20", user_id: userId });
  });

  it("never adds the same purchase twice, even when sent again or at the same time", async () => {
    google(PURCHASED);
    const results = await Promise.all([1, 2, 3].map(() => play.confirmPlayPurchase(userId, "attach20", token)));
    expect(results.filter((r) => r.ok && r.status === "added")).toHaveLength(1);
    expect(results.filter((r) => r.ok && r.status === "already_added")).toHaveLength(2);
    expect((await balances()).attachment_credits).toBe(20);
  });

  it("adds voice packs to voice minutes", async () => {
    google(PURCHASED);
    await play.confirmPlayPurchase(userId, "voice30", token);
    expect(await balances()).toEqual({ pack_credits: 0, attachment_credits: 0, voice_minutes: 30 });
  });

  it("does not consume a purchase Google already consumed", async () => {
    google({ ...PURCHASED, consumptionState: 1 });
    await play.confirmPlayPurchase(userId, "pack20", token);
    expect(request.mock.calls.map(([c]) => (c as Call).method)).toEqual(["GET"]);
  });

  it("adds nothing while a purchase is pending", async () => {
    google({ purchaseState: 2 });
    expect(await play.confirmPlayPurchase(userId, "pack20", token)).toEqual({ ok: true, status: "pending" });
    expect((await balances()).pack_credits).toBe(0);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("refuses a cancelled purchase and a token Google does not know", async () => {
    google({ purchaseState: 1 });
    expect(await play.confirmPlayPurchase(userId, "pack20", token)).toMatchObject({ ok: false, httpStatus: 400 });
    google(null, 404);
    expect(await play.confirmPlayPurchase(userId, "pack20", token)).toMatchObject({ ok: false, httpStatus: 400 });
    google(null, 503);
    expect(await play.confirmPlayPurchase(userId, "pack20", token)).toMatchObject({ ok: false, httpStatus: 502 });
    expect((await balances()).pack_credits).toBe(0);
  });

  it("refuses a product IQRA does not sell, without asking Google", async () => {
    expect(await play.confirmPlayPurchase(userId, "pack5", token)).toMatchObject({ ok: false, httpStatus: 400 });
    expect(request).not.toHaveBeenCalled();
  });

  it("takes a refunded pack's credits back once, never below zero", async () => {
    google(PURCHASED);
    await play.confirmPlayPurchase(userId, "pack20", token);
    await pool.query("UPDATE user_entitlements SET pack_credits = 5 WHERE user_id = $1", [userId]); // 15 already used

    request.mockReset().mockResolvedValueOnce({
      status: 200,
      data: { voidedPurchases: [{ purchaseToken: token }], tokenPagination: { nextPageToken: "page2" } },
    }).mockResolvedValueOnce({ status: 200, data: { voidedPurchases: [{ purchaseToken: "unknown-token" }] } });
    expect(await play.syncVoidedPlayPurchases()).toBe(1);
    expect((await balances()).pack_credits).toBe(0);
    expect((request.mock.calls[1]![0] as Call).url).toContain("token=page2");

    // The same refund seen again changes nothing.
    await pool.query("UPDATE user_entitlements SET pack_credits = 20 WHERE user_id = $1", [userId]);
    expect(await play.voidPlayPurchase(token)).toBe(false);
    expect((await balances()).pack_credits).toBe(20);
  });
});
