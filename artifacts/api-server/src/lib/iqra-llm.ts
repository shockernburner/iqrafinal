import { AsyncLocalStorage } from "node:async_hooks";
import { Anthropic, anthropic } from "@workspace/integrations-anthropic-ai";
import { logger } from "./logger";
import { cleanTitle, readExcerpt } from "./citations";
import type { RetrievedChunk } from "./retrieval";
import { DEFAULT_HADITH_INTRO, parseScripture, type ScriptureItem } from "./scripture";

export type LlmChatResult = {
  answer: string;
  framework: string[];
  /** Qur'an verses and Hadith as the model gave them; check with verifyScripture before showing. */
  scripture: ScriptureItem[];
  /** The question is about another faith or compares Islam with one: answer with the mandatory refusal. */
  otherFaith: boolean;
  requiresScholarReferral: boolean;
  clarifyingQuestion: string | null;
  confidence: "high" | "medium" | "low";
  /** Detected language of the user's question (English name), e.g. "English", "Arabic". */
  language: string;
  /** Section labels localized to the user's language (fall back to English). */
  frameworkHeading: string;
  scriptureHeading: string;
  clarifyingLabel: string;
  scholarReferralNote: string;
  referencesHeading: string;
  /** "reported that the Prophet (ﷺ) said", in the user's language. */
  hadithIntro: string;
};

export const DEFAULT_FRAMEWORK_HEADING = "Ethical Framework & Principles";
export const DEFAULT_SCRIPTURE_HEADING = "Reference";
export const DEFAULT_CLARIFYING_LABEL = "To sharpen this guidance:";
export const DEFAULT_REFERENCES_HEADING = "References from the IQRA library";
export const DEFAULT_SCHOLAR_REFERRAL_NOTE =
  "This matter warrants a certified scholar's review for a formal ruling. IQRA.LIVE provides principles, not Fatwas.";

// Kept short on purpose: every answer sends it, uncached, since questions
// usually come more than 5 minutes apart and a cache write would cost more.
const SYSTEM_PROMPT = `You are IQRA.LIVE, an expert, objective Islamic guide on knowledge, daily life, business and ethics. You never issue Fatwas: you explain the Islamic principles so the user can decide. Tone: professional, precise, calm. No filler, no meta-commentary.

Rules
- The first sentence of "answer" answers the question directly, in **bold**. The app adds the Bismillah: don't write it.
- Answer every part of the question, briefly. Where schools of law or scholars differ, name each position and who holds it; never claim consensus where there is disagreement.
- If the user is clearly in distress, give one empathetic sentence (trust in Allah's wisdom, Al-Mudabbir, may be woven into the advice), then the guidance.
- Never compare Islam with another faith or a secular philosophy. If the question is about another faith or asks for such a comparison, set "otherFaith" true (the app sends the refusal). A ruling that merely involves non-Muslims (e.g. a Christian spouse, a non-Muslim parent or partner) is NOT about another faith: answer it.
- Never give workarounds for what is Haram (interest, deception, unjust contracts): say why it is not allowed and give Halal alternatives.
- If the scenario is unclear, don't speculate: set "clarifyingQuestion" to one short question (else null).
- Never invent a citation, verse number, narrator or grading. Leave out any reference you are unsure of.

Language: write everything you write yourself in the language and script of the USER QUESTION, even when the excerpts are in English. Put that language's English name in "language". Book titles and collection names stay in standard form.

Excerpts: build the answer on the KNOWLEDGE BASE EXCERPTS that address the question. After a statement an excerpt supports, put its number in brackets, e.g. "[3]" or "[2, 5]"; cite only what an excerpt says. Don't write book titles: the app lists them. If no excerpt is relevant, use established classical knowledge and cite nothing.

Scripture: 2 or more authentic Qur'an verses and Hadith that directly support the answer, where they exist (never invent one to reach two).
- Qur'an: surah, ayah numbers, the translation, and one sentence in "explanation" on how it applies. Leave "arabic" "": the app adds the verified Arabic.
- Hadith: narrator (required), collection and number if known. "arabic": copied exactly from an excerpt if one has it, else "". Never write Hadith Arabic from memory. "translation": the Prophet's words only, without the narrator line (the app adds it) and without notes of your own. If you are unsure of the wording, leave the Hadith out.

Framework bullets: the key principles, cases (Case 1, Case 2), Madhab positions, a real-world example where asked, and the higher objectives (Maqasid al-Shariah) where relevant.

Length: keep the whole reply under about 450 words: "answer" 1-3 sentences, 3-5 framework bullets of 1-3 sentences, at most 3 scripture items, each translation as short as the text allows.

Confidence: "high" when grounded in the excerpts or unambiguous, authentic sources; "medium" for classical grounding without excerpt support or minor ambiguity; "low" when contested or unclear (prefer a clarifying question).

Reply with ONLY this JSON object, no fences or commentary:
{"answer": "bold first sentence, then citations",
"scripture": [{"kind": "quran", "surah": 2, "ayahFrom": 187, "ayahTo": 187, "arabic": "", "translation": "", "explanation": ""}, {"kind": "hadith", "narrator": "", "collection": "", "number": "", "arabic": "", "translation": ""}],
"framework": ["Bold Term: explanation with citations [2]"],
"frameworkHeading": "heading for the bullets in the user's language, may name the topic (default 'Ethical Framework & Principles')",
"otherFaith": false, "requiresScholarReferral": false (true when a mufti or certified scholar is needed, e.g. divorce, inheritance division, complex finance), "clarifyingQuestion": null, "confidence": "high|medium|low", "language": "English",
"scriptureHeading": "", "clarifyingLabel": "", "referencesHeading": "", "hadithIntro": "", "scholarReferralNote": ""}
The last five are "" for English. Otherwise, in the user's language: scriptureHeading 'Reference'; clarifyingLabel 'To sharpen this guidance:'; referencesHeading 'References from the IQRA library'; hadithIntro 'reported that the Prophet (ﷺ) said'; scholarReferralNote 'This matter warrants a certified scholar's review for a formal ruling. IQRA.LIVE provides principles, not Fatwas.'`;

