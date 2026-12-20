import { Loader2 } from "lucide-react";
import {
  useCreateBillingCheckout,
  type BillingCheckoutInputProduct,
  type BillingStatus,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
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

/** Question packs (or the given packs), each opening Stripe Checkout. Disabled packs show "Coming soon". */
export function PlanOptions({ packs = QUESTION_PACKS, disabled = false }: { packs?: Pack[]; disabled?: boolean } = {}) {
  const { toast } = useToast();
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
              onClick={() => checkout.mutate({ data: { product: option.product } })}
              data-testid={`buy-${option.product}`}
            >
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {disabled ? "Coming soon" : "Buy"}
            </Button>
          </div>
        );
      })}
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
