// The Board's mandatory greeting: the Arabic, the transliteration and the
// meaning, each on its own line (a backslash ends a line in Markdown).
export const CANONICAL_BASMALA =
  "بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\n\nBismillahirrahmanirrahim\\\nIn the name of Allah, the Most Gracious, the Most Merciful";

export const COMPARATIVE_RELIGION_REFUSAL =
  "I am dedicated to exploring and guiding you through Islamic principles, lifestyle, and ethics. I cannot provide information or comparisons regarding other faith traditions.";

const scholarReferralPattern =
  /\b(divorce|talaq|inheritance|mirath|estate|criminal|medical|diagnosis|fatwa|court|judge|custody|complex finance|derivative|bankruptcy)\b/i;

const prohibitedMechanismPattern = /\b(loophole|workaround|hide interest|avoid detection|fake invoice|deceptive|riba loophole)\b/i;

export type PolicyAssessment = {
  requiresScholarReferral: boolean;
  prohibitsWorkaround: boolean;
};

export function assessIqraPolicy(prompt: string): PolicyAssessment {
  return {
    requiresScholarReferral: scholarReferralPattern.test(prompt),
    prohibitsWorkaround: prohibitedMechanismPattern.test(prompt),
  };
}
