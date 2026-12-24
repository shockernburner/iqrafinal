import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetBillingStatusQueryKey,
  useCreateBillingCheckout,
  useGetBillingStatus,
  type BillingCheckoutInputProduct,
  type BillingStatus,
} from "@workspace/api-client-react";
import { isAndroidApp } from "@/lib/android-app";
import { isIosApp } from "@/lib/ios-app";
import { buyOnPlay, playPrices, playService } from "@/lib/play-billing";
import { appStorePrices, buyOnAppStore } from "@/lib/app-store-billing";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

// Flat US-dollar prices in every country (the server sets the real amount; see docs/PRICING.md).
// Each pack says in plain words what it buys, for people who don't know what a "credit" is.
type Pack = { product: BillingCheckoutInputProduct; title: string; price: string; note: string };

export const QUESTION_PACKS: Pack[] = [
  { product: "pack20", title: "20 questions", price: "$14.99", note: "20 answers from IQRA" },
  { product: "pack100", title: "100 questions", price: "$34.99", note: "100 answers from IQRA" },
  { product: "pack200", title: "200 questions", price: "$59.99", note: "200 answers from IQRA" },
  { product: "pack1000", title: "1,000 questions", price: "$259.99", note: "1,000 answers from IQRA" },
];

// Add-on: a file uses 1, 3 or 5 credits, for up to 2 MB, 10 MB or 20 MB.
export const ATTACHMENT_PACKS: Pack[] = [
  { product: "attach20", title: "20 file credits", price: "$9.99", note: "About 20 photos or short PDFs" },
  { product: "attach100", title: "100 file credits", price: "$29.99", note: "About 100 photos or short PDFs" },
];

// Add-on: voice call minutes, billed per call in whole minutes.
export const VOICE_PACKS: Pack[] = [
  { product: "voice30", title: "30 minutes", price: "$9.99", note: "30 minutes of talking with IQRA" },
  { product: "voice120", title: "120 minutes", price: "$29.99", note: "2 hours of talking with IQRA" },
  { product: "voice300", title: "300 minutes", price: "$69.99", note: "5 hours of talking with IQRA" },
];

const COLUMNS: Record<number, string> = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" };

