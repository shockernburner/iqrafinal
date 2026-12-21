import type { RetrievedChunk } from "./retrieval";

/** pdf-parse writes this at the end of every page, and it is kept in the indexed text. */
const PAGE_MARKER = /\s*-- (\d+) of (\d+) --\s*/g;

export function cleanTitle(title: string): string {
  return title.replace(/[_*[\]`<>]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The PDF pages a chunk covers, from its page markers, and the PDF's page count. */
function excerptPages(chunk: RetrievedChunk): { from: number; to: number; total: number } | null {
  const markers = [...chunk.text.matchAll(PAGE_MARKER)];
  if (markers.length === 0) return null;
  const last = markers[markers.length - 1]!;
  const textAfterLast = chunk.text.slice(last.index + last[0].length).trim().length > 0;
  const textBeforeFirst = chunk.text.slice(0, markers[0]!.index).trim().length > 0;
  const total = Number(last[2]);
  const from = Number(markers[0]![1]) + (textBeforeFirst ? 0 : 1);
  const to = Math.min(total, Number(last[1]) + (textAfterLast ? 1 : 0));
  return { from: Math.min(from, total), to: Math.max(to, Math.min(from, total)), total };
}

function formatPages(from: number, to: number): string {
  return to > from ? `pp. ${from}–${to}` : `p. ${from}`;
}

/** The chunk's text without page markers, and the PDF page(s) it covers when known. */
export function readExcerpt(chunk: RetrievedChunk): { text: string; pages: string | null } {
  const text = chunk.text.replace(PAGE_MARKER, "\n").trim();
  const pages = excerptPages(chunk);
  if (!pages) return { text, pages: chunk.pageNumber > 1 ? `p. ${chunk.pageNumber}` : null };
  return { text, pages: formatPages(pages.from, pages.to) };
}

// Large books were split into parts before upload, named like "Book-0013-0018"
// or "Book-Volume-1-199-204". From "-Vol"/"-Volume" on, or a final run of
// hyphenated numbers, is the part's label, not the book's name.
const PART_LABEL = /\s*-\s*(?:vol(?:ume)?(?![a-z]).*|\d+(?:\s*-\s*\d+)*\s*)$/i;

/** The book a document belongs to, with any part label removed. */
export function bookTitle(title: string): string {
  const cleaned = cleanTitle(title);
  return cleaned.replace(PART_LABEL, "").trim() || cleaned;
}

// A part's name ends in the book pages it holds: "Book-0013-0018" is pages
// 13–18, "Book-Volume-1-199-204" is pages 199–204 of volume 1.
const PART_RANGE = /-\s*(?:vol(?:ume)?\s*-?\s*(\d+)\s*-\s*)?(\d+)\s*-\s*(\d+)\s*$/i;

/**
 * The book pages a chunk of a part covers, e.g. "Vol. 1, pp. 201–202". Null
 * unless the part's page count matches the range in its name, so a page that
 * might be wrong is never shown.
 */
export function partPages(chunk: RetrievedChunk): string | null {
  const range = cleanTitle(chunk.documentTitle).match(PART_RANGE);
  const pages = excerptPages(chunk);
  if (!range || !pages) return null;
  const start = Number(range[2]);
  const end = Number(range[3]);
  if (end - start + 1 !== pages.total) return null;
  const volume = range[1] ? `Vol. ${Number(range[1])}, ` : "";
  return volume + formatPages(start + pages.from - 1, start + pages.to - 1);
}

/** One book in the reference list, with the pages cited when they are known. */
export type Reference = { title: string; pages: string[] };

const CITATION = /\s*\[(\d+(?:\s*,\s*\d+)*)\]/g;

/**
 * Turns the model's excerpt numbers ("[7]") into references numbered in reading
 * order. The titles and pages come from the library itself, and a number that
 * matches no excerpt is removed, so a reference can't be made up.
 */
export function resolveCitations(texts: string[], chunks: RetrievedChunk[]): { texts: string[]; references: Reference[] } {
  const references: Reference[] = [];
  const numberFor = (excerpt: number): number | null => {
    const chunk = chunks[excerpt - 1];
    if (!chunk) return null;
    const title = bookTitle(chunk.documentTitle);
    // A part's own page numbers count from the start of the part, not the book.
    const isPart = title !== cleanTitle(chunk.documentTitle);
    const pages = isPart ? partPages(chunk) : readExcerpt(chunk).pages;
    let index = references.findIndex((r) => r.title === title);
    if (index === -1) index = references.push({ title, pages: [] }) - 1;
    if (pages && !references[index]!.pages.includes(pages)) references[index]!.pages.push(pages);
    return index + 1;
  };
  const resolved = texts.map((text) =>
    text.replace(CITATION, (_match, list: string) => {
      const numbers = list.split(",").map((n) => numberFor(Number(n))).filter((n): n is number => n !== null);
      return numbers.length > 0 ? ` ${[...new Set(numbers)].map((n) => `[${n}]`).join("")}` : "";
    }),
  );
  return { texts: resolved, references };
}

export function formatReference({ title, pages }: Reference): string {
  return pages.length > 0 ? `${title}, ${pages.join("; ")}` : title;
}

/**
 * Rough token count, for keeping the prompt small: about 4 characters a token
 * for English, and about 2 for Arabic, Bengali and other scripts, which split
 * into more tokens.
 */
export function estimateTokens(text: string): number {
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return Math.ceil(ascii / 4 + (text.length - ascii) / 2);
}

/**
 * The part of a chunk, at most `maxChars` long, that holds the most search
 * keywords. The page markers just before and after it are kept, so readExcerpt
 * and partPages still find the pages of the part that was kept.
 */
export function trimExcerpt(chunk: RetrievedChunk, keywords: string[], maxChars: number): RetrievedChunk {
  const text = chunk.text;
  if (text.length <= maxChars) return chunk;
  const lower = text.normalize("NFC").toLowerCase();
  const hits: number[] = [];
  for (const keyword of keywords) {
    for (let at = lower.indexOf(keyword); at !== -1; at = lower.indexOf(keyword, at + keyword.length)) hits.push(at);
  }
  hits.sort((a, b) => a - b);
  // The window start with the most keyword hits in [start, start + maxChars).
  let start = 0;
  let best = -1;
  for (let i = 0, j = 0; i < hits.length; i++) {
    while (j < hits.length && hits[j]! < hits[i]! + maxChars) j++;
    if (j - i > best) {
      best = j - i;
      start = hits[i]!;
    }
  }
  // Begin a little before the first hit, at a word boundary, and stay inside the text.
  start = Math.max(0, Math.min(start - Math.floor(maxChars / 8), text.length - maxChars));
  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space !== -1 && space - start < 40) start = space + 1;
  }
  const end = Math.min(text.length, start + maxChars);
  const markers = [...text.matchAll(PAGE_MARKER)];
  const before = markers.filter((m) => m.index + m[0].length <= start).at(-1);
  const after = markers.find((m) => m.index >= end);
  const window = text.slice(start, end).trim();
  const trimmed = `${before ? before[0] : ""}${start > 0 ? "… " : ""}${window}${end < text.length ? " …" : ""}${after ? after[0] : ""}`;
  return { ...chunk, text: trimmed };
}

/**
 * Trims the excerpts, best first, to fit `budgetTokens` in all. Every excerpt
 * kept is cut to the part that matches the search, so more sources fit.
 */
export function fitExcerpts(
  chunks: RetrievedChunk[],
  keywords: string[],
  options: { budgetTokens: number; maxChars: number; minTokens?: number },
): RetrievedChunk[] {
  const { budgetTokens, maxChars, minTokens = 120 } = options;
  const kept: RetrievedChunk[] = [];
  let used = 0;
  for (const chunk of chunks) {
    const left = budgetTokens - used;
    if (left < minTokens) break;
    let trimmed = trimExcerpt(chunk, keywords, maxChars);
    let tokens = estimateTokens(trimmed.text);
    if (tokens > left) {
      trimmed = trimExcerpt(chunk, keywords, Math.floor((maxChars * left) / tokens));
      tokens = estimateTokens(trimmed.text);
      if (tokens > left) continue;
    }
    kept.push(trimmed);
    used += tokens;
  }
  return kept;
}