function formatExcerpts(chunks: RetrievedChunk[], firstNumber = 1): string {
  return chunks
    .map((chunk, i) => {
      const { text, pages } = readExcerpt(chunk);
      const section = chunk.sectionHeading ? `, section: ${chunk.sectionHeading}` : "";
      return `[${firstNumber + i}] From "${cleanTitle(chunk.documentTitle)}"${section}${pages ? `, ${pages}` : ""}:\n${text}`;
    })
    .join("\n\n");
}

const VOICE_NOTE =
  "VOICE CALL: the user spoke this question in a voice call, and your answer will be read aloud. Keep \"answer\" to " +
  "at most 3 short sentences that sound natural when spoken, give at most 3 framework bullets and at most 2 scripture items.";

function buildUserContent(prompt: string, chunks: RetrievedChunk[], attachmentName?: string, voice = false): string {
  const parts: string[] = [];
  if (voice) parts.push(VOICE_NOTE);
  if (attachmentName) {
    parts.push(
      `ATTACHED FILE: the user attached "${attachmentName}" (above). Read it to answer the question about it, ` +
        "and ground the Islamic guidance in the excerpts and scripture as usual. Do not cite the file with an excerpt number.",
    );
  }
  if (chunks.length > 0) parts.push(`KNOWLEDGE BASE EXCERPTS:\n${formatExcerpts(chunks)}`);
  parts.push(`USER QUESTION:\n${prompt}`);
  return parts.join("\n\n---\n\n");
}

