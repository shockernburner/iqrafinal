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
