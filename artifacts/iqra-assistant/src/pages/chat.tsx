import { useState, useRef, useEffect, useMemo } from "react";
import { AppLayout } from "@/components/layout";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import {
  appendChatTurn,
  createChat,
  getChat,
  getGetBillingStatusQueryKey,
  getListChatsQueryKey,
  getOlderChatMessages,
  sendChat,
  sendChatWithFile,
  shareChatAnswer,
  useGetBillingStatus,
  type ChatResponse,
  type ChatThreadDetail,
} from "@workspace/api-client-react";
import { Send, Loader2, Copy, Check, Share2, Heart, Paperclip, X, Phone } from "lucide-react";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import logoPng from "@/assets/logo.png";
import ReactMarkdown from "react-markdown";
import { RTL_AWARE, forArabicFont } from "@/lib/answer-markdown";
import { ATTACHMENT_PACKS, PlanOptions, VOICE_PACKS, outOfQuestions, quotaSummary } from "@/components/plan-options";
import { VoiceCall, type VoiceAnswer } from "@/components/voice-call";
import { PaidFeatureDialog, fileLock, voiceLock, type PaidFeatureLock } from "@/components/paid-feature-dialog";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { ReportAnswerButton } from "@/components/report-answer";
import { toast } from "@/hooks/use-toast";
import { SITE_ORIGIN } from "@/hooks/use-seo";
import { isAndroidApp } from "@/lib/android-app";
import { SHOW_DONATIONS } from "@/lib/donations-visibility";

const CHAT_GENERATION_TIMEOUT_MS = 95_000;
const CHAT_SAVE_TIMEOUT_MS = 15_000;

class ClientRequestTimeoutError extends Error {}

// Saved messages have database ids; an answer still being saved has a temporary one.
const SAVED_MESSAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A saved question without the name of a file attached to it. */
function questionText(content: string): string {
  return content.replace(/\n\nAttached: [^\n]*$/, "");
}

type QuotaError = { code: "quota_exhausted" | "attachment_credits_exhausted" | "voice_minutes_exhausted"; error: string };

/** The server's 402 answer when the user has no questions, or not enough attachment credits, left. */
function quotaErrorOf(error: unknown): QuotaError | null {
  const status = (error as { status?: unknown } | null)?.status;
  const data = (error as { data?: Partial<QuotaError> | null } | null)?.data;
  if (
    status === 402 &&
    (data?.code === "quota_exhausted" || data?.code === "attachment_credits_exhausted" || data?.code === "voice_minutes_exhausted")
  ) {
    return { code: data.code, error: data.error ?? "" };
  }
  return null;
}

const OUT_OF_QUESTIONS: QuotaError = {
  code: "quota_exhausted",
  error: "You have used today's free question. Buy a question pack to keep asking.",
};

// Files Claude can read; the server checks size and pages (up to 20 MB and 50 pages).
const ATTACHMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/gif,image/webp";
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

type PendingTurn = {
  turnId: string;
  userText: string;
  file?: File;
  chatId?: string;
  assistantPayload?: ChatResponse;
};

function chatThreadQueryKey(id: string) {
  return ["chat-thread", id] as const;
}

/** The chat with a just-answered turn added, until the saved copy replaces it. */
function withUnsavedTurn(
  current: InfiniteData<ChatThreadDetail, string | null> | undefined,
  chatId: string,
  turnId: string,
  userText: string,
  payload: ChatResponse,
): InfiniteData<ChatThreadDetail, string | null> {
  const [newest, ...older] = current?.pages ?? [];
  const page: ChatThreadDetail = newest ?? { id: chatId, messages: [], hasMore: false, nextCursor: null };
  const createdAt = new Date().toISOString();
  const turn: ChatThreadDetail["messages"] = [
    { id: `${turnId}-user`, role: "user", content: userText, responsePayload: null, createdAt },
    {
      id: `${turnId}-assistant`,
      role: "assistant",
      content: payload.directAnswer,
      responsePayload: payload as unknown as Record<string, unknown>,
      createdAt,
    },
  ];
  const messages = [...page.messages.filter((m) => !m.id?.startsWith(turnId)), ...turn];
  return { pages: [{ ...page, messages }, ...older], pageParams: current?.pageParams ?? [null] };
}

async function withRequestTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ClientRequestTimeoutError("The request took too long.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ClientRequestTimeoutError) {
    return "IQRA took too long to respond. Please try your question again.";
  }
  if (error && typeof error === "object") {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string") {
      return (data as { error: string }).error;
    }
    if (typeof (error as { message?: unknown }).message === "string") {
      return (error as { message: string }).message;
    }
  }
  return "The response could not be completed. Please try again.";
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name && name.trim()) || (email ? email.split("@")[0] : "");
  if (!source) return "U";
  const words = source.trim().split(/\s+/).filter(Boolean);
  const initials = words.map((w) => w[0]!.toUpperCase()).join("");
  return initials.slice(0, 3) || source[0]!.toUpperCase();
}