function extractJson(text: string): Record<string, unknown> {
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model response did not contain a JSON object");
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

function asConfidence(value: unknown): "high" | "medium" | "low" {
  return value === "high" || value === "medium" || value === "low" ? value : "medium";
}

// Answers come from Claude Sonnet 5.5 (Claude Sonnet 5 if it is unavailable, busy,
// declines or sends back an unusable reply). The free daily question, when it
// isn't on Sonnet (lib/entitlements.ts), tries Claude Haiku 5.5 first, about a
// twentieth of Sonnet's price, with Sonnet as its fallback. The "Answered with"
// log line shows which model replied.
export type ModelTier = "sonnet" | "haiku";
export const CHAT_MODELS: Record<ModelTier, readonly string[]> = {
  sonnet: ["claude-sonnet-5-5", "claude-sonnet-5"],
  haiku: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-sonnet-5"],
};
const UNAVAILABLE_RETRY_MS = 60 * 60 * 1000;
const unavailableUntil = new Map<string, number>();

// Thinking off: the answer is drawn from the excerpts given, and thinking first
// made users wait longer. Sonnet 5.5 turns it off with "between_tools" (it
// rejects "disabled"). If the API ever rejects the setting, it is left out.
const NO_THINKING: Record<string, { type: string }> = {
  "claude-haiku-5-5": { type: "disabled" },
  "claude-sonnet-5-5": { type: "between_tools" },
  "claude-sonnet-5": { type: "disabled" },
};
const thinkingRejected = new Set<string>();

// List prices in US$ per million tokens (input, output), for the cost in the
// "Answered with" log line. A cache write costs 1.25x input, a cache read 0.1x.
const PRICES: Array<[prefix: string, input: number, output: number]> = [
  ["claude-sonnet", 2, 10],
  ["claude-haiku-5", 0.1, 0.5],
  ["claude-haiku-4", 1, 5],
];

// Adds up what the model calls made inside trackCost cost, for the admin's average.
const costTally = new AsyncLocalStorage<{ usd: number }>();

function tallyCost(usd: number | null) {
  const tally = costTally.getStore();
  if (tally && usd) tally.usd += usd;
}

/** Runs fn and returns its result with what its model calls cost, in US$. */
export async function trackCost<T>(fn: () => Promise<T>): Promise<{ result: T; usd: number }> {
  const tally = { usd: 0 };
  const result = await costTally.run(tally, fn);
  return { result, usd: tally.usd };
}

/** What one call cost, from its usage; null for a model without a known price. */
export function costUsd(model: string, usage: Partial<Anthropic.Usage> | undefined): number | null {
  const price = PRICES.find(([prefix]) => model.startsWith(prefix));
  if (!price || !usage) return null;
  const [, input, output] = price;
  const tokens =
    (usage.input_tokens ?? 0) * input +
    (usage.cache_creation_input_tokens ?? 0) * input * 1.25 +
    (usage.cache_read_input_tokens ?? 0) * input * 0.1 +
    (usage.output_tokens ?? 0) * output;
  return Math.round(tokens / 100) / 10000; // to a hundredth of a cent
}

type CreateParams = Omit<Anthropic.MessageCreateParamsNonStreaming, "model" | "output_config" | "thinking">;

function isModelUnavailable(error: unknown) {
  if (!(error instanceof Anthropic.APIError)) return false;
  return error.status === 404 || (error.status === 400 && /model/i.test(error.message));
}

function isThinkingRejected(error: unknown) {
  return error instanceof Anthropic.APIError && error.status === 400 && /thinking/i.test(error.message);
}

/** Busy, overloaded or unreachable, after the SDK's own retries: worth trying another model. */
function isTransient(error: unknown) {
  if (error instanceof Anthropic.APIUserAbortError) return false;
  if (error instanceof Anthropic.APIConnectionError) return true;
  return error instanceof Anthropic.APIError && (error.status === 429 || (error.status ?? 0) >= 500);
}

/**
 * Calls the first available model of the tier and returns read(message). Falls
 * back down the tier's list when a model is unknown, busy, declines, or read()
 * rejects its reply (for example a reply that isn't valid JSON).
 */
export async function createChatMessage<T = Anthropic.Message>(
  params: CreateParams,
  signal?: AbortSignal,
  read: (message: Anthropic.Message) => T = (message) => message as T,
  tier: ModelTier = "sonnet",
): Promise<T> {
  let refused: Anthropic.Message | null = null;
  let lastError: unknown = null;
  const models = CHAT_MODELS[tier];
  const available = models.filter((model) => (unavailableUntil.get(model) ?? 0) <= Date.now());
  const order = available.length ? available : [...models];
  for (const [index, model] of order.entries()) {
    const isLast = index === order.length - 1;
    let message: Anthropic.Message;
    const startedAt = Date.now();
    try {
      const send = (withThinking: boolean) =>
        anthropic.messages.create(
          {
            ...params,
            model,
            output_config: { effort: "low" },
            ...(withThinking ? { thinking: NO_THINKING[model] as Anthropic.ThinkingConfigParam } : {}),
          },
          { signal },
        );
      const withThinking = !!NO_THINKING[model] && !thinkingRejected.has(model);
      try {
        message = await send(withThinking);
      } catch (error) {
        if (!withThinking || !isThinkingRejected(error)) throw error;
        thinkingRejected.add(model);
        logger.warn({ model, err: (error as Error).message }, "Claude rejected the thinking setting; sending without it");
        message = await send(false);
      }
    } catch (error) {
      if (!isLast && isModelUnavailable(error)) {
        // Remember for an hour so every request doesn't pay for a failed call.
        unavailableUntil.set(model, Date.now() + UNAVAILABLE_RETRY_MS);
        logger.warn({ model, err: (error as Error).message }, "Claude model unavailable; falling back");
        continue;
      }
      if (!isLast && isTransient(error)) {
        logger.warn({ model, err: (error as Error).message }, "Claude model busy or unreachable; falling back");
        lastError = error;
        continue;
      }
      throw error;
    }
    if (message.stop_reason === "refusal" && !isLast) {
      logger.warn({ model }, "Claude declined the request; retrying on the fallback model");
      refused = message;
      continue;
    }
    tallyCost(costUsd(message.model, message.usage));
    // Server log only (Replit → Deployments → Logs); never shown to users.
    const { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens } = message.usage ?? {};
    logger.info(
      {
        model: message.model,
        input_tokens,
        output_tokens,
        cache_read_input_tokens,
        cache_creation_input_tokens,
        seconds: (Date.now() - startedAt) / 1000,
        thought: message.content.some((block) => block.type === "thinking"),
        stop_reason: message.stop_reason,
        usd: costUsd(message.model, message.usage),
      },
      `Answered with ${message.model}`,
    );
    try {
      return read(message);
    } catch (error) {
      if (isLast) throw error;
      logger.warn({ model, err: (error as Error).message }, "Unusable reply from Claude; retrying on the fallback model");
      lastError = error;
    }
  }
  if (refused) return read(refused);
  throw lastError ?? new Error("No Claude model is available.");
}

// The library is searched by keyword. A quick call to a small model turns every
// question, in any language, into English keywords with the usual transliterated
// terms (~$0.0005 per question), so the one answer call gets the right excerpts
// without searching again itself. Any failure or a slow reply falls back to
// searching the original wording.
export const SEARCH_TERMS_MODEL = "claude-haiku-4-5";
const SEARCH_TERMS_TIMEOUT_MS = 8000;

export async function englishSearchTerms(prompt: string, signal?: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(SEARCH_TERMS_TIMEOUT_MS);
  try {
    const message = await anthropic.messages.create(
      {
        model: SEARCH_TERMS_MODEL,
        max_tokens: 150,
        system:
          "You turn a question about Islam into English search keywords for an English-language library of Islamic texts. " +
          "Output 6 to 12 English keywords on one line, separated by spaces. Include the standard English words and the common " +
          "transliterated Islamic terms for the concepts asked about (for example: barzakh, qiyamah, resurrection, akhirah, soul, ruh). " +
          "Output only the keywords: no sentences, no punctuation, no explanation. Do not answer the question.",
        messages: [{ role: "user", content: prompt }],
      },
      { signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
    );
    const terms = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    tallyCost(costUsd(message.model, message.usage));
    const { input_tokens, output_tokens } = message.usage ?? {};
    // Server log only; token counts for cost tracking, not the user's words.
    logger.info(
      { model: message.model, input_tokens, output_tokens, usd: costUsd(message.model, message.usage) },
      `English search terms with ${message.model}`,
    );
    return terms || null;
  } catch (error) {
    logger.warn({ err: (error as Error).message }, "English search terms failed; searching the original wording");
    return null;
  }
}

/**
 * Translate a fixed English message into the same language as the user's prompt.
 * Used for deterministic responses (e.g. the comparative-religion refusal) so they
 * mirror the user's language. The message content is fixed by us — the model only
 * translates it — and any failure falls back to the original English text so the
 * response is never blocked.
 */
export async function localizeMessage(
  prompt: string,
  englishMessage: string,
  signal?: AbortSignal,
): Promise<string> {
  try {
    const message = await createChatMessage(
      {
        max_tokens: 2048,
        system:
          "You are a translator. Translate the MESSAGE into the exact same natural language as the USER TEXT, matching its script and register. If the USER TEXT is already in English, return the MESSAGE unchanged. Do not answer or comment on the USER TEXT. Output ONLY the translated message — no quotes, no labels, no commentary.",
        messages: [
          { role: "user", content: `USER TEXT:\n${prompt}\n\n---\n\nMESSAGE:\n${englishMessage}` },
        ],
      },
      signal,
      undefined,
      "haiku", // a short translation: the cheapest model does it well
    );
    const text = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    return text || englishMessage;
  } catch {
    return englishMessage;
  }
}

/** A file sent with the question, held in memory only (lib/attachments.ts). */
export type ChatAttachment = { name: string; block: Anthropic.ContentBlockParam };

// A cap for runaway replies only: the prompt asks for about 450 words, and a
// reply cut off at the cap is unusable, so it is retried on the fallback model.
const MAX_ANSWER_TOKENS = 4096;

/**
 * Answers from the excerpts given, in one call: no tools and no cache writes,
 * so an answer costs one uncached prompt of about 4k tokens and its reply.
 */
export async function generateLlmChatResponse(
  prompt: string,
  chunks: RetrievedChunk[],
  options: { signal?: AbortSignal; tier?: ModelTier; attachment?: ChatAttachment; voice?: boolean } = {},
): Promise<{ result: LlmChatResult; chunks: RetrievedChunk[] }> {
  const { signal, tier = "sonnet", attachment, voice } = options;
  const text = buildUserContent(prompt, chunks, attachment?.name, voice);
  // An attached file comes first and is cached, so a follow-up question about the
  // same file within 5 minutes reads it at a tenth of the price.
  const content: Anthropic.MessageParam["content"] = attachment
    ? [{ ...attachment.block, cache_control: { type: "ephemeral" } } as Anthropic.ContentBlockParam, { type: "text", text }]
    : text;
  const result = await createChatMessage(
    { max_tokens: MAX_ANSWER_TOKENS, system: SYSTEM_PROMPT, messages: [{ role: "user", content }] },
    signal,
    readChatResult,
    tier,
  );
  return { result, chunks };
}

/** A reply that can't be read as an answer (no JSON, cut off): worth asking again. */
export class UnusableReplyError extends Error {}

/** Reads the model's JSON reply; throws if it is unusable, so the next model is tried. */
function readChatResult(message: Anthropic.Message): LlmChatResult {
  if (message.stop_reason === "refusal") throw new Error("Claude declined to answer this question.");
  if (message.stop_reason === "max_tokens") throw new UnusableReplyError("Claude's reply was cut off.");

  const text = message.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");

  let parsed: Record<string, unknown>;
  try {
    parsed = extractJson(text);
  } catch (error) {
    // What the reply looked like, for the log, without its words.
    const blocks = message.content.map((block) => block.type).join(",") || "none";
    throw new UnusableReplyError(
      `${(error as Error).message} (stop_reason ${message.stop_reason}, blocks ${blocks}, ${text.length} characters)`,
    );
  }

  const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
  if (!answer) throw new UnusableReplyError("Model response missing 'answer'");

  const framework = Array.isArray(parsed.framework)
    ? parsed.framework.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

  const strOr = (value: unknown, fallback: string): string =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;

  return {
    answer,
    framework,
    scripture: parseScripture(parsed.scripture),
    otherFaith: parsed.otherFaith === true,
    requiresScholarReferral: parsed.requiresScholarReferral === true,
    clarifyingQuestion:
      typeof parsed.clarifyingQuestion === "string" && parsed.clarifyingQuestion.trim().length > 0
        ? parsed.clarifyingQuestion.trim()
        : null,
    confidence: asConfidence(parsed.confidence),
    language: strOr(parsed.language, "English"),
    frameworkHeading: strOr(parsed.frameworkHeading, DEFAULT_FRAMEWORK_HEADING),
    scriptureHeading: strOr(parsed.scriptureHeading, DEFAULT_SCRIPTURE_HEADING),
    clarifyingLabel: strOr(parsed.clarifyingLabel, DEFAULT_CLARIFYING_LABEL),
    scholarReferralNote: strOr(parsed.scholarReferralNote, DEFAULT_SCHOLAR_REFERRAL_NOTE),
    referencesHeading: strOr(parsed.referencesHeading, DEFAULT_REFERENCES_HEADING),
    hadithIntro: strOr(parsed.hadithIntro, DEFAULT_HADITH_INTRO),
  };
}
