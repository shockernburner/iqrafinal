import type Stripe from "stripe";
import { addPackCredits } from "./entitlements";
import { logger } from "./logger";
import { sendPackReceiptEmail } from "./email";

/**
 * What can be bought: question packs, attachment-credit and voice-minute packs, one-time, at one flat US-dollar price
 * everywhere, so there is no cheaper country to buy from and resell. The prices
 * are agreed in docs/PRICING.md: each leaves 20% profit after tax even at a 40%
 * Ramadan discount, at a 30% store fee, 20% VAT and the free users each buyer
 * carries; __tests__/billing-prices.test.ts checks this.
 */
export const PRODUCTS = {
  pack20: { name: "IQRA: 20 questions", cents: 1499, credits: 20, balance: "questions" },
  pack100: { name: "IQRA: 100 questions", cents: 3499, credits: 100, balance: "questions" },
  pack200: { name: "IQRA: 200 questions", cents: 5999, credits: 200, balance: "questions" },
  pack1000: { name: "IQRA: 1,000 questions", cents: 25999, credits: 1000, balance: "questions" },
  // Add-on: attachment credits. A file uses 1, 3 or 5 (lib/attachments.ts).
  attach20: { name: "IQRA: 20 file credits", cents: 999, credits: 20, balance: "attachments" },
  attach100: { name: "IQRA: 100 file credits", cents: 2999, credits: 100, balance: "attachments" },
  // Add-on: voice call minutes (lib/voice-billing.ts).
  voice30: { name: "IQRA: 30 voice call minutes", cents: 999, credits: 30, balance: "voice" },
  voice120: { name: "IQRA: 120 voice call minutes", cents: 2999, credits: 120, balance: "voice" },
  voice300: { name: "IQRA: 300 voice call minutes", cents: 6999, credits: 300, balance: "voice" },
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
    balance: pack.balance,
  });
  logger.info({ userId, product, added }, "Question pack bought");
  // Only the delivery that added the credits sends the receipt, so a repeated webhook never sends two.
  const buyerEmail = session.customer_details?.email ?? session.customer_email;
  if (added && buyerEmail) {
    await sendPackReceiptEmail(buyerEmail, {
      packName: pack.name,
      amountCents: session.amount_total ?? pack.cents,
      paidAt: session.created ? new Date(session.created * 1000) : new Date(),
    });
  }
}
