import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import ReactMarkdown from "react-markdown";
import { Loader2, Send, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetGuestQuestionsQueryKey, sendGuestChat, useGetGuestQuestions } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RTL_AWARE, forArabicFont } from "@/lib/answer-markdown";
import { ReportAnswerButton } from "@/components/report-answer";

// The device's visitor id, kept here as well as in a cookie: questions under
// either count, so clearing one gives no questions back.
const GUEST_ID_KEY = "iqra-guest-id";

function storedGuestId(): string | null {
  try {
    return localStorage.getItem(GUEST_ID_KEY);
  } catch {
    return null;
  }
}

function keepGuestId(id: string | null | undefined) {
  if (!id) return;
  try {
    localStorage.setItem(GUEST_ID_KEY, id);
  } catch {
    // Private mode: the cookie still holds it.
  }
}

function guestHeaders(): RequestInit {
  const id = storedGuestId();
  return id ? { headers: { "X-Iqra-Guest": id } } : {};
}

function errorText(error: unknown): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  return typeof data?.error === "string" ? data.error : "IQRA could not answer just now. Please try again.";
}

/**
 * A question box for visitors who haven't signed up: a few questions on our
 * quick model (Haiku), then an invitation to create an account.
 */
export function GuestAsk({
  placeholder,
  input,
  onInputChange,
}: {
  placeholder: string;
  input: string;
  onInputChange: (value: string) => void;
}) {
  const queryClient = useQueryClient();
  const { data: quota } = useGetGuestQuestions({
    // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
    query: { retry: false },
    request: guestHeaders(),
  });
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (quota && left === null) setLeft(quota.left);
    keepGuestId(quota?.guestId);
  }, [quota, left]);

  const limit = quota?.limit ?? 5;
  const outOfQuestions = left === 0;

  async function ask(question: string) {
    const prompt = question.trim();
    if (!prompt || busy || outOfQuestions) return;
    setBusy(true);
    setError(null);
    setAsked(prompt);
    setAnswer(null);
    try {
      const response = await sendGuestChat({ prompt }, guestHeaders());
      keepGuestId(response.guestId);
      setAnswer(response.directAnswer);
      setLeft(response.guestQuestionsLeft);
      onInputChange("");
    } catch (err) {
      setError(errorText(err));
      const code = (err as { data?: { code?: unknown } } | null)?.data?.code;
      if (code === "guest_limit_reached") setLeft(0);
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: getGetGuestQuestionsQueryKey() });
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  return (
    <div id="ask" className="mt-4 scroll-mt-6" data-testid="guest-ask">
      {outOfQuestions ? (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm text-foreground" data-testid="guest-ask-limit">
          <p className="font-semibold">You've used your {limit} free questions.</p>
          <p className="mt-1 text-muted-foreground">
            Create a free account to keep asking, with 5 free questions on our premium model.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/register">
              <Button size="sm" data-testid="link-guest-limit-register">Create account</Button>
            </Link>
            <Link href="/login">
              <Button size="sm" variant="outline" data-testid="link-guest-limit-login">Sign in</Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="relative">
          <Textarea
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(input);
              }
            }}
            placeholder={placeholder}
            maxLength={2000}
            rows={3}
            aria-label="Your question for IQRA"
            className="resize-none rounded-2xl bg-background pr-14 text-[15px]"
            data-testid="input-guest-question"
          />
          <Button
            type="submit"
            size="icon"
            className="absolute bottom-3 right-3 rounded-full"
            disabled={busy || !input.trim()}
            aria-label="Ask"
            data-testid="button-guest-ask"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
      )}

      {(asked || error) && (
        <div className="mt-4 rounded-2xl border border-border/60 bg-background p-4" aria-live="polite" data-testid="guest-answer">
          {asked && <p className="text-sm font-semibold text-foreground" dir="auto">{asked}</p>}
          {busy && (
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> IQRA is reflecting…
            </p>
          )}
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
          {answer && (
            <div className="markdown-content prose prose-sm mt-2 max-w-none text-foreground">
              <ReactMarkdown components={RTL_AWARE}>{forArabicFont(answer)}</ReactMarkdown>
            </div>
          )}
          {answer && !busy && (
            <div className="mt-2 flex justify-end">
              <ReportAnswerButton question={asked ?? undefined} answer={answer} />
            </div>
          )}
        </div>
      )}

      <Button
        type="button"
        size="lg"
        className="mt-6 w-full font-semibold"
        disabled={busy || outOfQuestions || !input.trim()}
        onClick={() => void ask(input)}
        data-testid="button-decision-ask"
      >
        Ask IQRA
      </Button>

      {left !== null && !outOfQuestions && (
        <div className="mt-4 flex justify-center">
          <span
            className="inline-flex items-center rounded-full border border-primary/30 bg-primary/5 px-4 py-1.5 text-xs font-semibold text-foreground tabular-nums"
            data-testid="text-guest-left"
          >
            {left} of {limit} free questions left · Quick model (no account)
          </span>
        </div>
      )}

      <div className="mt-4 flex gap-2 rounded-2xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          <Link href="/register" className="font-semibold text-primary hover:underline">Create an account</Link> or{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">sign in</Link> for our premium model—starting with 5 free, source-grounded questions. By asking, you agree to our{" "}
          <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  );
}
