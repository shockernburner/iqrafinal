/**
 * Packs bought with Apple In-App Purchase, against a real database, with Apple's
 * signature check mocked (real transactions are signed by Apple only).
 * Runs only when APP_STORE_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";

vi.mock("../logger.js", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const verifyTransaction = vi.fn();
const verifyNotification = vi.fn();
const constructed: { environment: string; bundleId: string; appAppleId?: number }[] = [];

vi.mock("@apple/app-store-server-library", async (importOriginal) => {
  const real = await importOriginal<typeof import("@apple/app-store-server-library")>();
  return {
    ...real,
    SignedDataVerifier: class {
      constructor(_roots: Buffer[], _online: boolean, environment: string, bundleId: string, appAppleId?: number) {
        constructed.push({ environment, bundleId, appAppleId });
        this.environment = environment;
      }
      environment: string;
      verifyAndDecodeTransaction(jws: string) {
        return verifyTransaction(this.environment, jws);
      }
      verifyAndDecodeNotification(jws: string) {
        return verifyNotification(this.environment, jws);
      }
    },
  };
});

const url = process.env.APP_STORE_PG_TEST_URL;

/** A JWS-shaped string whose payload names an environment, as Apple's do. */
function jws(payload: object): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "ES256" })}.${part(payload)}.sig`;
}

describe.skipIf(!url)("App Store purchases (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let store: typeof import("../app-store.js");
  let real: typeof import("@apple/app-store-server-library");
  let userId: string;
  let transactionId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.APPLE_APP_ID = "6700000001";
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    store = await import("../app-store.js");
    real = await vi.importActual("@apple/app-store-server-library");
  });

  beforeEach(async () => {
    verifyTransaction.mockReset();
    verifyNotification.mockReset();
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('apple-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    userId = rows[0]!.id;
    transactionId = String(2000000000000000 + Math.floor(Math.random() * 1e12));
  });

  afterAll(async () => {
    await pool?.end();
  });

  function transaction(overrides: object = {}) {
    return {
      transactionId,
      originalTransactionId: transactionId,
      productId: "pack20",
      bundleId: "live.iqra.app",
      type: "Consumable",
      environment: "Production",
      appAccountToken: userId,
      ...overrides,
    };
  }

  async function balances(id = userId) {
    const { rows } = await pool.query<{ pack_credits: number; attachment_credits: number; voice_minutes: number }>(
      "SELECT pack_credits, attachment_credits, voice_minutes FROM user_entitlements WHERE user_id = $1",
      [id],
    );
    return rows[0] ?? { pack_credits: 0, attachment_credits: 0, voice_minutes: 0 };
  }

  it("builds one verifier per environment for the app's bundle ID", () => {
    expect(store.appStoreConfigured()).toBe(true);
    expect(constructed).toEqual([
      { environment: "Production", bundleId: "live.iqra.app", appAppleId: 6700000001 },
      { environment: "Sandbox", bundleId: "live.iqra.app", appAppleId: undefined },
    ]);
  });

  it("adds a pack once, however often the same transaction is sent", async () => {
    verifyTransaction.mockResolvedValue(transaction());
    const signed = jws({ environment: "Production" });
    expect(await store.confirmAppStorePurchase(userId, signed)).toEqual({ ok: true, status: "added", transactionId });
    expect(await store.confirmAppStorePurchase(userId, signed)).toEqual({ ok: true, status: "already_added", transactionId });
    expect((await balances()).pack_credits).toBe(20);
    expect(verifyTransaction).toHaveBeenCalledWith("Production", signed);
    const { rows } = await pool.query("SELECT store, store_order_id, amount_usd_cents FROM purchases WHERE session_id = $1", [
      `apple:${transactionId}`,
    ]);
    expect(rows[0]).toEqual({ store: "apple", store_order_id: transactionId, amount_usd_cents: 1499 });
  });

  it("checks a sandbox transaction with the sandbox verifier, and adds file credits and voice minutes to their own balances", async () => {
    verifyTransaction.mockResolvedValueOnce(transaction({ productId: "attach20", environment: "Sandbox" }));
    expect((await store.confirmAppStorePurchase(userId, jws({ environment: "Sandbox" }))).ok).toBe(true);
    expect(verifyTransaction).toHaveBeenLastCalledWith("Sandbox", expect.any(String));
    transactionId = `${transactionId}1`;
    verifyTransaction.mockResolvedValueOnce(transaction({ productId: "voice30" }));
    expect((await store.confirmAppStorePurchase(userId, jws({ environment: "Production" }))).ok).toBe(true);
    expect(await balances()).toEqual({ pack_credits: 0, attachment_credits: 20, voice_minutes: 30 });
  });

  it("gives the pack to the account that bought it, even when another account sends it", async () => {
    const other = (await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('apple-' || gen_random_uuid() || '@example.com', 'Other') RETURNING id`,
    )).rows[0]!.id;
    verifyTransaction.mockResolvedValue(transaction({ appAccountToken: userId.toUpperCase() }));
    expect((await store.confirmAppStorePurchase(other, jws({}))).ok).toBe(true);
    expect((await balances()).pack_credits).toBe(20);
    expect((await balances(other)).pack_credits).toBe(0);
  });

  it("gives the pack to the sender when the buyer's token names no account", async () => {
    verifyTransaction.mockResolvedValue(transaction({ appAccountToken: crypto.randomUUID() }));
    expect((await store.confirmAppStorePurchase(userId, jws({}))).ok).toBe(true);
    expect((await balances()).pack_credits).toBe(20);
  });

  it("refuses transactions that fail Apple's check, are not IQRA consumables, or were refunded", async () => {
    verifyTransaction.mockRejectedValueOnce(new real.VerificationException(real.VerificationStatus.VERIFICATION_FAILURE));
    expect(await store.confirmAppStorePurchase(userId, jws({}))).toMatchObject({ ok: false, httpStatus: 400 });
    verifyTransaction.mockResolvedValueOnce(transaction({ productId: "something_else" }));
    expect(await store.confirmAppStorePurchase(userId, jws({}))).toMatchObject({ ok: false, httpStatus: 400, error: "Unknown product." });
    verifyTransaction.mockResolvedValueOnce(transaction({ type: "Non-Consumable" }));
    expect(await store.confirmAppStorePurchase(userId, jws({}))).toMatchObject({ ok: false, httpStatus: 400 });
    verifyTransaction.mockResolvedValueOnce(transaction({ revocationDate: Date.now() }));
    expect(await store.confirmAppStorePurchase(userId, jws({}))).toMatchObject({ ok: false, httpStatus: 400 });
    expect((await balances()).pack_credits).toBe(0);
  });

  it("asks the app to try again later when Apple's revocation check can't be reached", async () => {
    verifyTransaction.mockRejectedValueOnce(new real.VerificationException(real.VerificationStatus.RETRYABLE_VERIFICATION_FAILURE));
    expect(await store.confirmAppStorePurchase(userId, jws({}))).toMatchObject({ ok: false, httpStatus: 502 });
  });

  it("takes the credits back once when Apple reports a refund, and ignores other notifications", async () => {
    verifyTransaction.mockResolvedValue(transaction({ productId: "pack100" }));
    await store.confirmAppStorePurchase(userId, jws({}));
    expect((await balances()).pack_credits).toBe(100);

    const refund = jws({ data: { environment: "Sandbox" } });
    verifyNotification.mockResolvedValue({ notificationType: "REFUND", data: { signedTransactionInfo: jws({}) } });
    expect(await store.handleAppStoreNotification(refund)).toBe("handled");
    expect(verifyNotification).toHaveBeenCalledWith("Sandbox", refund);
    expect(await store.handleAppStoreNotification(refund)).toBe("handled");
    expect((await balances()).pack_credits).toBe(0);

    verifyNotification.mockResolvedValue({ notificationType: "CONSUMPTION_REQUEST", data: {} });
    expect(await store.handleAppStoreNotification(jws({}))).toBe("handled");

    verifyNotification.mockRejectedValue(new real.VerificationException(real.VerificationStatus.VERIFICATION_FAILURE));
    expect(await store.handleAppStoreNotification(jws({}))).toBe("invalid");
  });
});

describe("Apple's root certificate", () => {
  it("is Apple Root CA - G3, byte for byte", async () => {
    const source = await import("node:fs").then((fs) => fs.readFileSync(new URL("../app-store.ts", import.meta.url), "utf8"));
    const base64 = /const APPLE_ROOT_CA_G3 =\s*"([^"]+)"/u.exec(source)![1]!;
    const { X509Certificate } = await import("node:crypto");
    const cert = new X509Certificate(Buffer.from(base64, "base64"));
    expect(cert.subject).toContain("CN=Apple Root CA - G3");
    expect(cert.fingerprint256).toBe(
      "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79",
    );
  });
});
