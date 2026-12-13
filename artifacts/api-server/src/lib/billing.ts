import type Stripe from "stripe";
import { addPackCredits, billingIdsFor, setPlus, userIdForSubscription } from "./entitlements";
import { logger } from "./logger";

/**
 * What can be bought. One flat US-dollar price everywhere, so there is no
 * cheaper country to buy from and resell. Each price covers the most Sonnet
 * answers it can buy (Plus: PLUS_QUESTIONS_PER_MONTH a month) after Stripe's fee,
 * so no purchase loses money; __tests__/billing-prices.test.ts checks this.
 */
export const PRODUCTS = {
  pack20: { kind: "pack", name: "IQRA: 20 questions", cents: 299, credits: 20 },
  pack100: { kind: "pack", name: "IQRA: 100 questions", cents: 999, credits: 100 },
  plus_monthly: { kind: "plus", name: "IQRA Plus (monthly)", cents: 1799, interval: "month" },
  plus_yearly: { kind: "plus", name: "IQRA Plus (yearly)", cents: 17999, interval: "year" },
} as const;

export type ProductId = keyof typeof PRODUCTS;

export function isProductId(value: unknown): value is ProductId {
  return typeof value === "string" && Object.hasOwn(PRODUCTS, value);
}

/** Metadata "kind" of a Checkout session: pack and Plus purchases are not donations. */
export function checkoutKind(session: Pick<Stripe.Checkout.Session, "metadata">): "pack" | "plus" | null {
  const kind = session.metadata?.["kind"];
  return kind === "pack" || kind === "plus" ? kind : null;
}

/** Plus lasts to the end of the paid period while the subscription is active, and ends now otherwise. */
export function plusUntil(subscription: Stripe.Subscription, now = new Date()): Date {
  if (subscription.status !== "active" && subscription.status !== "trialing") return now;
  const ends = subscription.items.data.map((item) => item.current_period_end);
  return ends.length ? new Date(Math.max(...ends) * 1000) : now;
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  return typeof value === "string" ? value : (value?.id ?? null);
}

/** A completed Checkout session for a pack or Plus. Safe to repeat for the same session. */
export async function fulfilCheckout(stripe: Stripe, session: Stripe.Checkout.Session): Promise<void> {
  const kind = checkoutKind(session);
  const userId = session.metadata?.["userId"];
  const product = session.metadata?.["product"];
  if (!kind || !userId || !isProductId(product)) {
    logger.warn({ sessionId: session.id, kind, product }, "Checkout session is missing its purchase details");
    return;
  }

  if (kind === "pack") {
    if (session.payment_status !== "paid") return;
    const pack = PRODUCTS[product];
    if (pack.kind !== "pack") return;
    const added = await addPackCredits({
      sessionId: session.id,
      userId,
      product,
      credits: pack.credits,
      amountUsdCents: pack.cents,
    });
    logger.info({ userId, product, added }, "Question pack bought");
    return;
  }

  const subscriptionId = idOf(session.subscription);
  if (!subscriptionId) return;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  await setPlus({
    userId,
    customerId: idOf(session.customer),
    subscriptionId,
    plusUntil: plusUntil(subscription),
  });
  logger.info({ userId, product }, "Plus subscription started");
}

/** A Plus subscription renewed, changed, or ended. */
export async function syncSubscription(subscription: Stripe.Subscription): Promise<void> {
  const userId = subscription.metadata?.["userId"] || (await userIdForSubscription(subscription.id));
  if (!userId) {
    logger.warn({ subscriptionId: subscription.id }, "Subscription event for an unknown user");
    return;
  }
  const until = plusUntil(subscription);
  // An old subscription ending must not end a newer one.
  const { subscriptionId: current } = await billingIdsFor(userId);
  if (current && current !== subscription.id && until.getTime() <= Date.now()) return;
  await setPlus({
    userId,
    customerId: idOf(subscription.customer),
    subscriptionId: subscription.id,
    plusUntil: until,
  });
}
