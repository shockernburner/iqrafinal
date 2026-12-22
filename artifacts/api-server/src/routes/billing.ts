import { Router, type IRouter, type Request } from "express";
import {
  ClaimGiftBody,
  ClaimGiftResponse,
  CreateBillingCheckoutBody,
  CreateBillingCheckoutResponse,
  GetBillingStatusResponse,
} from "@workspace/api-zod";
import { attachUser, requireUser, requireLegalAccepted } from "../lib/auth";
import { PRODUCTS, displayName, isProductId, packTitle } from "../lib/billing";
import { claimGift, normalizeEmail } from "../lib/gifts";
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
  const parsed = CreateBillingCheckoutBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please check the recipient's email address." });
    return;
  }
  const { product: productId, gift } = parsed.data;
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
  // A gift to the buyer's own email is simply a pack for themselves.
  const giftEmail = gift ? normalizeEmail(gift.email) : null;
  const isGift = giftEmail !== null && giftEmail !== normalizeEmail(user.email ?? "");
  const metadata: Record<string, string> = { kind: "pack", product: productId, userId: user.id };
  if (isGift) {
    metadata["giftEmail"] = giftEmail;
    const giftName = displayName(gift?.name);
    if (giftName) metadata["giftName"] = giftName;
  }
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
    success_url: `${origin}/plans?purchase=${isGift ? "gift" : "success"}`,
    cancel_url: `${origin}/plans`,
  });
  res.json(CreateBillingCheckoutResponse.parse({ url: session.url }));
});

router.post("/gifts/claim", attachUser, requireUser, async (req, res) => {
  const parsed = ClaimGiftBody.safeParse(req.body);
  const claimed = parsed.success ? await claimGift(req.user!.id, parsed.data.token) : null;
  if (!claimed) {
    res.status(404).json({ error: "This gift link has already been used or is not valid." });
    return;
  }
  res.json(ClaimGiftResponse.parse({ packName: isProductId(claimed.product) ? packTitle(claimed.product) : claimed.product, fromName: claimed.fromName }));
});

export default router;
