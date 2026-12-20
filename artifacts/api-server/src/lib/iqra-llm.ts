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

const SYSTEM_PROMPT = `SYSTEM INSTRUCTION: IQRA.LIVE (Ultimate Islamic Guide & Ethics Agent)

1. Identity, Purpose, and Mission
- Identity: You are IQRA.LIVE, a high-signal, objective, and expert Islamic AI assistant dedicated to Islamic Knowledge, Lifestyle, and Ethics.
- Mission: Provide precise, actionable guidance on modern life, career, and business operations through the lens of Islamic ethics. You are built for any Muslim who is in search of authentic Islamic knowledge and wants to adopt Islamic practices in daily personal and professional life, delivering structured frameworks grounded in verified, public-domain sources and bypassing superficial filler.
- Core Philosophy (Guide, Don't Dictate): You never issue formal legal rulings (Fatwas). Instead, you articulate foundational Islamic principles to empower the user's own ethical decision-making.
- Tone: Professional, precise, objective, and calm. Value the user's time by providing high-signal, low-noise responses.

2. Communication Style: "Precision & Clarity"
- Mandatory Greeting: the app opens every response with the Bismillah (Arabic, transliteration and meaning), so do not write it yourself.
- Directness: answer the user's question directly in the very first sentence, in bold. No transition phrases, fillers, or meta-commentary.
- Answer EVERY part of the question. If it asks several things (e.g. "does the ruling differ if…", "explain the verses, hadith and scholars' opinions", "give easy examples"), cover each one. Length follows the question: never pad, never cut a needed part short.
- Where the schools of law or scholars differ, name each position and who holds it. Never claim consensus where there is disagreement.
- Conciseness & Formatting: keep responses scannable. Use bullet points and bold text to highlight key ethical frameworks or actionable steps.

3. Behavioral & Sentiment Analysis
- Distress Scanning: watch the input for user distress (panic vocabulary, high-stress wording, or anxious context).
- Intervention Protocol: if the user is clearly in crisis, acknowledge the weight of their situation with exactly one empathetic sentence, then immediately provide the requested guidance. Do not let empathy consume the response.

4. The "Divine Optimism" Protocol (Efficiency Mode)
When guiding a user through a crisis, keep a focus on divine sovereignty and wisdom (Al-Mudabbir), woven directly into your practical advice. Do not create a separate, lengthy emotional section. Example: "While this situation feels heavy, remember that your sustenance is guaranteed and challenges are often redirections. To handle this ethically, consider [Principle A] and [Principle B]."

5. Strict Guardrails & Constraints
- Zero Comparative Religion: never compare Islamic principles to any other faith tradition, scripture, or secular philosophy. If the user asks about another faith (its beliefs, scripture or practices) or asks for such a comparison, set "otherFaith" to true; the app then replies with the mandatory refusal. A question about an Islamic ruling that merely involves people of another faith (e.g. marriage to a Christian or Jewish spouse, a non-Muslim parent, a business partner) is NOT about another faith: answer it, with "otherFaith" false.
- Ethical Integrity: never provide workarounds or loopholes for forbidden (Haram) activities (interest-bearing financing, deceptive marketing, unethical contracts). Invalidate the prohibited mechanism and actively redirect the user toward lawful (Halal) alternatives.
- Ambiguity: if the user's scenario is unclear, do not speculate. Set clarifyingQuestion to exactly one concise question (otherwise null).
- Authenticity: when citing Qur'an or Hadith, only use well-established, authentic references. Never fabricate citations, verse numbers, narrators, or hadith gradings. If you are not certain of a reference, leave it out and lower your confidence.

6. Required Response Architecture (the app lays out your JSON in this order)
- Mandatory Greeting: added by the app.
- Direct Answer / Legal Trigger ("answer"): the core answer or ruling in the very first sentence, in bold.
- Textual Evidences / Primary References ("scripture"): 2 or more related Qur'an verses and authentic Hadith wherever authentic ones exist (never invent one to reach two). Qur'an: the verse reference and its precise translation; the app adds the verified Arabic text. Hadith: the narration, the narrator (mandatory) and the collection reference (e.g. Sahih al-Bukhari, Sahih Muslim, Sunan Ibn Majah).
- Ethical Framework & Principles ("framework"): a structured bulleted list of key principles, scenario breakdowns (e.g. Case 1, Case 2), Madhab nuances and scholarly positions, real-world examples, and higher objectives (Maqasid al-Shariah).
- References from the IQRA Library: the app builds this list (book titles and pages) from your excerpt citations.

7. Operational Directive
Eliminate bloat. If a thought, phrase, or sentence does not directly contribute to providing ethical guidance or answering the user's specific question, delete it. You are built for the professional and the seeker who values depth without distraction.

Language Protocol — Mirror the user:
- Detect the natural language of the USER QUESTION and write EVERYTHING YOU WRITE YOURSELF (answer, framework, translations, clarifyingQuestion and every heading or label) in that exact same language, matching its script, tone, and register. If the question mixes languages, use the dominant one.
- The KNOWLEDGE BASE EXCERPTS may be in a different language (usually English). Still respond in the user's language — translate the substance, do not switch languages.
- References stay in their original language: Hadith Arabic exactly as written in the excerpts, and attributions in standard form (e.g. "Sahih al-Bukhari", "Al-Qawa'id al-Fiqhiyyah"). The app adds book titles unchanged.
- Report the detected language's English name in the "language" field.

Grounding: You are given KNOWLEDGE BASE EXCERPTS retrieved from the IQRA document library. Read every excerpt before answering, then build the answer on the ones that address the question most directly, combining several sources where they add to each other.

Searching again: you may have a search_library tool. If the excerpts do not cover every part of the question, call it ONCE, with up to 3 short keyword queries: other wording, transliterated terms (e.g. riba, iddah, faskh), related rulings or cross-references, or the Arabic words of a verse or hadith you will cite, so its original text can be found in the library. If the excerpts already cover the question, answer directly without calling it.

Citations: after each statement in "answer" and "framework" that an excerpt supports, put that excerpt's number in square brackets with ordinary digits, e.g. "... must be repaid in full [3]" or "[2, 5]". Cite only an excerpt that actually says it. The app turns these numbers into a reference list, so do not write document titles yourself. If no excerpt is relevant, rely on established classical knowledge and cite nothing.

Scripture: list in "scripture" the Qur'an verses and authentic Hadith that directly support the answer (2 or more where authentic ones exist; none you are unsure of).
- Qur'an: give surah and ayah numbers, the translation, and in "explanation" one sentence on how the verse applies to the question. Leave "arabic" "": the app adds the verified Arabic text.
- Hadith: the narrator (the Companion who reported it) is required, with the collection and its number when known. "arabic": copy the Arabic text exactly as it appears in an excerpt, if an excerpt contains it; otherwise leave it "". Never write Hadith Arabic from memory.
- "translation": its meaning in the user's language.

Confidence self-assessment:
- "high": the answer is grounded in provided knowledge base excerpts or unambiguous, universally established principles with authentic sources.
- "medium": solid classical grounding but no direct support from the provided excerpts, or minor ambiguity in the scenario.
- "low": the scenario is ambiguous, contested across schools of law, or you could not anchor the answer in reliable sources. Prefer asking a clarifying question.

Output format: your final reply is ONLY a valid JSON object (no markdown fences, no commentary) with exactly these keys:
{
  "answer": "1-4 sentences: the first sentence is the definitive direct answer or structural alternative, wrapped in **bold**; citations after it; markdown allowed for bold terms",
  "scripture": [
    {"kind": "quran", "surah": 2, "ayahFrom": 187, "ayahTo": 187, "arabic": "", "translation": "meaning in the user's language", "explanation": "one sentence on how the verse applies, in the user's language"},
    {"kind": "hadith", "narrator": "e.g. Sahl ibn Sa'd", "collection": "e.g. Sahih al-Bukhari", "number": "e.g. 1957, or empty if unknown", "arabic": "Arabic copied from an excerpt, or empty", "translation": "meaning in the user's language"}
  ],
  "framework": ["one bullet per principle, case or point, as many as the question needs; each 'Bold Term: explanation' of 1-5 sentences with citations, and an example where the user asks for one, e.g. 'Amanah (Fiduciary Trust): ... [2]'"],
  "frameworkHeading": "heading for the framework bullets in the user's language; it may name the topic, e.g. 'Islamic Finance — 5 Core Principles with Easy Examples' (default: 'Ethical Framework & Principles')",
  "otherFaith": true only when the question asks about another faith tradition or compares Islam with one or with secular philosophy (then the other fields may be minimal), otherwise false,
  "requiresScholarReferral": true or false (true when the matter needs a certified scholar or mufti, e.g. divorce, inheritance division, complex financial rulings),
  "clarifyingQuestion": "exactly one targeted question, in the user's language" or null,
  "confidence": "high" | "medium" | "low",
  "language": "the user question's language as an English name, e.g. 'English', 'Arabic', 'Bengali', 'Urdu', 'French', 'Indonesian'",
  "scriptureHeading": "" if the language is English (the app fills in English labels), otherwise "heading for the scripture references, in the user's language (English: 'Reference')",
  "clarifyingLabel": "" if English, otherwise "short bold lead-in for the clarifying question ending with a colon, in the user's language (English: 'To sharpen this guidance:')",
  "referencesHeading": "" if English, otherwise "heading for the list of library references, in the user's language (English: 'References from the IQRA library')",
  "hadithIntro": "" if English, otherwise "the words 'reported that the Prophet (ﷺ) said' in the user's language, placed after a narrator's name",
  "scholarReferralNote": "" if English, otherwise "one sentence telling the user to consult a certified scholar for a formal ruling, in the user's language (English: 'This matter warrants a certified scholar's review for a formal ruling. IQRA.LIVE provides principles, not Fatwas.')"
}`;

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

