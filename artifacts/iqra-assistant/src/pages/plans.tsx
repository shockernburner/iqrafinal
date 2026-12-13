import { useEffect } from "react";
import { useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetBillingStatusQueryKey,
  useCreateBillingPortal,
  useGetBillingStatus,
} from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { PlanOptions, quotaSummary } from "@/components/plan-options";
import { useToast } from "@/hooks/use-toast";

export default function Plans() {
  const search = useSearch();
  const purchased = new URLSearchParams(search).get("purchase") === "success";
  const queryClient = useQueryClient();
  const status = useGetBillingStatus();
  const { toast } = useToast();
  const portal = useCreateBillingPortal({
    mutation: {
      onSuccess: (data) => {
        if (data.url) window.location.href = data.url;
      },
      onError: () => toast({ title: "Could not open the subscription page.", variant: "destructive" }),
    },
  });

  // Stripe tells the server about a purchase a moment after checkout: check again shortly.
  useEffect(() => {
    if (!purchased) return;
    const timer = window.setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() }),
      3000,
    );
    return () => window.clearTimeout(timer);
  }, [purchased, queryClient]);

  const data = status.data;

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        <div className="max-w-2xl mx-auto space-y-8">
          <div className="space-y-2">
            <h1 className="text-3xl font-serif font-bold">Questions &amp; plans</h1>
            {purchased && <p className="text-primary">Jazakallah Khair — your purchase is being added.</p>}
            {status.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            ) : data ? (
              <p className="text-muted-foreground" data-testid="plans-quota">{quotaSummary(data)}</p>
            ) : null}
          </div>

          {data?.hasSubscription && (
            <Button variant="outline" onClick={() => portal.mutate()} disabled={portal.isPending}>
              {portal.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Manage subscription
            </Button>
          )}

          {!data?.unlimited && (
            <PlanOptions showPlus={!data?.plusUntil} />
          )}

          <div className="text-sm text-muted-foreground space-y-2">
            <p>
              Every account gets 5 free questions, then 1 free question each month on a lighter model. Question packs
              are a one-time purchase and never expire. Plus gives 200 questions every month while it lasts; if they run out,
              bought questions are used next.
            </p>
            <p>Prices are the same in every country, in US dollars. Payments are handled by Stripe.</p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
