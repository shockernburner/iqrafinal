import { Router, type IRouter, type Request } from "express";
import {
  CreateBillingCheckoutBody,
  CreateBillingCheckoutResponse,
  CreateBillingPortalResponse,
  GetBillingStatusResponse,
} from "@workspace/api-zod";
import { attachUser, requireUser, requireLegalAccepted } from "../lib/auth";
import { PRODUCTS } from "../lib/billing";
import { billingIdsFor, questionStatus } from "../lib/entitlements";
import { getStripe } from "../lib/stripe-client";

const router: IRouter = Router();

function originOf(req: Request) {
  return req.headers.origin ?? `${req.protocol}://${req.get("host")}`;
}

router.get("/billing/status", attachUser, requireUser, async (req, res) => {
  const status = await questionStatus(req.user!);
  const { subscriptionId } = await billingIdsFor(req.user!.id);
  res.json(GetBillingStatusResponse.parse({ ...status, hasSubscription: !!subscriptionId }));
});

router.post("/billing/checkout", attachUser, requireUser, requireLegalAccepted, async (req, res) => {
  const { product: productId } = CreateBillingCheckoutBody.parse(req.body);
  const stripe = getStripe();
  if (!stripe) {
    res.json(CreateBillingCheckoutResponse.parse({ url: null }));
    return;
  }
  const user = req.user!;
  const product = PRODUCTS[productId];
  if (product.kind === "plus" && (await questionStatus(user)).plusUntil) {
    res.status(409).json({ error: "Plus is already active. Manage it from your account menu." });
    return;
  }

  const { customerId } = await billingIdsFor(user.id);
  const metadata = { kind: product.kind, product: productId, userId: user.id };
  const origin = originOf(req);
  // Flat US-dollar prices everywhere (see lib/billing.ts).
  const priceData = {
    currency: "usd",
    product_data: { name: product.name },
    unit_amount: product.cents,
    ...(product.kind === "plus" ? { recurring: { interval: product.interval } } : {}),
  };
  const session = await stripe.checkout.sessions.create({
    mode: product.kind === "plus" ? "subscription" : "payment",
    line_items: [{ price_data: priceData, quantity: 1 }],
    ...(customerId ? { customer: customerId } : { customer_email: user.email }),
    client_reference_id: user.id,
    metadata,
    ...(product.kind === "plus" ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
    success_url: `${origin}/plans?purchase=success`,
    cancel_url: `${origin}/plans`,
  });
  res.json(CreateBillingCheckoutResponse.parse({ url: session.url }));
});

router.post("/billing/portal", attachUser, requireUser, async (req, res) => {
  const stripe = getStripe();
  const { customerId } = await billingIdsFor(req.user!.id);
  if (!stripe || !customerId) {
    res.status(404).json({ error: "There is no subscription to manage." });
    return;
  }
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${originOf(req)}/plans`,
  });
  res.json(CreateBillingPortalResponse.parse({ url: session.url }));
});

export default router;