export default function Chat() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { user } = useAuth();
  const userInitials = getInitials(user?.name, user?.email);
  const searchParams = new URLSearchParams(search);
  const chatId = searchParams.get("chatId");
  
  const [input, setInput] = useState("");
  // Kept after sending, so a follow-up about the same file can send it again
  // (free within 5 minutes). The server never stores it.
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inCall, setInCall] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [answerShown, setAnswerShown] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<QuotaError | null>(null);
  const billing = useGetBillingStatus();
  const isAdmin = user?.role === "admin";
  // Files and voice calls are paid only: a locked button opens this instead.
  const [paidLock, setPaidLock] = useState<PaidFeatureLock | null>(null);
  const [retryTurn, setRetryTurn] = useState<PendingTurn | null>(null);
  const submissionInFlightRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2000);
    } catch {
      // Clipboard unavailable (e.g. insecure context); silently ignore.
    }
  };

  // Share links already made in this visit, so a second tap opens the share sheet at once.
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});
  const [sharingId, setSharingId] = useState<string | null>(null);

  /**
   * Shares a link to one saved answer: it opens just this question and answer
   * on iqra.live, also for people who aren't signed in.
   */
  const handleShare = async (messageId: string, question: string) => {
    if (!chatId || sharingId) return;
    let url = shareLinks[messageId];
    if (!url) {
      setSharingId(messageId);
      try {
        const { shareId } = await shareChatAnswer(chatId, messageId);
        url = `${SITE_ORIGIN}/share/${shareId}`;
        const made = url;
        setShareLinks((links) => ({ ...links, [messageId]: made }));
      } catch {
        toast({ title: "Could not make a share link", description: "Please try again.", variant: "destructive" });
        return;
      } finally {
        setSharingId(null);
      }
    }
    const copyLink = async () => {
      await navigator.clipboard.writeText(url);
      setCopiedId(`share-${messageId}`);
      setTimeout(() => setCopiedId((c) => (c === `share-${messageId}` ? null : c)), 2000);
    };
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "IQRA", text: question || undefined, url });
      } else {
        await copyLink();
      }
    } catch (error) {
      if ((error as { name?: unknown } | null)?.name === "AbortError") return; // share sheet closed
      // Safari can refuse the share sheet when making the link took a moment;
      // the link is kept, so the next tap opens it straight away.
      try {
        await copyLink();
      } catch {
        toast({ title: "Your link is ready", description: "Tap Share again to send it." });
      }
    }
  };

  const chatQuery = useInfiniteQuery({
    queryKey: chatThreadQueryKey(chatId ?? ""),
    queryFn: ({ pageParam, signal }) =>
      pageParam
        ? getOlderChatMessages(chatId!, pageParam, { signal })
        : getChat(chatId!, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextCursor ?? undefined : undefined),
    enabled: !!chatId,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const messages = useMemo(() => {
    const seen = new Set<string>();
    return [...(chatQuery.data?.pages ?? [])]
      .reverse()
      .flatMap((page) => page.messages)
      .filter((message) => {
        if (seen.has(message.id)) return false;
        seen.add(message.id);
        return true;
      });
  }, [chatQuery.data?.pages]);

  const handleSend = async () => {
    const userText = input.trim();
    if (!userText || submissionInFlightRef.current) return;
    setQuotaError(null);
    if (outOfQuestions(billing.data)) {
      setQuotaError(OUT_OF_QUESTIONS);
      return;
    }

    submissionInFlightRef.current = true;
    setIsGenerating(true);
    setAnswerShown(false);
    setSendError(null);
    setInput("");
    const file = attachedFile ?? undefined;
    let pending: PendingTurn =
      retryTurn?.userText === userText && retryTurn.file === file
        ? retryTurn
        : { turnId: crypto.randomUUID(), userText, file };
    // History keeps only the question and the file's name, never the file.
    const savedText = file ? `${userText}\n\nAttached: ${file.name}` : userText;
    try {
      // Ask right away; a new chat is created while the answer is being written.
      const answer = pending.assistantPayload
        ? Promise.resolve(pending.assistantPayload)
        : withRequestTimeout(
            (signal) =>
              file
                ? sendChatWithFile({ prompt: userText, file }, { signal })
                : sendChat({ prompt: userText }, { signal }),
            CHAT_GENERATION_TIMEOUT_MS,
          );
      answer.catch(() => undefined); // reported by the await below

      let targetChatId = pending.chatId ?? chatId;
      if (!targetChatId) {
        const thread = await createChat({ title: userText.substring(0, 30) + "..." });
        targetChatId = thread.id;
        setLocation(`/?chatId=${thread.id}`);
      }
      pending = { ...pending, chatId: targetChatId };
      setRetryTurn(pending);

      const assistantPayload = await answer;
      void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
      pending = { ...pending, assistantPayload };
      setRetryTurn(pending);

      // Show the answer now; saving it takes a few more round trips.
      await queryClient.cancelQueries({ queryKey: chatThreadQueryKey(targetChatId) });
      queryClient.setQueryData<InfiniteData<ChatThreadDetail, string | null>>(
        chatThreadQueryKey(targetChatId),
        (current) => withUnsavedTurn(current, targetChatId, pending.turnId, savedText, assistantPayload),
      );
      setAnswerShown(true);

      await withRequestTimeout(
        (signal) =>
          appendChatTurn(
            targetChatId,
            {
              turnId: pending.turnId,
              userText: savedText,
              assistantPayload: assistantPayload as unknown as Record<string, unknown>,
            },
            { signal },
          ),
        CHAT_SAVE_TIMEOUT_MS,
      );

      // Refresh only the newest bounded page. Older pages remain safely stored
      // server-side and can be loaded again with the cursor button.
      const latestPage = await getChat(targetChatId);
      queryClient.setQueryData<InfiniteData<ChatThreadDetail, string | null>>(
        chatThreadQueryKey(targetChatId),
        { pages: [latestPage], pageParams: [null] },
      );
      await queryClient.invalidateQueries({ queryKey: getListChatsQueryKey() });
      setRetryTurn(null);
    } catch (error) {
      setRetryTurn(pending);
      const quota = quotaErrorOf(error);
      if (quota) {
        setQuotaError(quota);
        void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
      } else {
        setSendError(errorMessage(error));
      }
      setInput(userText);
    } finally {
      submissionInFlightRef.current = false;
      setIsGenerating(false);
    }
  };

  /** Adds a voice call's answered turn to the chat, like a typed one. */
  const saveVoiceTurn = async ({ transcript, answer }: VoiceAnswer) => {
    void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
    const turnId = crypto.randomUUID();
    const file = attachedFile;
    const userText = `🎙 ${transcript}${file ? `\n\nAttached: ${file.name}` : ""}`;
    try {
      let targetChatId = chatId;
      if (!targetChatId) {
        const thread = await createChat({ title: transcript.substring(0, 30) + "..." });
        targetChatId = thread.id;
        setLocation(`/?chatId=${thread.id}`);
      }
      const id = targetChatId;
      queryClient.setQueryData<InfiniteData<ChatThreadDetail, string | null>>(chatThreadQueryKey(id), (current) =>
        withUnsavedTurn(current, id, turnId, userText, answer),
      );
      await appendChatTurn(id, { turnId, userText, assistantPayload: answer as unknown as Record<string, unknown> });
      // Load the saved copy, so the answer can be shared.
      void queryClient.invalidateQueries({ queryKey: chatThreadQueryKey(id) });
      await queryClient.invalidateQueries({ queryKey: getListChatsQueryKey() });
    } catch (error) {
      setSendError(`The answer was given but could not be saved to this chat. ${errorMessage(error)}`);
    }
  };

  const handleVoiceError = (error: unknown) => {
    const quota = quotaErrorOf(error);
    if (quota) {
      setQuotaError(quota);
      setInCall(false);
    } else {
      setSendError(errorMessage(error));
    }
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setSendError("Files can be up to 20 MB and 50 pages.");
      return;
    }
    setSendError(null);
    setAttachedFile(file);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const latestMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [latestMessageId, isGenerating]);

  return (
    <AppLayout>
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* Header */}
        <header className="h-16 hidden md:flex items-center px-6 border-b border-border/40 shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 z-10">
          <h2 className="font-serif text-lg font-medium">
            {messages.length > 0
              ? messages[0].content.substring(0, 40) + "..."
              : "New Reflection"}
          </h2>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3 py-6 md:px-8 md:py-8">
          <div className="max-w-5xl mx-auto space-y-6 md:space-y-8 pb-20">
            
            {!chatId && (
              <div className="flex flex-col items-center justify-center h-[50vh] text-center space-y-6 opacity-80">
                <h2 className="font-serif text-3xl text-foreground">Classical wisdom for principled decisions.</h2>
                <p className="text-muted-foreground max-w-md">
                  Ask about daily life, faith, halal finance, or zakat—answered from 8,000+ classical texts and 1,500,000+ indexed pages. Clear principles, never Fatwas.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full mt-8">
                  {["How do we build unity across differences in the Ummah?", "What makes a business deal, contract, or profit halal?", "How do I calculate Zakat on my savings, gold, and investments?", "What are the rights of parents and family in Islam?"].map((suggestion) => (
                    <button 
                      key={suggestion}
                      onClick={() => setInput(suggestion)}
                      className="p-4 text-sm text-left border border-border rounded-lg hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chatQuery.isPending && chatId ? (
              <div className="space-y-8">
                <div className="flex gap-4 max-w-[85%] ml-auto justify-end">
                  <Skeleton className="h-16 w-64 rounded-2xl rounded-tr-sm" />
                  <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                </div>
                <div className="flex gap-4 max-w-[85%]">
                  <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                  <Skeleton className="h-32 w-full rounded-2xl rounded-tl-sm" />
                </div>
              </div>
            ) : (
              <>
                {chatQuery.hasNextPage && (
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={chatQuery.isFetchingNextPage}
                      onClick={() => void chatQuery.fetchNextPage()}
                    >
                      {chatQuery.isFetchingNextPage && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                      Load earlier messages
                    </Button>
                  </div>
                )}
                {messages.map((msg, i) => (
                <div 
                  key={msg.id || i} 
                  className={`flex gap-2 md:gap-4 ${msg.role === "user" ? "ml-auto justify-end max-w-[90%] md:max-w-[85%]" : "max-w-[95%] md:max-w-[85%]"}`}
                >
                  {msg.role === "assistant" && (
                    <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                      <img src={logoPng} alt="IQRA" className="w-5 h-5 object-contain" />
                    </div>
                  )}
                  
                  <div 
                    className={`p-4 md:p-5 rounded-2xl ${
                      msg.role === "user" 
                        ? "bg-primary text-primary-foreground rounded-tr-sm" 
                        : "bg-card border border-border/60 shadow-sm rounded-tl-sm text-card-foreground prose prose-sm md:prose-base prose-p:leading-relaxed prose-pre:bg-muted prose-pre:text-foreground max-w-none"
                    }`}
                  >
                    {msg.role === "user" ? (
                      msg.content
                    ) : (
                      <div className="markdown-content">
                        <ReactMarkdown components={RTL_AWARE}>{forArabicFont(msg.content)}</ReactMarkdown>
                        <ConfidenceBadge confidence={(msg.responsePayload as Record<string, unknown> | null)?.confidence} />
                      </div>
                    )}

                    {msg.role === "assistant" && (
                      <div className="mt-3 pt-3 border-t border-border/40 flex items-center gap-1 not-prose">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                          onClick={() => handleCopy(msg.content, msg.id ?? String(i))}
                          aria-label="Copy response"
                          data-testid="button-copy-response"
                        >
                          {copiedId === (msg.id ?? String(i)) ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy
                            </>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                          onClick={() =>
                            void handleShare(msg.id, messages[i - 1]?.role === "user" ? questionText(messages[i - 1]!.content) : "")
                          }
                          // An answer can be shared once it is saved (a second or so after it appears).
                          disabled={!chatId || !SAVED_MESSAGE_ID.test(msg.id) || sharingId === msg.id}
                          aria-label="Share response"
                          data-testid="button-share-response"
                        >
                          {sharingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : copiedId === `share-${msg.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                          {copiedId === `share-${msg.id}` ? "Link copied" : "Share"}
                        </Button>
                        <ReportAnswerButton messageId={msg.id} disabled={!SAVED_MESSAGE_ID.test(msg.id)} />
                      </div>
                    )}
                  </div>
                  
                  {msg.role === "user" && (
                    <div className="w-8 h-8 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center shrink-0 mt-1 text-xs font-semibold tracking-tight" aria-label={user?.name || "User"}>
                      {userInitials}
                    </div>
                  )}
                </div>
                ))}
              </>
            )}
            
            {isGenerating && !answerShown && (
              <div className="flex gap-4 max-w-[85%]">
                <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                  <img src={logoPng} alt="IQRA" className="w-5 h-5 object-contain" />
                </div>
                <div className="p-5 rounded-2xl bg-card border border-border/60 shadow-sm rounded-tl-sm text-card-foreground flex items-center gap-3" data-testid="indicator-thinking">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-primary/50 animate-bounce" />
                    <div className="w-2 h-2 rounded-full bg-primary/50 animate-bounce [animation-delay:-0.15s]" />
                    <div className="w-2 h-2 rounded-full bg-primary/50 animate-bounce [animation-delay:-0.3s]" />
                  </div>
                  <span className="text-sm text-muted-foreground">Thinking — consulting the sources…</span>
                </div>
              </div>
            )}

            {quotaError && (
              <div className="ml-10 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm space-y-3" role="alert" data-testid="chat-quota">
                <p>{quotaError.error}</p>
                <PlanOptions
                  packs={
                    quotaError.code === "attachment_credits_exhausted"
                      ? ATTACHMENT_PACKS
                      : quotaError.code === "voice_minutes_exhausted"
                        ? VOICE_PACKS
                        : undefined
                  }
                />
                <Link href="/plans" className="inline-block text-primary hover:underline">
                  See all packs
                </Link>
              </div>
            )}

            {sendError && (
              <div
                className="ml-10 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
                role="alert"
                data-testid="chat-send-error"
              >
                <p className="text-destructive">{sendError}</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => void handleSend()}>
                    Try again
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSendError(null)}>
                    Dismiss
                  </Button>
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area */}
        <div className="shrink-0 p-3 md:p-6 bg-background border-t border-border/40">
          {attachedFile && (
            <div className="max-w-5xl mx-auto mb-2 flex items-center gap-2 text-xs text-muted-foreground" data-testid="chat-attachment">
              <Paperclip className="w-3.5 h-3.5" />
              <span className="truncate">{attachedFile.name}</span>
              <span>· sent with your questions until removed; never stored</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={() => setAttachedFile(null)}
                disabled={isGenerating}
                aria-label="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
          {inCall ? (
            <VoiceCall
              file={attachedFile}
              minutesLeft={billing.data?.voiceMinutes ?? null}
              onAnswered={saveVoiceTurn}
              onError={handleVoiceError}
              onEnd={() => setInCall(false)}
            />
          ) : (
          <div className="max-w-5xl mx-auto relative flex items-end shadow-sm rounded-xl overflow-hidden border border-border focus-within:ring-1 focus-within:ring-ring transition-shadow bg-card">
            <Textarea 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGenerating}
              placeholder="Ask for guidance or reflection..."
              className="min-h-[60px] max-h-[200px] w-full resize-none border-0 focus-visible:ring-0 rounded-none bg-transparent py-4 pl-12 pr-24 text-base"
              rows={1}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={handleFileChosen}
              data-testid="input-attachment"
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                const lock = fileLock(billing.data, isAdmin);
                if (lock) setPaidLock(lock);
                else fileInputRef.current?.click();
              }}
              disabled={isGenerating}
              className="absolute left-1 bottom-2 w-10 h-10 rounded-lg shrink-0 text-muted-foreground"
              aria-label="Attach a PDF or image"
              data-testid="button-attach"
            >
              <Paperclip className="w-5 h-5" />
            </Button>
            <Button 
              onClick={handleSend}
              disabled={!input.trim() || isGenerating}
              size="icon"
              className="absolute right-2 bottom-2 w-10 h-10 rounded-lg shrink-0"
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </Button>
            {billing.data?.voiceAvailable && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  const lock = voiceLock(billing.data, isAdmin);
                  if (lock) {
                    setPaidLock(lock);
                    return;
                  }
                  setQuotaError(null);
                  setInCall(true);
                }}
                disabled={isGenerating}
                className="absolute right-12 bottom-2 w-10 h-10 rounded-lg shrink-0 text-muted-foreground"
                aria-label="Start a voice call"
                data-testid="button-voice-call"
              >
                <Phone className="w-5 h-5" />
              </Button>
            )}
          </div>
          )}
          {billing.data && (
            <p className="text-center text-xs text-muted-foreground mt-2" data-testid="chat-quota-line">
              {quotaSummary(billing.data)}{" "}
              {!billing.data.unlimited && (
                <Link href="/plans" className="text-primary hover:underline">
                  Get more
                </Link>
              )}
            </p>
          )}
          <p className="text-center text-xs text-muted-foreground mt-3">
            Responses are generated by AI and grounded in traditional texts. Seek qualified scholars for specific fatwas.
          </p>
          {SHOW_DONATIONS && !isAndroidApp() && (
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-1.5 text-xs">
              <Link href="/donate" className="inline-flex items-center gap-1 font-medium text-primary hover:underline" data-testid="link-chat-donate">
                <Heart className="w-3 h-3" /> Donate / Support us
              </Link>
            </div>
          )}
        </div>
        
      </div>
      <PaidFeatureDialog lock={paidLock} onClose={() => setPaidLock(null)} />
    </AppLayout>
  );
}
