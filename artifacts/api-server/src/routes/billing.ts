import { Router, type IRouter, type Request } from "express";
import { CreateBillingCheckoutBody, CreateBillingCheckoutResponse, GetBillingStatusResponse } from "@workspace/api-zod";
import { attachUser, requireUser, requireLegalAccepted } from "../lib/auth";
import { PRODUCTS } from "../lib/billing";
import { questionStatus } from "../lib/entitlements";
import { getStripe } from "../lib/stripe-client";
import { speechConfigured } from "../lib/google-speech";

const router: IRouter = Router();

function originOf(req: Request) {
  return req.headers.origin ?? `${req.protocol}://${req.get("host")}`;
}

router.get("/billing/status", attachUser, requireUser, async (req, res) => {
  res.json(GetBillingStatusResponse.parse({ ...(await questionStatus(req.user!)), voiceAvailable: speechConfigured() }));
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
  // Minutes are sold only where calls work, so nobody buys minutes they can't use.
  if (product.balance === "voice" && !speechConfigured()) {
    res.status(400).json({ error: "Voice calls are not available yet." });
    return;
  }
  const metadata = { kind: "pack", product: productId, userId: user.id };
  const origin = originOf(req);
  // Flat US-dollar prices everywhere (see lib/billing.ts).
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      { price_data: { currency: "usd", product_data: { name: product.name }, unit_amount: product.cents }, quantity: 1 },
    ],
    customer_email: user.email,
    client_reference_id: user.id,
    metadata,
    payment_intent_data: { metadata },
    success_url: `${origin}/plans?purchase=success`,
    cancel_url: `${origin}/plans`,
  });
  res.json(CreateBillingCheckoutResponse.parse({ url: session.url }));
});

export default router;
