import quranText from "quran-json/dist/quran.json";
import type { RetrievedChunk } from "./retrieval";

/** A Qur'an verse or Hadith shown under the answer's "Reference" heading. */
export type ScriptureItem =
  | {
      kind: "quran";
      surah: number;
      ayahFrom: number;
      ayahTo: number;
      arabic: string;
      translation: string;
      /** One sentence on how the verse applies to the question. */
      explanation: string;
    }
  | { kind: "hadith"; narrator: string; collection: string; number: string; arabic: string; translation: string };

/** Verses in each surah, 1–114 (6,236 in all). */
export const AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77,
  227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55,
  78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36,
  25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const int = (value: unknown): number => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) ? n : 0;
};

/** Reads the model's "scripture" field. Malformed items are left out. */
export function parseScripture(value: unknown): ScriptureItem[] {
  if (!Array.isArray(value)) return [];
  const items: ScriptureItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const translation = str(item.translation);
    const arabic = str(item.arabic);
    if (item.kind === "quran") {
      const surah = int(item.surah);
      const ayahFrom = int(item.ayahFrom);
      const ayahTo = int(item.ayahTo) || ayahFrom;
      items.push({ kind: "quran", surah, ayahFrom, ayahTo, arabic, translation, explanation: str(item.explanation) });
    } else if (item.kind === "hadith") {
      const number = typeof item.number === "number" ? String(item.number) : str(item.number);
      items.push({ kind: "hadith", narrator: str(item.narrator), collection: str(item.collection), number, arabic, translation });
    }
  }
  return items;
}

/**
 * Arabic reduced to its letters, so text from a PDF matches the same words typed
 * with or without vowel marks: compatibility forms (PDF presentation forms) to
 * plain letters, alef and ya variants unified, everything else removed.
 */
export function arabicLetters(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[آأإٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[^ء-غف-ي]/g, "");
}

/** Shorter Arabic than this could match a library excerpt by chance. */
const MIN_ARABIC_LETTERS = 10;

function verseExists(surah: number, from: number, to: number): boolean {
  const count = AYAH_COUNTS[surah - 1];
  return count !== undefined && from >= 1 && to >= from && to <= count;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicNumber = (n: number) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]!);

/**
 * The verses' Uthmani text, each followed by its verse-end mark, e.g. "… ﴿١٨٧﴾".
 * The text is the King Fahd Complex's, from the quran-json package (CC BY 4.0,
 * via the Noble Qur'an Encyclopedia), never the model's.
 */
export function quranArabic(surah: number, from: number, to: number): string {
  const verses = quranText[surah - 1]?.verses ?? [];
  return verses
    .filter((verse) => verse.id >= from && verse.id <= to)
    .map((verse) => `${verse.text} ﴿${arabicNumber(verse.id)}﴾`)
    .join(" ");
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The model's own doubts about a quote's wording, such as "(should be checked
 * against the original text)". A quote it isn't sure of isn't shown at all.
 */
const WORDING_DOUBT =
  /\b(?:should|must|needs? to|to) be (?:checked|verified|confirmed)\b|\b(?:check|verify) (?:it |this |the wording )?against\b|\bparaphras|\bapproximate (?:wording|translation)\b|\b(?:exact|original) wording\b/i;

/**
 * The Prophet's words alone: the app writes "Narrator reported that the Prophet
 * (ﷺ) said:" itself, so the same line at the start of the model's translation
 * is taken off, e.g. "Abu Hurairah reported that the Prophet (ﷺ) said: …".
 */
export function hadithWords(translation: string, narrator: string): string {
  const intros = [
    narrator ? new RegExp(`^${escapeRegExp(narrator)}[^:"“]{0,80}:\\s*`, "iu") : null,
    /^narrated (?:by )?[^:"“]{1,60}:\s*/i,
    /^[^:"“]{0,60}\b(?:narrated|reported)\b[^:"“]{0,60}\bsaid\s*:\s*/i,
    /^the (?:prophet|messenger of allah)\b[^:"“]{0,30}\bsaid\s*:\s*/i,
  ];
  let text = translation.trim();
  for (const intro of intros) if (intro) text = text.replace(intro, "");
  return text;
}

/**
 * Keeps the references that can be trusted:
 * - A Qur'an verse's Arabic always comes from the bundled Qur'an text.
 * - A Hadith's Arabic is kept only when the same text is in one of the library
 *   excerpts the answer was given; otherwise only the translation and citation are shown.
 * - A Hadith's translation is the Prophet's words alone, without the narrator line.
 * - A Qur'an verse that doesn't exist, a Hadith without its narrator or
 *   collection, or a Hadith whose wording the model itself doubts, is left out.
 */
export function verifyScripture(items: ScriptureItem[], chunks: RetrievedChunk[]): ScriptureItem[] {
  let library: string | null = null;
  const inLibrary = (arabic: string) => {
    const letters = arabicLetters(arabic);
    if (letters.length < MIN_ARABIC_LETTERS) return false;
    library ??= chunks.map((chunk) => arabicLetters(chunk.text)).join("|");
    return library.includes(letters);
  };
  return items
    .filter((item) =>
      item.kind === "quran"
        ? verseExists(item.surah, item.ayahFrom, item.ayahTo)
        : item.narrator.length > 0 && item.collection.length > 0 && !WORDING_DOUBT.test(item.translation),
    )
    .map((item) => {
      if (item.kind === "quran") return { ...item, arabic: quranArabic(item.surah, item.ayahFrom, item.ayahTo) };
      const translation = hadithWords(item.translation, item.narrator);
      return { ...item, translation, arabic: item.arabic && !inLibrary(item.arabic) ? "" : item.arabic };
    })
    .filter((item) => item.arabic || item.translation);
}

export function scriptureCitation(item: ScriptureItem): string {
  if (item.kind === "quran") {
    const ayahs = item.ayahTo > item.ayahFrom ? `${item.ayahFrom}–${item.ayahTo}` : `${item.ayahFrom}`;
    return `Qur'an ${item.surah}:${ayahs}`;
  }
  return `${item.narrator}, ${item.collection}${item.number ? ` ${item.number}` : ""}`;
}

export const DEFAULT_HADITH_INTRO = "reported that the Prophet (ﷺ) said";

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();
const unquoted = (text: string) => oneLine(text).replace(/^["“”']+|["“”']+$/g, "");

/**
 * Markdown for one reference, as the Board's answer structure lays it out:
 * - Qur'an: the Arabic, the translation with the verse in bold, then how it applies.
 * - Hadith: the Arabic when the library has it, then "**Narrator reported that the
 *   Prophet (ﷺ) said:** *"translation"* (**Collection number**)".
 */
export function formatScripture(item: ScriptureItem, hadithIntro = DEFAULT_HADITH_INTRO): string {
  const paragraphs: string[] = [];
  if (item.arabic) paragraphs.push(oneLine(item.arabic));
  if (item.kind === "quran") {
    const translation = item.translation ? `"${unquoted(item.translation)}" ` : "";
    paragraphs.push(`${translation}(**${scriptureCitation(item)}**)`);
    if (item.explanation) paragraphs.push(oneLine(item.explanation));
  } else {
    const source = `${item.collection}${item.number ? ` ${item.number}` : ""}`;
    const quote = item.translation ? ` *"${unquoted(item.translation)}"*` : "";
    paragraphs.push(`**${item.narrator} ${hadithIntro}:**${quote} (**${source}**)`);
  }
  return paragraphs.map((paragraph) => `> ${paragraph}`).join("\n>\n");
}
