/**
 * Buying packs with Google Play inside the Android app, through the Digital Goods
 * API and Payment Request (https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
 * The Play product IDs are the same as the server's (pack20, attach20, voice30, ...).
 *
 * After Google takes the payment, the purchase token goes to the server, which checks
 * it with Google, adds the credits once and consumes the purchase. If the app is
 * closed before that, `restorePlayPurchases` sends any purchase still waiting.
 */

import { confirmPlayPurchase } from "@workspace/api-client-react";

const PLAY_BILLING = "https://play.google.com/billing";

type ItemDetails = { itemId: string; title: string; price: { currency: string; value: string } };
type PurchaseDetails = { itemId: string; purchaseToken: string };
type DigitalGoodsService = {
  getDetails(itemIds: string[]): Promise<ItemDetails[]>;
  listPurchases(): Promise<PurchaseDetails[]>;
};

declare global {
  interface Window {
    getDigitalGoodsService?: (paymentMethod: string) => Promise<DigitalGoodsService>;
  }
}

let service: Promise<DigitalGoodsService | null> | null = null;

/** Google Play's billing service, or null where it isn't available (outside the app, or no Play Store). */
export function playService(): Promise<DigitalGoodsService | null> {
  if (!service) {
    service =
      typeof window !== "undefined" && window.getDigitalGoodsService
        ? window.getDigitalGoodsService(PLAY_BILLING).catch(() => null)
        : Promise.resolve(null);
  }
  return service;
}

/** Each product's price as Google Play shows it to this user, in their own currency. */
export async function playPrices(itemIds: string[]): Promise<Record<string, string>> {
  const play = await playService();
  if (!play) return {};
  const details = await play.getDetails(itemIds).catch(() => [] as ItemDetails[]);
  const prices: Record<string, string> = {};
  for (const item of details) {
    try {
      prices[item.itemId] = new Intl.NumberFormat(undefined, { style: "currency", currency: item.price.currency }).format(
        Number(item.price.value),
      );
    } catch {
      prices[item.itemId] = `${item.price.value} ${item.price.currency}`;
    }
  }
  return prices;
}

export type PlayBuyResult = "added" | "pending" | "cancelled";

/** Shows Google Play's payment sheet for one product, then has the server add it. */
export async function buyOnPlay(product: string): Promise<PlayBuyResult> {
  const request = new PaymentRequest([{ supportedMethods: PLAY_BILLING, data: { sku: product } }], {
    // Google Play charges its own price; Payment Request still needs a total.
    total: { label: "Total", amount: { currency: "USD", value: "0" } },
  });
  let response: PaymentResponse;
  try {
    response = await request.show();
  } catch (error) {
    if ((error as DOMException | null)?.name === "AbortError") return "cancelled";
    throw error;
  }
  const { purchaseToken } = response.details as { purchaseToken: string };
  try {
    const result = await confirmPlayPurchase({ product: product as never, purchaseToken });
    await response.complete("success");
    return result.status === "pending" ? "pending" : "added";
  } catch (error) {
    await response.complete("fail").catch(() => undefined);
    throw error;
  }
}

/** Sends the server any paid purchase it hasn't added yet. Returns how many were added. */
export async function restorePlayPurchases(): Promise<number> {
  const play = await playService();
  if (!play) return 0;
  const purchases = await play.listPurchases().catch(() => [] as PurchaseDetails[]);
  let added = 0;
  for (const purchase of purchases) {
    try {
      const result = await confirmPlayPurchase({ product: purchase.itemId as never, purchaseToken: purchase.purchaseToken });
      if (result.status === "added") added++;
    } catch {
      // Tried again the next time Prices opens.
    }
  }
  return added;
}
