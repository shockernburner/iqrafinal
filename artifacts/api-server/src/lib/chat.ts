import { assessIqraPolicy, COMPARATIVE_RELIGION_REFUSAL } from "./iqra-policy";
import { formatBasmala } from "./iqra-response";
import { formatReference, resolveCitations, type Reference } from "./citations";
import { logger } from "./logger";
import { searchKnowledgeChunks, type RetrievedChunk } from "./retrieval";
import { formatScripture, scriptureCitation, verifyScripture, type ScriptureItem } from "./scripture";
import {
  englishSearchTerms,
  generateLlmChatResponse,
  localizeMessage,
  needsEnglishSearchTerms,
  type ChatAttachment,
  type ModelTier,
} from "./iqra-llm";

export type ChatApiPayload = {
  basmala: string;
  directAnswer: string;
  framework: string[];
  source: string;
  sourceLinks: Array<{ label: string; href: string }>;
  requiresScholarReferral?: boolean;
  clarifyingQuestion?: string | null;
  confidence?: "high" | "medium" | "low";
  /** The direct answer as plain text, for a voice call to read aloud. Not sent to the chat page. */
  spokenText?: string;
};

/** Markdown answer to plain text for speech: no bold marks or citation numbers. */
export function toSpokenText(markdown: string): string {
  return markdown
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Library excerpts given to the model. At Haiku 5.5 prices all of them together
// cost about a tenth of a cent per question.
const EXCERPTS = 14;
// Excerpts per query when the model searches again, and at most this many new ones in all.
const MORE_EXCERPTS_PER_QUERY = 6;
const MORE_EXCERPTS = 12;

const CONFIDENCE_ORDER = { low: 0, medium: 1, high: 2 } as const;

function capConfidence(
  confidence: "high" | "medium" | "low",
  cap: "high" | "medium" | "low",
): "high" | "medium" | "low" {
  return CONFIDENCE_ORDER[confidence] > CONFIDENCE_ORDER[cap] ? cap : confidence;
}

// A sentence ends at . ! ? or the Arabic, Urdu and Bengali stops, after any citation.
const FIRST_SENTENCE = /^(.+?[.!?؟۔।](?:\s*\[\d+\])*)(\s+[\s\S]*)?$/;

/**
 * The Board wants the direct answer's first sentence in bold. The model is asked
 * for it; this bolds the first sentence when the model didn't and the sentence
 * has no bold of its own.
 */
export function boldFirstSentence(answer: string): string {
  const text = answer.trim();
  if (text.startsWith("**")) return text;
  const match = text.match(FIRST_SENTENCE);
  const [first, rest = ""] = match ? [match[1]!, match[2] ?? ""] : [text, ""];
  if (first.includes("**") || first.includes("\n")) return text;
  return `**${first}**${rest}`;
}

function composeDisplayMarkdown(args: {
  basmala: string;
  answer: string;
  framework: string[];
  frameworkHeading: string;
  scripture: ScriptureItem[];
  scriptureHeading: string;
  hadithIntro: string;
  clarifyingQuestion: string | null;
  clarifyingLabel: string;
  requiresScholarReferral: boolean;
  scholarReferralNote: string;
  references: Reference[];
  referencesHeading: string;
}): string {
  const parts: string[] = [args.basmala, "", boldFirstSentence(args.answer)];

  if (args.scripture.length > 0) {
    parts.push("", `**${args.scriptureHeading}**`);
    for (const item of args.scripture) {
      parts.push("", formatScripture(item, args.hadithIntro));
    }
  }

  if (args.framework.length > 0) {
    parts.push("", `**${args.frameworkHeading}**`, "");
    for (const item of args.framework) {
      parts.push(`- ${item}`);
    }
  }

  if (args.clarifyingQuestion) {
    parts.push("", `**${args.clarifyingLabel}** ${args.clarifyingQuestion}`);
  }

  if (args.requiresScholarReferral) {
    parts.push("", `_${args.scholarReferralNote}_`);
  }

  // The Board's structure ends with the library references.
  if (args.references.length > 0) {
    parts.push("", `**${args.referencesHeading}**`, "");
    args.references.forEach((reference, i) => parts.push(`${i + 1}. ${formatReference(reference)}`));
  }

  return parts.join("\n");
}

/** More excerpts for the model's own search queries, leaving out those it already has. */
async function searchMore(queries: string[], given: RetrievedChunk[]): Promise<RetrievedChunk[]> {
  const seen = new Set(given.map((chunk) => chunk.text.slice(0, 200)));
  const found: RetrievedChunk[] = [];
  const results = await Promise.all(queries.map((query) => searchKnowledgeChunks(query, MORE_EXCERPTS_PER_QUERY)));
  for (const chunk of results.flat()) {
    const fingerprint = chunk.text.slice(0, 200);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    found.push(chunk);
    if (found.length >= MORE_EXCERPTS) break;
  }
  return found;
}

/** The Board's mandatory refusal, word for word (translated when the question isn't in English), after the Bismillah. */
async function otherFaithRefusal(prompt: string, language: string, signal?: AbortSignal): Promise<ChatApiPayload> {
  const refusal =
    language === "English" ? COMPARATIVE_RELIGION_REFUSAL : await localizeMessage(prompt, COMPARATIVE_RELIGION_REFUSAL, signal);
  const basmala = formatBasmala();
  return {
    basmala,
    directAnswer: `${basmala}\n\n${refusal}`,
    framework: [],
    source: "IQRA system policy",
    sourceLinks: [],
    requiresScholarReferral: false,
    confidence: "high",
    spokenText: refusal,
  };
}

export async function generateIqraChatResponse(
  prompt: string,
  signal?: AbortSignal,
  tier: ModelTier = "sonnet",
  attachment?: ChatAttachment,
  voice = false,
): Promise<ChatApiPayload> {
  const policy = assessIqraPolicy(prompt);

  // Non-English questions are also searched with English keywords, because the
  // knowledge base is mostly in English. English terms go first; the
  // original wording still fills any remaining places (e.g. from Bengali books).
  const startedAt = Date.now();
  const englishTerms = needsEnglishSearchTerms(prompt) ? await englishSearchTerms(prompt, signal) : null;
  const searchStartedAt = Date.now();
  const firstChunks = await searchKnowledgeChunks(englishTerms ? [englishTerms, prompt] : prompt, EXCERPTS);

  const answerStartedAt = Date.now();
  const { result: llm, chunks } = await generateLlmChatResponse(prompt, firstChunks, {
    search: (queries) => searchMore(queries, firstChunks),
    signal,
    tier,
    attachment,
    voice,
  });
  if (llm.otherFaith) return otherFaithRefusal(prompt, llm.language, signal);

  const { texts, references } = resolveCitations([llm.answer, ...llm.framework], chunks);
  const [answer = "", ...framework] = texts;
  const scripture = verifyScripture(llm.scripture, chunks);

  // Server log only: shows which step is slow when an answer takes long.
  logger.info(
    {
      translateMs: searchStartedAt - startedAt,
      searchMs: answerStartedAt - searchStartedAt,
      answerMs: Date.now() - answerStartedAt,
      excerpts: firstChunks.length,
      moreExcerpts: chunks.length - firstChunks.length,
      references: references.length,
      scripture: scripture.length,
      arabicShown: scripture.filter((item) => item.arabic).length,
    },
    "Answer timing",
  );

  // "High" confidence is shown to users as "Grounded in the IQRA library", so it
  // requires the answer to cite the library.
  const confidence = references.length === 0 ? capConfidence(llm.confidence, "medium") : llm.confidence;

  const basmala = formatBasmala();
  const requiresScholarReferral =
    policy.requiresScholarReferral || policy.prohibitsWorkaround || llm.requiresScholarReferral;

  const titles = [...new Set(references.map((reference) => reference.title))];
  const source =
    titles.length > 0
      ? `Grounded in the IQRA knowledge base: ${titles.join("; ")}`
      : scripture.length > 0
        ? scripture.map(scriptureCitation).join("; ")
        : "Classical Islamic scholarship";
  const sourceLinks = references.map((reference) => ({ label: formatReference(reference), href: "" }));

  return {
    basmala,
    directAnswer: composeDisplayMarkdown({
      basmala,
      answer,
      framework,
      references,
      referencesHeading: llm.referencesHeading,
      frameworkHeading: llm.frameworkHeading,
      scripture,
      scriptureHeading: llm.scriptureHeading,
      hadithIntro: llm.hadithIntro,
      clarifyingQuestion: llm.clarifyingQuestion,
      clarifyingLabel: llm.clarifyingLabel,
      requiresScholarReferral,
      scholarReferralNote: llm.scholarReferralNote,
    }),
    framework,
    source,
    sourceLinks,
    requiresScholarReferral,
    clarifyingQuestion: llm.clarifyingQuestion,
    confidence,
    spokenText: toSpokenText([answer, llm.clarifyingQuestion ?? ""].join(" ")),
  };
}
