import { Link } from "wouter";
import type { BillingStatus } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ATTACHMENT_PACKS, PlanOptions, QUESTION_PACKS, VOICE_PACKS } from "@/components/plan-options";

/** What a paid feature still needs before the user can use it. */
export type PaidFeatureLock = "file-credits" | "bought-question" | "voice-minutes";

/**
 * Why the user can't attach a file yet, or null if they can. Mirrors the server
 * (api-server lib/entitlements.ts): a file needs file credits and a bought question;
 * free trial and daily questions are text only. Admins pay nothing, donors still need
 * file credits. While the status loads we don't lock: the server still refuses.
 */
export function fileLock(status: BillingStatus | undefined, isAdmin: boolean): PaidFeatureLock | null {
  if (!status || isAdmin) return null;
  if (status.attachmentCredits <= 0) return "file-credits";
  if (!status.unlimited && status.packCredits <= 0) return "bought-question";
  return null;
}

/** Why the user can't start a voice call yet, or null if they can (api-server lib/voice-billing.ts). */
export function voiceLock(status: BillingStatus | undefined, isAdmin: boolean): PaidFeatureLock | null {
  if (!status || isAdmin) return null;
  return status.voiceMinutes <= 0 ? "voice-minutes" : null;
}

const COPY: Record<PaidFeatureLock, { title: string; body: string; packs: typeof QUESTION_PACKS }> = {
  "file-credits": {
    title: "Files are part of the paid packs",
    body: "Free questions are text only. A question about a PDF or photo uses file credits and a question from a pack.",
    packs: ATTACHMENT_PACKS,
  },
  "bought-question": {
    title: "A file needs a bought question",
    body: "You have file credits. Free questions are text only, so a question about a file uses a question from a pack.",
    packs: QUESTION_PACKS,
  },
  "voice-minutes": {
    title: "Voice calls are part of the paid packs",
    body: "Free questions are text only. Buy voice minutes to talk with IQRA.",
    packs: VOICE_PACKS,
  },
};

/** Explains a locked file or voice button and offers the packs that unlock it. */
export function PaidFeatureDialog({ lock, onClose }: { lock: PaidFeatureLock | null; onClose: () => void }) {
  const copy = lock ? COPY[lock] : null;
  return (
    <Dialog open={!!copy} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto" data-testid="dialog-paid-feature">
        {copy && (
          <>
            <DialogHeader>
              <DialogTitle className="font-serif text-xl">{copy.title}</DialogTitle>
              <DialogDescription>{copy.body}</DialogDescription>
            </DialogHeader>
            <PlanOptions packs={copy.packs} />
            <Link href="/plans" className="text-sm text-primary hover:underline" onClick={onClose}>
              See all packs
            </Link>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