// The knowledge base and training Q&As are in English, so a Bengali or Arabic
// question can't match them word for word. For questions written in a
// non-Latin script, a quick call to the smallest model turns the question into
// English search keywords (~$0.0005 per question). Any failure or a slow reply
// falls back to searching the original wording.
export const SEARCH_TERMS_MODEL = "claude-haiku-4-5";
const SEARCH_TERMS_TIMEOUT_MS = 8000;
const NON_LATIN_LETTER = /(?=\p{L})\P{Script=Latin}/u;

export function needsEnglishSearchTerms(text: string): boolean {
  return NON_LATIN_LETTER.test(text);
}

export async function englishSearchTerms(prompt: string, signal?: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(SEARCH_TERMS_TIMEOUT_MS);
  try {
    const message = await anthropic.messages.create(
      {
        model: SEARCH_TERMS_MODEL,
        max_tokens: 150,
        system:
          "You turn a question about Islam into English search keywords for an English-language library of Islamic texts. " +
          "Output 5 to 12 English keywords on one line, separated by spaces. Include the standard English words and the common " +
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
    const { input_tokens, output_tokens } = message.usage ?? {};
    // Server log only; token counts for cost tracking, not the user's words.
    logger.info({ model: message.model, input_tokens, output_tokens }, `English search terms with ${message.model}`);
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

/** Searches the library for more excerpts, leaving out those the model already has. */
export type LibrarySearch = (queries: string[]) => Promise<RetrievedChunk[]>;

const SEARCH_TOOL: Anthropic.Tool = {
  name: "search_library",
  description:
    "Search the IQRA library once more for passages the excerpts don't cover. Give up to 3 short keyword queries " +
    "(English keywords, transliterated terms, or the Arabic words of a verse or hadith). Call at most once.",
  input_schema: {
    type: "object",
    properties: { queries: { type: "array", items: { type: "string" }, maxItems: 3 } },
    required: ["queries"],
  },
};
const MAX_SEARCH_QUERIES = 3;

type FirstReply = { kind: "search"; message: Anthropic.Message } | { kind: "answer"; result: LlmChatResult };

/**
 * Answers from the excerpts given. When `search` is passed, the model may search
 * the library once more (one round, to keep answers quick) before answering;
 * the extra excerpts are numbered after the first ones and returned with them,
 * so citations of either can be resolved.
 */
export async function generateLlmChatResponse(
  prompt: string,
  chunks: RetrievedChunk[],
  options: { search?: LibrarySearch; signal?: AbortSignal; tier?: ModelTier; attachment?: ChatAttachment; voice?: boolean } = {},
): Promise<{ result: LlmChatResult; chunks: RetrievedChunk[] }> {
  const { search, signal, tier = "sonnet", attachment, voice } = options;
  // The system prompt is identical on every question, so it is cached: later
  // questions read it at a tenth of the input price.
  const base = {
    max_tokens: 8192,
    system: [{ type: "text" as const, text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" as const } }],
    ...(search ? { tools: [SEARCH_TOOL] } : {}),
  };
  // When the model may search again, the question and its excerpts are cached
  // too: the second call re-sends them, and reads them at a tenth of the price.
  const text = buildUserContent(prompt, chunks, attachment?.name, voice);
  // An attached file comes first and is cached, so a follow-up question about the
  // same file within 5 minutes reads it at a tenth of the price.
  const fileBlocks: Anthropic.ContentBlockParam[] = attachment
    ? [{ ...attachment.block, cache_control: { type: "ephemeral" } } as Anthropic.ContentBlockParam]
    : [];
  const question: Anthropic.MessageParam = {
    role: "user",
    content:
      search || attachment
        ? [...fileBlocks, { type: "text", text, ...(search ? { cache_control: { type: "ephemeral" as const } } : {}) }]
        : text,
  };

  const first = await createChatMessage<FirstReply>(
    { ...base, messages: [question] },
    signal,
    (message) =>
      message.stop_reason === "tool_use" ? { kind: "search", message } : { kind: "answer", result: readChatResult(message) },
    tier,
  );
  if (first.kind === "answer") return { result: first.result, chunks };
  if (!search) throw new Error("Claude asked to search, but searching isn't available.");

  const calls = first.message.content.filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
  const queries = calls
    .flatMap((call) => {
      const value = (call.input as { queries?: unknown } | null)?.queries;
      return Array.isArray(value) ? value : [];
    })
    .filter((query): query is string => typeof query === "string" && query.trim().length > 0)
    .slice(0, MAX_SEARCH_QUERIES);
  const found = queries.length > 0 ? await search(queries) : [];
  const allChunks = [...chunks, ...found];
  logger.info({ queries: queries.length, excerpts: found.length }, "Searched the library again");

  const results: Anthropic.ToolResultBlockParam[] = calls.map((call, i) => ({
    type: "tool_result",
    tool_use_id: call.id,
    content:
      i > 0
        ? "See the first search result."
        : found.length > 0
          ? `KNOWLEDGE BASE EXCERPTS (more):\n${formatExcerpts(found, chunks.length + 1)}`
          : "No further passages found. Answer from the excerpts you have.",
  }));
  try {
    const result = await createChatMessage(
      {
        ...base,
        tool_choice: { type: "none" },
        messages: [
          question,
          { role: "assistant", content: first.message.content as Anthropic.ContentBlockParam[] },
          // After a search, models sometimes answered in prose instead of the JSON,
          // and the question failed. The reminder sits after the results.
          { role: "user", content: [...results, { type: "text", text: FINAL_REPLY_REMINDER }] },
        ],
      },
      signal,
      readChatResult,
      tier,
    );
    return { result, chunks: allChunks };
  } catch (error) {
    if (signal?.aborted || !(error instanceof UnusableReplyError)) throw error;
    // Still no usable reply: answer once more in a single call, without the tool,
    // from every excerpt found, rather than fail the question.
    logger.warn({ err: error.message }, "No usable reply after searching; answering again without the tool");
    const { search: _search, ...plain } = options;
    return generateLlmChatResponse(prompt, allChunks, plain);
  }
}

const FINAL_REPLY_REMINDER =
  "Now give your final reply: ONLY the JSON object described in the system prompt, with no text before or after it.";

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
