import { Router, type IRouter, type Request } from "express";
import {
  ClaimGiftBody,
  ClaimGiftResponse,
  ConfirmAppStorePurchaseBody,
  ConfirmAppStorePurchaseResponse,
  ConfirmPlayPurchaseBody,
  ConfirmPlayPurchaseResponse,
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
import { confirmPlayPurchase, playBillingConfigured } from "../lib/google-play";
import { appStoreConfigured, confirmAppStorePurchase, handleAppStoreNotification } from "../lib/app-store";

const router: IRouter = Router();

function originOf(req: Request) {
  return req.headers.origin ?? `${req.protocol}://${req.get("host")}`;
}

router.get("/billing/status", attachUser, requireUser, async (req, res) => {
  res.json(GetBillingStatusResponse.parse({ ...(await questionStatus(req.user!)), voiceAvailable: speechConfigured(), playBillingAvailable: playBillingConfigured(), appStoreBillingAvailable: appStoreConfigured() }));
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

// A pack bought with Google Play in the Android app. Not behind requireLegalAccepted:
// the user has already paid Google, so the credits must be added whatever else is pending.
router.post("/billing/play/purchase", attachUser, requireUser, async (req, res) => {
  const parsed = ConfirmPlayPurchaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Unknown product." });
    return;
  }
  const result = await confirmPlayPurchase(req.user!.id, parsed.data.product, parsed.data.purchaseToken);
  if (!result.ok) {
    res.status(result.httpStatus).json({ error: result.error });
    return;
  }
  res.json(ConfirmPlayPurchaseResponse.parse({ status: result.status }));
});

// A pack bought with Apple In-App Purchase in the iOS app. Not behind requireLegalAccepted,
// for the same reason as Google Play: the user has already paid Apple.
router.post("/billing/apple/purchase", attachUser, requireUser, async (req, res) => {
  const parsed = ConfirmAppStorePurchaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "The App Store could not confirm this purchase." });
    return;
  }
  const result = await confirmAppStorePurchase(req.user!.id, parsed.data.signedTransaction);
  if (!result.ok) {
    res.status(result.httpStatus).json({ error: result.error });
    return;
  }
  res.json(ConfirmAppStorePurchaseResponse.parse({ status: result.status, transactionId: result.transactionId }));
});

// App Store Server Notifications (version 2), set as the Production and Sandbox Server URL
// in App Store Connect (App Information → App Store Server Notifications). Apple signs each
// one; a non-2xx answer makes Apple send it again later.
router.post("/billing/apple/notifications", async (req, res) => {
  const signedPayload = (req.body as { signedPayload?: unknown } | undefined)?.signedPayload;
  if (typeof signedPayload !== "string" || signedPayload.length === 0 || signedPayload.length > 100_000) {
    res.status(400).json({ error: "Missing signedPayload." });
    return;
  }
  const result = await handleAppStoreNotification(signedPayload);
  if (result === "invalid") res.status(400).json({ error: "Invalid notification." });
  else if (result === "retry") res.status(503).json({ error: "Try again later." });
  else res.status(200).json({ ok: true });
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
