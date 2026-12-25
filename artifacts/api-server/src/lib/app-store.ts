import {
  Environment,
  NotificationTypeV2,
  SignedDataVerifier,
  Type,
  VerificationException,
  VerificationStatus,
  type JWSTransactionDecodedPayload,
} from "@apple/app-store-server-library";
import { pool } from "@workspace/db";
import { PRODUCTS, isProductId } from "./billing";
import { addPackCredits } from "./entitlements";
import { logger } from "./logger";
import { voidPurchase } from "./store-refunds";

/**
 * Packs bought in the iOS app with Apple's In-App Purchase (StoreKit 2).
 *
 * The app buys the product with StoreKit, then sends the signed transaction (a JWS
 * that Apple signed) here. The server checks Apple's signature up to Apple's root
 * certificate, the bundle ID, the environment and the product, adds the pack's
 * credits once per transaction (the same `purchases` table as Stripe and Google
 * Play, keyed "apple:<transactionId>"), and only then does the app finish the
 * transaction. A purchase Apple refunds is reported by an App Store Server
 * Notification (`handleAppStoreNotification`), which takes its credits back.
 *
 * Needs APPLE_APP_ID: the app's numeric Apple ID from App Store Connect (App
 * Information → Apple ID). The App Store product IDs are the keys of PRODUCTS
 * (pack20, attach20, ...), all of type Consumable. Purchases made in Apple's
 * sandbox (TestFlight, App Review, sandbox testers) are accepted too, because
 * App Review buys in the sandbox against the live server.
 */

/** The iOS app's bundle ID: fixed for ever once the app is on the App Store. */
export const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID?.trim() || "live.iqra.app";

/**
 * Apple Root CA - G3, from https://www.apple.com/certificateauthority/AppleRootCA-G3.cer
 * (SHA-256 63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79,
 * valid until 30 April 2039). App Store transactions are signed by a chain that ends here.
 */
const APPLE_ROOT_CA_G3 =
  "MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==";

type Verifiers = { production: SignedDataVerifier; sandbox: SignedDataVerifier };

let verifiers: Verifiers | null | undefined;

function appStoreVerifiers(): Verifiers | null {
  if (verifiers !== undefined) return verifiers;
  const appAppleId = Number(process.env.APPLE_APP_ID?.trim());
  if (!Number.isSafeInteger(appAppleId) || appAppleId <= 0) return (verifiers = null);
  const roots = [Buffer.from(APPLE_ROOT_CA_G3, "base64")];
  // Online checks: certificate revocation (OCSP) and expiry against today's date.
  verifiers = {
    production: new SignedDataVerifier(roots, true, Environment.PRODUCTION, IOS_BUNDLE_ID, appAppleId),
    sandbox: new SignedDataVerifier(roots, true, Environment.SANDBOX, IOS_BUNDLE_ID),
  };
  return verifiers;
}

export function appStoreConfigured(): boolean {
  return appStoreVerifiers() !== null;
}

/**
 * The environment a signed App Store payload says it comes from, read before the
 * signature is checked, only to pick which verifier checks it. The verifier then
 * checks the signature and that the environment matches.
 */
