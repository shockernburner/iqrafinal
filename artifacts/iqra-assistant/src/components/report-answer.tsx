import { useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { useReportAnswer, type AnswerReportInputReason } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";

const REASONS: { value: AnswerReportInputReason; label: string }[] = [
  { value: "offensive", label: "Offensive or disrespectful" },
  { value: "incorrect", label: "Wrong, or misquotes a source" },
  { value: "harmful", label: "Harmful or unsafe advice" },
  { value: "other", label: "Something else" },
];

/**
 * "Report" under an answer: Google Play requires AI chat apps to let people
 * report offensive answers inside the app. A saved answer is sent by its id;
 * a visitor's answer (not saved) by its text.
 */
export function ReportAnswerButton({
  messageId,
  question,
  answer,
  disabled,
}: {
  messageId?: string;
  question?: string;
  answer?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AnswerReportInputReason | null>(null);
  const [note, setNote] = useState("");
  const send = useReportAnswer({
    mutation: {
      onSuccess: () => {
        setOpen(false);
        setReason(null);
        setNote("");
        toast({ title: "Thank you", description: "Your report was sent. We read every one." });
      },
      onError: () => toast({ title: "Report not sent", description: "Please try again.", variant: "destructive" }),
    },
  });

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-label="Report this answer"
        data-testid="button-report-answer"
      >
        <Flag className="w-3.5 h-3.5" /> Report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" data-testid="dialog-report-answer">
          <DialogHeader>
            <DialogTitle>Report this answer</DialogTitle>
            <DialogDescription>Tell us what is wrong with it. The IQRA team reads every report.</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Reason" className="grid gap-2">
            {REASONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={reason === option.value}
                onClick={() => setReason(option.value)}
                className={`text-left px-3 py-2 text-sm rounded-md border ${reason === option.value ? "border-primary bg-primary/10" : "border-border bg-card"}`}
                data-testid={`report-reason-${option.value}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="report-note">Anything to add? (optional)</Label>
            <Textarea id="report-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} data-testid="report-note" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!reason || send.isPending}
              onClick={() =>
                reason &&
                send.mutate({
                  data: {
                    reason,
                    ...(note.trim() ? { note: note.trim() } : {}),
                    ...(messageId ? { messageId } : { answer: answer ?? "", ...(question ? { question } : {}) }),
                  },
                })
              }
              data-testid="report-submit"
            >
              {send.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Send report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
