import { useEffect } from "react";
import { useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetBillingStatusQueryKey, useGetBillingStatus } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout";
import { ATTACHMENT_PACKS, PlanOptions, VOICE_PACKS, quotaSummary } from "@/components/plan-options";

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

          <div className="space-y-3">
            <h2 className="text-xl font-serif font-bold">Attachment credits</h2>
            <p className="text-sm text-muted-foreground">
              Ask about a PDF or a photo. A file uses 1 credit up to 2 MB and 10 pages, 3 credits up to 10 MB and 30 pages,
              or 5 credits up to 20 MB and 50 pages. A follow-up question about the same file within 5 minutes uses no
              more credits. A question about a file uses a bought question from a question pack, or voice minutes in a call, not a free one. Files are read and then dropped: IQRA never stores them.
            </p>
            {data && <p className="text-sm" data-testid="plans-attachment-credits">You have {data.attachmentCredits} attachment credit{data.attachmentCredits === 1 ? "" : "s"}.</p>}
            <PlanOptions packs={ATTACHMENT_PACKS} />
          </div>

          {data?.voiceAvailable && (
            <div className="space-y-3">
              <h2 className="text-xl font-serif font-bold">Voice call minutes</h2>
              <p className="text-sm text-muted-foreground">
                Talk to IQRA and hear the answer. A call is billed in whole minutes, rounded up, for the time you speak and
                IQRA answers, with at least 30 seconds a question. Questions in a call use minutes, not question credits.
                Recordings are never stored.
              </p>
              <p className="text-sm" data-testid="plans-voice-minutes">
                You have {data.voiceMinutes} voice minute{data.voiceMinutes === 1 ? "" : "s"}.
              </p>
              <PlanOptions packs={VOICE_PACKS} />
            </div>
          )}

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
