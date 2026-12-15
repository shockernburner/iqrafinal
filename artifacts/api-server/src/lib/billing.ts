import type Stripe from "stripe";
import { addPackCredits } from "./entitlements";
import { logger } from "./logger";

/**
 * What can be bought: question packs only, one-time, at one flat US-dollar price
 * everywhere, so there is no cheaper country to buy from and resell. The prices
 * are agreed in docs/PRICING.md: each leaves 20% profit after tax even at a 40%
 * Ramadan discount, at a 30% store fee, 20% VAT and the free users each buyer
 * carries; __tests__/billing-prices.test.ts checks this.
 */
export const PRODUCTS = {
  pack20: { name: "IQRA: 20 questions", cents: 1499, credits: 20 },
  pack100: { name: "IQRA: 100 questions", cents: 3499, credits: 100 },
  pack200: { name: "IQRA: 200 questions", cents: 5999, credits: 200 },
  pack1000: { name: "IQRA: 1,000 questions", cents: 25999, credits: 1000 },
} as const;

export type ProductId = keyof typeof PRODUCTS;

export function isProductId(value: unknown): value is ProductId {
  return typeof value === "string" && Object.hasOwn(PRODUCTS, value);
}

/** Metadata "kind" of a Checkout session: a pack purchase is not a donation. */
export function checkoutKind(session: Pick<Stripe.Checkout.Session, "metadata">): "pack" | null {
  return session.metadata?.["kind"] === "pack" ? "pack" : null;
}

/** A completed Checkout session for a pack. Safe to repeat for the same session. */
export async function fulfilCheckout(session: Stripe.Checkout.Session): Promise<void> {
  const userId = session.metadata?.["userId"];
  const product = session.metadata?.["product"];
  if (!checkoutKind(session) || !userId || !isProductId(product)) {
    logger.warn({ sessionId: session.id, product }, "Checkout session is missing its purchase details");
    return;
  }
  if (session.payment_status !== "paid") return;
  const pack = PRODUCTS[product];
  const added = await addPackCredits({
    sessionId: session.id,
    userId,
    product,
    credits: pack.credits,
    amountUsdCents: pack.cents,
  });
  logger.info({ userId, product, added }, "Question pack bought");
}
