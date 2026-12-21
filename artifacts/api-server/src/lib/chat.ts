import { assessIqraPolicy, COMPARATIVE_RELIGION_REFUSAL } from "./iqra-policy";
import { formatBasmala } from "./iqra-response";
import { estimateTokens, fitExcerpts, formatReference, resolveCitations, type Reference } from "./citations";
import { logger } from "./logger";
import { extractKeywords, searchKnowledgeChunks } from "./retrieval";
import { formatScripture, scriptureCitation, verifyScripture, type ScriptureItem } from "./scripture";
import {
  englishSearchTerms,
  generateLlmChatResponse,
  localizeMessage,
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

// Library chunks fetched for a question, best first. They are then cut to the
// part that matches the search and kept within EXCERPT_TOKENS in all, which
// leaves room for 6 to 8 sources in a prompt of about 4k tokens.
const EXCERPTS = 10;
const EXCERPT_TOKENS = 2500;
const EXCERPT_CHARS = 1200;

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

  // Every question is searched with English keywords from a small model first
  // (the library is mostly in English and the answer call doesn't search
  // again); the original wording fills any places left (e.g. from Bengali books).
  const startedAt = Date.now();
  const searchTerms = await englishSearchTerms(prompt, signal);
  const searchStartedAt = Date.now();
  const found = await searchKnowledgeChunks(searchTerms ? [searchTerms, prompt] : prompt, EXCERPTS);
  const keywords = extractKeywords(`${searchTerms ?? ""} ${prompt}`);
  const excerpts = fitExcerpts(found, keywords, { budgetTokens: EXCERPT_TOKENS, maxChars: EXCERPT_CHARS });

  const answerStartedAt = Date.now();
  const { result: llm, chunks } = await generateLlmChatResponse(prompt, excerpts, { signal, tier, attachment, voice });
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
      found: found.length,
      excerpts: chunks.length,
      excerptTokens: chunks.reduce((sum, chunk) => sum + estimateTokens(chunk.text), 0),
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
