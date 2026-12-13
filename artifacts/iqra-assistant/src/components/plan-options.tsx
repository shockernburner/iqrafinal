import { Loader2 } from "lucide-react";
import {
  useCreateBillingCheckout,
  type BillingCheckoutInputProduct,
  type BillingStatus,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

// Flat US-dollar prices in every country (the server sets the real amount).
const PACKS: { product: BillingCheckoutInputProduct; title: string; price: string; note: string }[] = [
  { product: "pack20", title: "20 questions", price: "$2.99", note: "One-time, never expires" },
  { product: "pack100", title: "100 questions", price: "$9.99", note: "One-time, never expires" },
];
const PLUS: { product: BillingCheckoutInputProduct; title: string; price: string; note: string }[] = [
  { product: "plus_monthly", title: "Plus monthly", price: "$17.99 / month", note: "200 questions a month, cancel anytime" },
  { product: "plus_yearly", title: "Plus yearly", price: "$179.99 / year", note: "200 questions a month, 2 months free" },
];

/** Question packs and Plus, each opening Stripe Checkout. */
export function PlanOptions({ showPlus = true }: { showPlus?: boolean }) {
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
  const options = showPlus ? [...PACKS, ...PLUS] : PACKS;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="plan-options">
      {options.map((option) => {
        const busy = checkout.isPending && checkout.variables?.data.product === option.product;
        return (
          <div key={option.product} className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{option.title}</span>
              <span className="font-serif text-lg">{option.price}</span>
            </div>
            <p className="text-xs text-muted-foreground">{option.note}</p>
            <Button
              size="sm"
              variant={option.product.startsWith("plus") ? "default" : "outline"}
              disabled={checkout.isPending}
              onClick={() => checkout.mutate({ data: { product: option.product } })}
              data-testid={`buy-${option.product}`}
            >
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {option.product.startsWith("plus") ? "Subscribe" : "Buy"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/** One line on what the user can still ask, e.g. "3 free Sonnet questions left". */
export function quotaSummary(status: BillingStatus): string {
  if (status.unlimited) return "Unlimited questions — thank you for supporting IQRA.";
  const parts: string[] = [];
  if (status.plusUntil && status.plusQuestionsLeft !== null)
    parts.push(`Plus: ${status.plusQuestionsLeft} question${status.plusQuestionsLeft === 1 ? "" : "s"} left this month`);
  if (status.freeSonnetLeft > 0)
    parts.push(`${status.freeSonnetLeft} free question${status.freeSonnetLeft === 1 ? "" : "s"} left`);
  if (status.packCredits > 0) parts.push(`${status.packCredits} bought question${status.packCredits === 1 ? "" : "s"} left`);
  if (parts.length > 0) return `${parts.join(" · ")}.`;
  if (status.monthlyFreeLeft > 0)
    return `${status.monthlyFreeLeft} free question${status.monthlyFreeLeft === 1 ? "" : "s"} this month${
      status.monthlyFreeModel === "haiku" ? " (lighter model)" : ""
    }.`;
  return "No questions left this month.";
}

/** True when the user can't ask another question right now. */
export function outOfQuestions(status: BillingStatus | undefined): boolean {
  return (
    !!status &&
    !status.unlimited &&
    (status.plusQuestionsLeft ?? 0) + status.freeSonnetLeft + status.packCredits + status.monthlyFreeLeft === 0
  );
}
