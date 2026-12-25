import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetBillingStatusQueryKey, useGetBillingStatus } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout";
import {
  ATTACHMENT_PACKS,
  BuyForChooser,
  FOR_YOU,
  PlanOptions,
  QUESTION_PACKS,
  VOICE_PACKS,
  quotaSummary,
  type BuyFor,
} from "@/components/plan-options";
import { isAndroidApp } from "@/lib/android-app";
import { isIosApp } from "@/lib/ios-app";
import { isStoreApp } from "@/lib/in-app";
import { restorePlayPurchases } from "@/lib/play-billing";
import { restoreAppStorePurchases } from "@/lib/app-store-billing";

export default function Plans() {
  const search = useSearch();
  const purchase = new URLSearchParams(search).get("purchase");
  const purchased = purchase === "success";
  const gifted = purchase === "gift";
  const [buyFor, setBuyFor] = useState<BuyFor>(FOR_YOU);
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

  const inApp = isStoreApp();
  const storeName = isIosApp() ? "the App Store" : "Google Play";

  // In the Android or iOS app: add any store purchase the server hasn't seen yet
  // (for example when the app closed right after paying).
  useEffect(() => {
    const restore = isAndroidApp() ? restorePlayPurchases : isIosApp() ? restoreAppStorePurchases : null;
    if (!restore) return;
    void restore().then((added) => {
      if (added > 0) void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
    });
  }, [queryClient]);

  const data = status.data;

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        <div className="max-w-6xl mx-auto space-y-10">
          <div className="space-y-2">
            <h1 className="text-3xl font-serif font-bold">Prices</h1>
            {purchased && <p className="text-primary">Jazakallah Khair — your purchase is being added.</p>}
            {gifted && (
              <p className="text-primary" data-testid="plans-gift-sent">
                Jazakallah Khair — your gift is on its way. We're emailing them now, and your receipt is on its way to you.
              </p>
            )}
            {status.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            ) : data ? (
              <p className="text-muted-foreground" data-testid="plans-quota">
                {quotaSummary(data)}
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {inApp
                ? `Everything is paid once and never expires. ${storeName === "Google Play" ? "Google Play" : "The App Store"} shows each price in your currency.`
                : "Everything is paid once and never expires. Prices are the same in every country, in US dollars."}
            </p>
          </div>

          {!inApp && (
            <div className="rounded-lg border border-border bg-card p-4">
              <BuyForChooser value={buyFor} onChange={setBuyFor} />
            </div>
          )}

          <section className="space-y-3" data-testid="plans-questions">
            <h2 className="text-xl font-serif font-bold">Questions</h2>
            <p className="text-sm"><b>1 question = 1 answer from IQRA.</b></p>
            {data && (
              <p className="text-sm text-muted-foreground">
                {data.unlimited
                  ? "You already have unlimited questions, so you don't need these."
                  : `Every account gets ${data.trialQuestions} free questions to use within ${Math.round(data.trialDays / 30)} months, then ${data.dailyFreeQuestions} free question each day${data.dailyFreeModel === "haiku" ? " on a lighter model" : ""}. Bought questions are used after the free ones.`}
              </p>
            )}
            <PlanOptions packs={QUESTION_PACKS} buyFor={buyFor} />
          </section>

          <section className="space-y-3" data-testid="plans-files">
            <h2 className="text-xl font-serif font-bold">Asking about a file (PDF or photo)</h2>
            <p className="text-sm"><b>1 photo or short PDF = 1 file credit.</b> Bigger files use more:</p>
            <div className="overflow-x-auto">
              <table className="text-sm border border-border rounded-lg">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Your file</th>
                    <th className="text-left px-3 py-2 font-medium">File credits used</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border"><td className="px-3 py-2">A photo, or a PDF up to 10 pages (up to 2 MB)</td><td className="px-3 py-2">1</td></tr>
                  <tr className="border-t border-border"><td className="px-3 py-2">A PDF up to 30 pages (up to 10 MB)</td><td className="px-3 py-2">3</td></tr>
                  <tr className="border-t border-border"><td className="px-3 py-2">A PDF up to 50 pages (up to 20 MB)</td><td className="px-3 py-2">5</td></tr>
                </tbody>
              </table>
            </div>
            <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
              <li>Each question about a file also uses 1 bought question (or voice minutes in a call). Free questions can't be used with files.</li>
              <li>More questions about the same file within 5 minutes use no more file credits.</li>
              <li>IQRA reads your file and then deletes it. It is never saved.</li>
            </ul>
            {data && (
              <p className="text-sm" data-testid="plans-attachment-credits">
                You have {data.attachmentCredits} file credit{data.attachmentCredits === 1 ? "" : "s"}.
              </p>
            )}
            <PlanOptions packs={ATTACHMENT_PACKS} buyFor={buyFor} />
          </section>

          <section className="space-y-3" data-testid="plans-voice">
            <h2 className="text-xl font-serif font-bold">
              Voice calls{data && !data.voiceAvailable ? " (coming soon)" : ""}
            </h2>
            <p className="text-sm"><b>1 minute = 1 minute of talking with IQRA.</b> You speak, and IQRA answers out loud.</p>
            <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
              <li>A call counts the time you speak and the time IQRA answers, rounded up to whole minutes. Each question counts at least 30 seconds.</li>
              <li>Questions in a call use minutes, not questions.</li>
              <li>Your voice is never recorded or saved.</li>
            </ul>
            {data?.voiceAvailable && (
              <p className="text-sm" data-testid="plans-voice-minutes">
                You have {data.voiceMinutes} voice minute{data.voiceMinutes === 1 ? "" : "s"}.
              </p>
            )}
            <PlanOptions packs={VOICE_PACKS} disabled={!data?.voiceAvailable} buyFor={buyFor} />
          </section>

          <p className="text-sm text-muted-foreground">Payments are handled by {inApp ? storeName : "Stripe"}.</p>
        </div>
      </div>
    </AppLayout>
  );
}
