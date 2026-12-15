import { useEffect } from "react";
import { useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetBillingStatusQueryKey, useGetBillingStatus } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout";
import { PlanOptions, quotaSummary } from "@/components/plan-options";

export default function Plans() {
  const search = useSearch();
  const purchased = new URLSearchParams(search).get("purchase") === "success";
  const queryClient = useQueryClient();
  const status = useGetBillingStatus();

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
            <h1 className="text-3xl font-serif font-bold">Question packs</h1>
            {purchased && <p className="text-primary">Jazakallah Khair — your purchase is being added.</p>}
            {status.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            ) : data ? (
              <p className="text-muted-foreground" data-testid="plans-quota">{quotaSummary(data)}</p>
            ) : null}
          </div>

          {!data?.unlimited && <PlanOptions />}

          <div className="text-sm text-muted-foreground space-y-2">
            {data && (
              <p>
                Every account gets {data.trialQuestions} free trial questions to use within {Math.round(data.trialDays / 30)} months
                of the first one, then {data.dailyFreeQuestions} free question each day
                {data.dailyFreeModel === "haiku" ? " on a lighter model" : ""}. Question packs are a one-time purchase and
                never expire; bought questions are used after the free trial ones.
              </p>
            )}
            <p>Prices are the same in every country, in US dollars. Payments are handled by Stripe.</p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
