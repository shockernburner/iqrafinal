import { GoogleAuth } from "google-auth-library";
import { pool } from "@workspace/db";
import { PRODUCTS, isProductId, type ProductId } from "./billing";
import { addPackCredits } from "./entitlements";
import { logger } from "./logger";
import { ANDROID_PACKAGE_NAME } from "./asset-links";

/**
 * Packs bought in the Android app through Google Play Billing.
 *
 * The app (a Trusted Web Activity) pays with the Digital Goods API, then sends
 * the purchase token here. The server asks Google whether the purchase is real
 * and paid, adds the pack's credits once per token (the same `purchases` table
 * as Stripe, keyed "play:<token>"), and consumes the purchase so it can be
 * bought again. A purchase Google refunds or charges back is found by
 * `syncVoidedPlayPurchases`, which takes its credits back.
 *
 * Needs GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: the JSON key of a Google Cloud service
 * account that Play Console has given "View financial data" and "Manage orders".
 * The Play product IDs are the same as the keys of PRODUCTS (pack20, attach20, ...).
 */

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

let auth: GoogleAuth | null | undefined;

function playAuth(): GoogleAuth | null {
  if (auth !== undefined) return auth;
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) return (auth = null);
  try {
    auth = new GoogleAuth({
      credentials: JSON.parse(raw),
      scopes: ["https://www.googleapis.com/auth/androidpublisher"],
    });
  } catch (err) {
    logger.error({ err }, "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid JSON");
    auth = null;
  }
  return auth;
}

export function playBillingConfigured(): boolean {
  return playAuth() !== null;
}

async function call<T>(method: "GET" | "POST", path: string): Promise<{ status: number; data: T | null }> {
  const client = await playAuth()!.getClient();
  const res = await client.request<T>({ url: `${API}/${ANDROID_PACKAGE_NAME}/${path}`, method, validateStatus: () => true });
  return { status: res.status, data: (res.data ?? null) as T | null };
}

/** The parts of Google's ProductPurchase that are used here. */
type ProductPurchase = {
  purchaseState?: number; // 0 purchased, 1 cancelled, 2 pending
  consumptionState?: number; // 0 not yet consumed, 1 consumed
  orderId?: string;
  purchaseType?: number; // 0 test (licence tester), 1 promo, 2 rewarded; absent for a real purchase
};

export type PlayPurchaseResult =
  | { ok: true; status: "added" | "already_added" | "pending" }
  | { ok: false; httpStatus: 400 | 501 | 502; error: string };

function tokenPath(product: ProductId, purchaseToken: string) {
  return `purchases/products/${encodeURIComponent(product)}/tokens/${encodeURIComponent(purchaseToken)}`;
}

export function playSessionId(purchaseToken: string): string {
  return `play:${purchaseToken}`;
}

/** Checks a purchase with Google and, if it is paid, adds its credits to this user. Safe to repeat. */
export async function confirmPlayPurchase(userId: string, product: string, purchaseToken: string): Promise<PlayPurchaseResult> {
  if (!playAuth()) return { ok: false, httpStatus: 501, error: "Google Play purchases are not set up yet." };
  if (!isProductId(product)) return { ok: false, httpStatus: 400, error: "Unknown product." };

  const { status, data } = await call<ProductPurchase>("GET", tokenPath(product, purchaseToken));
  if (status === 400 || status === 404 || status === 410) {
    logger.warn({ userId, product, status }, "Google Play does not know this purchase");
    return { ok: false, httpStatus: 400, error: "Google Play could not find this purchase." };
  }
  if (status !== 200 || !data) {
    logger.error({ userId, product, status }, "Google Play purchase check failed");
    return { ok: false, httpStatus: 502, error: "Could not reach Google Play. Your purchase is safe: open Prices again in a minute." };
  }
  if (data.purchaseState === 2) return { ok: true, status: "pending" };
  if (data.purchaseState !== 0) return { ok: false, httpStatus: 400, error: "This purchase was cancelled." };

  const pack = PRODUCTS[product];
  const added = await addPackCredits({
    sessionId: playSessionId(purchaseToken),
    userId,
    product,
    credits: pack.credits,
    amountUsdCents: pack.cents,
    balance: pack.balance,
  });
  if (added) {
    await pool.query("UPDATE purchases SET store = 'play', store_order_id = $2 WHERE session_id = $1", [
      playSessionId(purchaseToken),
      data.orderId ?? null,
    ]);
  }
  logger.info({ userId, product, added, test: data.purchaseType === 0 }, "Google Play pack bought");

  // Consuming lets the same pack be bought again. If it fails, the app sends the
  // token again next time (it lists unconsumed purchases), and only the consume repeats.
  if (data.consumptionState !== 1) {
    const consumed = await call("POST", `${tokenPath(product, purchaseToken)}:consume`);
    if (consumed.status !== 200 && consumed.status !== 204) {
      logger.error({ userId, product, status: consumed.status }, "Could not consume a Google Play purchase");
    }
  }
  return { ok: true, status: added ? "added" : "already_added" };
}

type VoidedPurchase = { purchaseToken?: string; orderId?: string; voidedTimeMillis?: string };
type VoidedList = { voidedPurchases?: VoidedPurchase[]; tokenPagination?: { nextPageToken?: string } };

/** Takes back the credits of one refunded purchase, once. Returns true if it did. */
export async function voidPlayPurchase(purchaseToken: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ user_id: string | null; product: string }>(
      `UPDATE purchases SET voided_at = now()
        WHERE session_id = $1 AND voided_at IS NULL
        RETURNING user_id, product`,
      [playSessionId(purchaseToken)],
    );
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return false;
    }
    if (row.user_id && isProductId(row.product)) {
      const pack = PRODUCTS[row.product];
      const column = pack.balance === "attachments" ? "attachment_credits" : pack.balance === "voice" ? "voice_minutes" : "pack_credits";
      // Credits already used can't be taken back: the balance stops at zero.
      await client.query(
        `UPDATE user_entitlements SET ${column} = GREATEST(${column} - $2, 0), updated_at = now() WHERE user_id = $1`,
        [row.user_id, pack.credits],
      );
    }
    await client.query("COMMIT");
    logger.info({ userId: row.user_id, product: row.product }, "Google Play purchase refunded: credits taken back");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Reads Google's list of refunded purchases (the last 30 days) and takes their credits back. */
export async function syncVoidedPlayPurchases(): Promise<number> {
  if (!playAuth()) return 0;
  let voided = 0;
  let pageToken: string | undefined;
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  do {
    const query = new URLSearchParams({ startTime: String(since), maxResults: "1000" });
    if (pageToken) query.set("token", pageToken);
    const { status, data } = await call<VoidedList>("GET", `purchases/voidedpurchases?${query}`);
    if (status !== 200 || !data) {
      logger.error({ status }, "Could not read Google Play refunds");
      return voided;
    }
    for (const purchase of data.voidedPurchases ?? []) {
      if (purchase.purchaseToken && (await voidPlayPurchase(purchase.purchaseToken))) voided++;
    }
    pageToken = data.tokenPagination?.nextPageToken;
  } while (pageToken);
  return voided;
}

let timer: NodeJS.Timeout | undefined;

/** Checks for refunds now and every 6 hours, while Google Play is set up. */
export function startPlayRefundSync(): void {
  if (!playAuth() || timer) return;
  const run = () => void syncVoidedPlayPurchases().catch((err) => logger.error({ err }, "Google Play refund check failed"));
  run();
  timer = setInterval(run, 6 * 60 * 60 * 1000);
  timer.unref();
}

/** For tests. */
export function resetPlayAuthForTests(): void {
  auth = undefined;
}