/** Who a purchase is for: the buyer (the default), or someone else by email. */
export type BuyFor = { gift: boolean; email: string; confirm: string; name: string };
export const FOR_YOU: BuyFor = { gift: false, email: "", confirm: "", name: "" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Why a gift can't be bought yet, or null when it can (or the pack is for the buyer). */
export function giftProblem(buyFor: BuyFor): string | null {
  if (!buyFor.gift) return null;
  const email = buyFor.email.trim();
  if (!EMAIL.test(email)) return "Enter the email address of the person you're buying for.";
  if (email.toLowerCase() !== buyFor.confirm.trim().toLowerCase()) return "The two email addresses don't match.";
  return null;
}

/** Asks whether the pack is for the buyer or a gift, and for the recipient's details. */
export function BuyForChooser({ value, onChange }: { value: BuyFor; onChange: (value: BuyFor) => void }) {
  const set = (patch: Partial<BuyFor>) => onChange({ ...value, ...patch });
  const option = (gift: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={value.gift === gift}
      onClick={() => set({ gift })}
      className={`px-4 py-2 text-sm rounded-md border ${value.gift === gift ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
      data-testid={gift ? "buy-for-gift" : "buy-for-you"}
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-3" data-testid="buy-for">
      <p className="text-sm font-medium">Who is this for?</p>
      <div role="radiogroup" aria-label="Who is this for?" className="flex gap-2">
        {option(false, "For you")}
        {option(true, "A gift for someone")}
      </div>
      {value.gift && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl">
          <div className="space-y-1">
            <Label htmlFor="gift-email">Their email</Label>
            <Input id="gift-email" type="email" autoComplete="off" value={value.email} onChange={(e) => set({ email: e.target.value })} data-testid="gift-email" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="gift-confirm">Their email again</Label>
            <Input id="gift-confirm" type="email" autoComplete="off" value={value.confirm} onChange={(e) => set({ confirm: e.target.value })} onPaste={(e) => e.preventDefault()} data-testid="gift-confirm" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="gift-name">Their first name (optional)</Label>
            <Input id="gift-name" maxLength={60} value={value.name} onChange={(e) => set({ name: e.target.value })} data-testid="gift-name" />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            We'll email them that the gift is from you, with a link to sign up or sign in. You'll get the receipt.
          </p>
        </div>
      )}
    </div>
  );
}

const ALL_PRODUCTS = [...QUESTION_PACKS, ...ATTACHMENT_PACKS, ...VOICE_PACKS].map((pack) => pack.product);
let playPricesOnce: Promise<Record<string, string>> | null = null;
let appStorePricesOnce: Promise<Record<string, string>> | null = null;

type StoreState = { ready: boolean; loading: boolean; prices: Record<string, string> };

/**
 * In the Android app: whether Google Play purchases work here, and each pack's
 * price as Google Play shows it (in the user's currency). Prices load once per visit.
 */
export function usePlayStore(): StoreState {
  const status = useGetBillingStatus();
  const [state, setState] = useState<{ available: boolean | null; prices: Record<string, string> }>({ available: null, prices: {} });
  useEffect(() => {
    let live = true;
    void playService().then(async (play) => {
      playPricesOnce ??= play ? playPrices(ALL_PRODUCTS) : Promise.resolve({});
      const prices = await playPricesOnce;
      if (live) setState({ available: !!play, prices });
    });
    return () => {
      live = false;
    };
  }, []);
  const loading = state.available === null || status.isPending;
  return { ready: !loading && !!state.available && !!status.data?.playBillingAvailable, loading, prices: state.prices };
}

/**
 * In the iOS app: whether App Store purchases work here, and each pack's price as
 * the App Store shows it (in the user's currency). Prices load once per visit; if
 * the App Store couldn't be reached, they are asked for again next time.
 */
export function useAppStore(): StoreState {
  const status = useGetBillingStatus();
  const [prices, setPrices] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    appStorePricesOnce ??= appStorePrices(ALL_PRODUCTS);
    void appStorePricesOnce.then((found) => {
      if (Object.keys(found).length === 0) appStorePricesOnce = null;
      if (live) setPrices(found);
    });
    return () => {
      live = false;
    };
  }, []);
  const loading = prices === null || status.isPending;
  return { ready: !loading && !!status.data?.appStoreBillingAvailable, loading, prices: prices ?? {} };
}

type InAppStore = {
  /** As it reads inside a sentence: "Google Play", "the App Store". */
  name: string;
  useStore: () => StoreState;
  buy: (product: string, accountId: string) => Promise<"added" | "pending" | "cancelled">;
};

const GOOGLE_PLAY: InAppStore = { name: "Google Play", useStore: usePlayStore, buy: (product) => buyOnPlay(product) };
const APP_STORE: InAppStore = { name: "the App Store", useStore: useAppStore, buy: buyOnAppStore };

/** The packs inside the Android or iOS app, bought through that app's store. */
function StorePlanOptions({ store: shop, packs, disabled }: { store: InAppStore; packs: Pack[]; disabled: boolean }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const store = shop.useStore();
  const [busy, setBusy] = useState<string | null>(null);

  async function buy(product: string) {
    if (!user) return;
    setBusy(product);
    try {
      const result = await shop.buy(product, user.id);
      if (result === "added") toast({ title: "Jazakallah Khair", description: "Your purchase has been added." });
      if (result === "pending") toast({ title: "Payment pending", description: `We'll add your purchase as soon as ${shop.name} confirms the payment.` });
    } catch (error) {
      const message = (error as { data?: { error?: string } | null }).data?.error;
      const storeName = shop.name.charAt(0).toUpperCase() + shop.name.slice(1);
      toast({ title: "Purchase not completed", description: message ?? `${storeName} could not complete the purchase.`, variant: "destructive" });
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
    }
  }

  return (
    <div className={`grid grid-cols-1 ${COLUMNS[packs.length] ?? "sm:grid-cols-2"} gap-3`} data-testid="plan-options">
      {packs.map((option) => {
        const price = store.prices[option.product];
        const unavailable = disabled || !store.ready || !price;
        return (
          <div key={option.product} className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{option.title}</span>
              {price && <span className="font-serif text-lg">{price}</span>}
            </div>
            <p className="text-sm">{option.note}</p>
            <p className="text-xs text-muted-foreground">Pay once. Never expires.</p>
            <Button
              size="sm"
              variant="outline"
              disabled={unavailable || busy !== null}
              onClick={() => void buy(option.product)}
              data-testid={`buy-${option.product}`}
            >
              {(busy === option.product || store.loading) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {disabled ? "Coming soon" : store.loading ? "Loading" : unavailable ? "Not available yet" : "Buy"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Question packs (or the given packs), each opening Stripe Checkout (Google Play in the Android app, the App Store in the iOS app). Disabled packs show "Coming soon".
 * Pass `buyFor` when the page asks "for you or a gift" once for several lists; otherwise the list asks itself.
 */
export function PlanOptions({
  packs = QUESTION_PACKS,
  disabled = false,
  buyFor: sharedBuyFor,
}: { packs?: Pack[]; disabled?: boolean; buyFor?: BuyFor } = {}) {
  if (isAndroidApp()) return <StorePlanOptions store={GOOGLE_PLAY} packs={packs} disabled={disabled} />;
  if (isIosApp()) return <StorePlanOptions store={APP_STORE} packs={packs} disabled={disabled} />;
  return <StripePlanOptions packs={packs} disabled={disabled} buyFor={sharedBuyFor} />;
}

function StripePlanOptions({
  packs,
  disabled,
  buyFor: sharedBuyFor,
}: { packs: Pack[]; disabled: boolean; buyFor?: BuyFor }) {
  const { toast } = useToast();
  const [ownBuyFor, setOwnBuyFor] = useState<BuyFor>(FOR_YOU);
  const buyFor = sharedBuyFor ?? ownBuyFor;
  function buy(product: BillingCheckoutInputProduct) {
    const problem = giftProblem(buyFor);
    if (problem) {
      toast({ title: "Who is the gift for?", description: problem, variant: "destructive" });
      return;
    }
    const name = buyFor.name.trim();
    checkout.mutate({
      data: buyFor.gift ? { product, gift: { email: buyFor.email.trim(), ...(name ? { name } : {}) } } : { product },
    });
  }
  const checkout = useCreateBillingCheckout({
    mutation: {
      onSuccess: (data) => {
        if (data.url) window.location.href = data.url;
        else toast({ title: "Payments are not available right now.", variant: "destructive" });
      },
      onError: (error) => {
        const message = (error as { data?: { error?: string } | null }).data?.error;
        toast({ title: "Checkout error", description: message ?? "Could not open checkout.", variant: "destructive" });
      },
    },
  });

  return (
    <div className="space-y-4">
    {!sharedBuyFor && !disabled && <BuyForChooser value={ownBuyFor} onChange={setOwnBuyFor} />}
    <div className={`grid grid-cols-1 ${COLUMNS[packs.length] ?? "sm:grid-cols-2"} gap-3`} data-testid="plan-options">
      {packs.map((option) => {
        const busy = checkout.isPending && checkout.variables?.data.product === option.product;
        return (
          <div key={option.product} className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{option.title}</span>
              <span className="font-serif text-lg">{option.price}</span>
            </div>
            <p className="text-sm">{option.note}</p>
            <p className="text-xs text-muted-foreground">Pay once. Never expires.</p>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || checkout.isPending}
              onClick={() => buy(option.product)}
              data-testid={`buy-${option.product}`}
            >
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {disabled ? "Coming soon" : buyFor.gift ? "Buy as a gift" : "Buy"}
            </Button>
          </div>
        );
      })}
    </div>
    </div>
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One line on what the user can still ask, e.g. "3 free trial questions left, until 14 March". */
export function quotaSummary(status: BillingStatus): string {
  const parts: string[] = [];
  if (status.unlimited) parts.push("Unlimited questions — thank you for supporting IQRA");
  else if (status.trialLeft > 0) {
    const until = status.trialEndsAt
      ? `, until ${new Date(status.trialEndsAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}`
      : "";
    parts.push(`${plural(status.trialLeft, "free trial question")} left${until}`);
  }
  if (!status.unlimited && status.packCredits > 0) parts.push(`${plural(status.packCredits, "bought question")} left`);
  if (status.attachmentCredits > 0) parts.push(`${plural(status.attachmentCredits, "file credit")}`);
  if (status.voiceMinutes > 0) parts.push(`${plural(status.voiceMinutes, "voice minute")}`);
  if (parts.length > 0) return `${parts.join(" · ")}.`;
  if (status.dailyFreeLeft > 0)
    return `${plural(status.dailyFreeLeft, "free question")} today${status.dailyFreeModel === "haiku" ? " (lighter model)" : ""}.`;
  return "No free question left today.";
}

/** True when the user can't ask another question right now. */
export function outOfQuestions(status: BillingStatus | undefined): boolean {
  return !!status && !status.unlimited && status.trialLeft + status.packCredits + status.dailyFreeLeft === 0;
}