function claimedEnvironment(jws: string): "Sandbox" | "Production" {
  try {
    const payload = JSON.parse(Buffer.from(jws.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      environment?: unknown;
      data?: { environment?: unknown };
    };
    const environment = payload.environment ?? payload.data?.environment;
    return environment === Environment.SANDBOX ? "Sandbox" : "Production";
  } catch {
    return "Production";
  }
}

function verifierFor(jws: string): SignedDataVerifier {
  const all = appStoreVerifiers()!;
  return claimedEnvironment(jws) === "Sandbox" ? all.sandbox : all.production;
}

/** Whether a failed check is worth repeating (Apple's revocation server could not be reached). */
function retryable(error: unknown): boolean {
  return error instanceof VerificationException && error.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE;
}

export function appleSessionId(transactionId: string): string {
  return `apple:${transactionId}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Who the purchase is for. The app sets the transaction's appAccountToken to the
 * signed-in user's id when it buys, so a purchase that reaches the server later
 * (the app closed before it was sent, or another account is signed in by then)
 * still goes to the account that bought it.
 */
async function buyerOf(transaction: JWSTransactionDecodedPayload, sender: string): Promise<string> {
  const token = transaction.appAccountToken?.toLowerCase();
  if (!token || !UUID.test(token) || token === sender) return sender;
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM users WHERE id = $1", [token]);
  return rows[0]?.id ?? sender;
}

export type AppStorePurchaseResult =
  | { ok: true; status: "added" | "already_added"; transactionId: string }
  | { ok: false; httpStatus: 400 | 501 | 502; error: string };

/** Checks an App Store transaction and, if it is a paid IQRA pack, adds its credits. Safe to repeat. */
export async function confirmAppStorePurchase(userId: string, signedTransaction: string): Promise<AppStorePurchaseResult> {
  if (!appStoreVerifiers()) return { ok: false, httpStatus: 501, error: "App Store purchases are not set up yet." };

  let transaction: JWSTransactionDecodedPayload;
  try {
    transaction = await verifierFor(signedTransaction).verifyAndDecodeTransaction(signedTransaction);
  } catch (error) {
    if (retryable(error)) {
      logger.error({ userId, err: error }, "App Store purchase check could not reach Apple");
      return { ok: false, httpStatus: 502, error: "Could not reach the App Store. Your purchase is safe: open Prices again in a minute." };
    }
    logger.warn({ userId, err: error }, "App Store transaction failed verification");
    return { ok: false, httpStatus: 400, error: "The App Store could not confirm this purchase." };
  }

  const { productId, transactionId } = transaction;
  if (!transactionId || !isProductId(productId)) {
    logger.warn({ userId, productId }, "App Store transaction is not an IQRA pack");
    return { ok: false, httpStatus: 400, error: "Unknown product." };
  }
  if (transaction.type !== Type.CONSUMABLE) {
    logger.warn({ userId, productId, type: transaction.type }, "App Store product is not a consumable");
    return { ok: false, httpStatus: 400, error: "Unknown product." };
  }
  if (transaction.revocationDate) {
    return { ok: false, httpStatus: 400, error: "This purchase was refunded." };
  }

  const buyer = await buyerOf(transaction, userId);
  const pack = PRODUCTS[productId];
  const added = await addPackCredits({
    sessionId: appleSessionId(transactionId),
    userId: buyer,
    product: productId,
    credits: pack.credits,
    amountUsdCents: pack.cents,
    balance: pack.balance,
  });
  if (added) {
    await pool.query("UPDATE purchases SET store = 'apple', store_order_id = $2 WHERE session_id = $1", [
      appleSessionId(transactionId),
      transactionId,
    ]);
  }
  logger.info(
    { userId: buyer, sentBy: buyer === userId ? undefined : userId, product: productId, added, environment: transaction.environment },
    "App Store pack bought",
  );
  return { ok: true, status: added ? "added" : "already_added", transactionId };
}

export type NotificationResult = "handled" | "invalid" | "retry";

/**
 * An App Store Server Notification (version 2), sent by Apple to
 * /api/billing/apple/notifications. A refund or a revoked purchase takes the
 * pack's credits back, once. Every other notification is accepted and ignored.
 */
export async function handleAppStoreNotification(signedPayload: string): Promise<NotificationResult> {
  if (!appStoreVerifiers()) return "retry";
  try {
    const notification = await verifierFor(signedPayload).verifyAndDecodeNotification(signedPayload);
    const type = notification.notificationType;
    if (type !== NotificationTypeV2.REFUND && type !== NotificationTypeV2.REVOKE) {
      logger.info({ type, subtype: notification.subtype }, "App Store notification ignored");
      return "handled";
    }
    const signedTransaction = notification.data?.signedTransactionInfo;
    if (!signedTransaction) return "invalid";
    const transaction = await verifierFor(signedTransaction).verifyAndDecodeTransaction(signedTransaction);
    if (!transaction.transactionId) return "invalid";
    const voided = await voidPurchase(appleSessionId(transaction.transactionId));
    logger.info({ type, product: transaction.productId, voided }, "App Store refund");
    return "handled";
  } catch (error) {
    if (retryable(error)) return "retry";
    if (error instanceof VerificationException) {
      logger.warn({ err: error }, "App Store notification failed verification");
      return "invalid";
    }
    throw error;
  }
}

/** For tests. */
export function resetAppStoreForTests(): void {
  verifiers = undefined;
}
