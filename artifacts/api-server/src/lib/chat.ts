import { assessIqraPolicy, COMPARATIVE_RELIGION_REFUSAL } from "./iqra-policy";
import { formatBasmala } from "./iqra-response";
import { formatReference, resolveCitations, type Reference } from "./citations";
import { logger } from "./logger";
import { extractKeywords, searchKnowledgeChunks } from "./retrieval";
import { findRelevantTrainingRecords } from "./training-data";
import { englishSearchTerms, generateLlmChatResponse, localizeMessage, needsEnglishSearchTerms } from "./iqra-llm";

export type ChatApiPayload = {
  basmala: string;
  directAnswer: string;
  framework: string[];
  source: string;
  sourceLinks: Array<{ label: string; href: string }>;
  requiresScholarReferral?: boolean;
  clarifyingQuestion?: string | null;
  confidence?: "high" | "medium" | "low";
};

// Library excerpts given to the model. At Haiku 5.5 prices all of them together
// cost about a tenth of a cent per question.
const EXCERPTS = 14;

const CONFIDENCE_ORDER = { low: 0, medium: 1, high: 2 } as const;

function capConfidence(
  confidence: "high" | "medium" | "low",
  cap: "high" | "medium" | "low",
): "high" | "medium" | "low" {
  return CONFIDENCE_ORDER[confidence] > CONFIDENCE_ORDER[cap] ? cap : confidence;
}

function composeDisplayMarkdown(args: {
  basmala: string;
  answer: string;
  framework: string[];
  frameworkHeading: string;
  sourceQuote: string;
  sourceAttribution: string;
  clarifyingQuestion: string | null;
  clarifyingLabel: string;
  requiresScholarReferral: boolean;
  scholarReferralNote: string;
  references: Reference[];
  referencesHeading: string;
}): string {
  const parts: string[] = [args.basmala, "", args.answer];

  if (args.framework.length > 0) {
    parts.push("", `**${args.frameworkHeading}**`, "");
    for (const item of args.framework) {
      parts.push(`- ${item}`);
    }
  }

  if (args.sourceQuote) {
    parts.push("", `> ${args.sourceQuote}`);
    if (args.sourceAttribution) {
      parts.push(`> — *${args.sourceAttribution}*`);
    }
  }

  if (args.references.length > 0) {
    parts.push("", `**${args.referencesHeading}**`, "");
    args.references.forEach((reference, i) => parts.push(`${i + 1}. ${formatReference(reference)}`));
  }

  if (args.clarifyingQuestion) {
    parts.push("", `**${args.clarifyingLabel}** ${args.clarifyingQuestion}`);
  }

  if (args.requiresScholarReferral) {
    parts.push("", `_${args.scholarReferralNote}_`);
  }

  return parts.join("\n");
}

export async function generateIqraChatResponse(prompt: string, signal?: AbortSignal): Promise<ChatApiPayload> {
  const policy = assessIqraPolicy(prompt);

  if (policy.requiresComparativeReligionRefusal) {
    return {
      basmala: formatBasmala(),
      directAnswer: await localizeMessage(prompt, COMPARATIVE_RELIGION_REFUSAL, signal),
      framework: ["Scope: IQRA only addresses Islamic principles, lifestyle, and ethics"],
      source: "IQRA system policy",
      sourceLinks: [],
      requiresScholarReferral: false,
      confidence: "high",
    };
  }

  // Non-English questions are also searched with English keywords, because the
  // knowledge base and training Q&As are in English. English terms go first; the
  // original wording still fills any remaining places (e.g. from Bengali books).
  const startedAt = Date.now();
  const englishTerms = needsEnglishSearchTerms(prompt) ? await englishSearchTerms(prompt, signal) : null;
  const searchStartedAt = Date.now();
  const [chunks, examples] = await Promise.all([
    searchKnowledgeChunks(englishTerms ? [englishTerms, prompt] : prompt, EXCERPTS),
    findRelevantTrainingRecords(englishTerms ? extractKeywords(englishTerms).join(" or ") : prompt, 3),
  ]);

  const answerStartedAt = Date.now();
  const llm = await generateLlmChatResponse(prompt, chunks, examples, signal);
  const { texts, references } = resolveCitations([llm.answer, ...llm.framework], chunks);
  const [answer = "", ...framework] = texts;

  // Server log only: shows which step is slow when an answer takes long.
  logger.info(
    {
      translateMs: searchStartedAt - startedAt,
      searchMs: answerStartedAt - searchStartedAt,
      answerMs: Date.now() - answerStartedAt,
      excerpts: chunks.length,
      references: references.length,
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
      : llm.sourceAttribution || "Classical Islamic scholarship";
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
      sourceQuote: llm.sourceQuote,
      sourceAttribution: llm.sourceAttribution,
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
  };
}
