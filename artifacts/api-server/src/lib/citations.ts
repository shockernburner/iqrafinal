import type { RetrievedChunk } from "./retrieval";

/** pdf-parse writes this at the end of every page, and it is kept in the indexed text. */
const PAGE_MARKER = /\s*-- (\d+) of (\d+) --\s*/g;

export function cleanTitle(title: string): string {
  return title.replace(/[_*[\]`<>]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The chunk's text without page markers, and the PDF page(s) it covers when known. */
export function readExcerpt(chunk: RetrievedChunk): { text: string; pages: string | null } {
  const markers = [...chunk.text.matchAll(PAGE_MARKER)];
  const text = chunk.text.replace(PAGE_MARKER, "\n").trim();
  if (markers.length === 0) return { text, pages: chunk.pageNumber > 1 ? `p. ${chunk.pageNumber}` : null };
  const last = markers[markers.length - 1]!;
  const textAfterLast = chunk.text.slice(last.index + last[0].length).trim().length > 0;
  const textBeforeFirst = chunk.text.slice(0, markers[0]!.index).trim().length > 0;
  const total = Number(last[2]);
  const from = Number(markers[0]![1]) + (textBeforeFirst ? 0 : 1);
  const to = Math.min(total, Number(last[1]) + (textAfterLast ? 1 : 0));
  return { text, pages: to > from ? `pp. ${from}–${to}` : `p. ${Math.min(from, total)}` };
}

export type Reference = { title: string; pages: string | null };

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
    const reference = { title: cleanTitle(chunk.documentTitle), pages: readExcerpt(chunk).pages };
    let index = references.findIndex((r) => r.title === reference.title && r.pages === reference.pages);
    if (index === -1) index = references.push(reference) - 1;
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
  return pages ? `${title}, ${pages}` : title;
}
