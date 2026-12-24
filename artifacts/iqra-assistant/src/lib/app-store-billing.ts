/**
 * Buying packs with Apple In-App Purchase inside the iOS app (StoreKit 2, through
 * the app's native bridge, ios/IQRA/Store.swift). The App Store product IDs are the
 * same as the server's (pack20, attach20, voice30, ...), all Consumable.
 *
 * After Apple takes the payment, the app hands over the signed transaction, which
 * goes to the server. The server checks Apple's signature and adds the credits once;
 * only then is the transaction finished. If the app closes before that, StoreKit
 * keeps the transaction unfinished and `restoreAppStorePurchases` sends it again.
 */

import { confirmAppStorePurchase } from "@workspace/api-client-react";
import { isCancelled, native } from "@/lib/ios-app";

type NativeProduct = { id: string; displayPrice: string };
type SignedTransaction = { signedTransaction: string; transactionId: string };
type NativePurchase = { status: "purchased"; signedTransaction: string; transactionId: string } | { status: "pending" | "cancelled" };

/** Each product's price as the App Store shows it to this user, in their own currency. Empty if the App Store can't be reached. */
export async function appStorePrices(productIds: string[]): Promise<Record<string, string>> {
  const products = await native<NativeProduct[]>("products", { productIds }).catch(() => [] as NativeProduct[]);
  return Object.fromEntries(products.map((product) => [product.id, product.displayPrice]));
}

/** Has the server add a paid transaction, then tells StoreKit it is done. */
async function deliver(transaction: SignedTransaction): Promise<void> {
  await confirmAppStorePurchase({ signedTransaction: transaction.signedTransaction });
  await native("finish", { transactionId: transaction.transactionId });
}

export type AppStoreBuyResult = "added" | "pending" | "cancelled";

/**
 * Shows Apple's payment sheet for one product, then has the server add it.
 * `accountId` (the signed-in user's id) goes into the transaction as its
 * appAccountToken, so the pack always reaches the account that bought it.
 */
export async function buyOnAppStore(product: string, accountId: string): Promise<AppStoreBuyResult> {
  let purchase: NativePurchase;
  try {
    purchase = await native<NativePurchase>("purchase", { productId: product, accountToken: accountId });
  } catch (error) {
    if (isCancelled(error)) return "cancelled";
    throw error;
  }
  if (purchase.status !== "purchased") return purchase.status;
  await deliver(purchase);
  return "added";
}

/** Sends the server any paid transaction that isn't finished yet. Returns how many were sent. */
export async function restoreAppStorePurchases(): Promise<number> {
  const waiting = await native<SignedTransaction[]>("unfinished").catch(() => [] as SignedTransaction[]);
  let sent = 0;
  for (const transaction of waiting) {
    try {
      await deliver(transaction);
      sent++;
    } catch {
      // Tried again the next time Prices opens.
    }
  }
  return sent;
}
