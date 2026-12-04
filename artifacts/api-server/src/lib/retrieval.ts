import { pool } from "@workspace/db";

export type RetrievedChunk = {
  documentTitle: string;
  sectionHeading: string | null;
  pageNumber: number;
  text: string;
  rank: number;
};

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "did", "do",
  "does", "for", "from", "had", "has", "have", "how", "i", "if", "in", "is",
  "it", "its", "may", "me", "my", "no", "not", "of", "on", "or", "our",
  "should", "so", "than", "that", "the", "their", "them", "then", "there",
  "these", "they", "this", "to", "us", "was", "we", "were", "what", "when",
  "where", "which", "who", "why", "will", "with", "would", "you", "your",
  "about", "into", "over", "under", "between", "during", "please", "tell",
  // Bengali filler words (question words, conjunctions, common verbs/postpositions).
  "এবং", "থেকে", "পর্যন্ত", "কীভাবে", "কিভাবে", "কেন", "কোন", "কোনো", "কারা", "যারা", "যেটা", "যেমন",
  "এটা", "এটি", "সেটা", "সেটি", "এই", "সেই", "ওই", "তার", "তাদের", "তাকে", "আমার", "আমাদের", "আমরা",
  "আপনি", "আপনার", "তুমি", "তোমার", "হয়", "হবে", "হয়ে", "ছিল", "আছে", "নেই", "থাকে", "থাকবে",
  "করে", "করা", "করতে", "করবে", "জন্য", "সাথে", "সঙ্গে", "মধ্যে", "উপর", "নিয়ে", "অথবা", "কিন্তু",
  "তবে", "যদি", "তাহলে", "একটি", "দয়া", "বলুন", "বলবেন", "সম্পর্কে", "বিষয়ে",
  // Arabic filler words.
  "في", "من", "على", "إلى", "الى", "عن", "ماذا", "كيف", "لماذا", "متى", "أين", "هذا", "هذه", "ذلك", "تلك",
  "التي", "الذي", "الذين", "كان", "كانت", "يكون", "مع", "بين", "عند", "حول", "أو", "لكن", "إذا",
].map((word) => word.normalize("NFC")));

// The search_vector column uses the 'simple' text search config (no stemming,
// no stopword removal), so a websearch/plainto query over a full natural-language
// question — which ANDs every token, stopwords included — almost never matches.
// Instead we extract the meaningful keywords ourselves. Combining marks (\p{M}:
// Bengali vowel signs and virama, Arabic harakat) count as part of a word, as they
// do in Postgres's tokenizer; without them every Bengali word fell apart.
export function extractKeywords(query: string): string[] {
  // NFC, as the indexer does: some Bengali letters (য়, ড়, ঢ়) can be typed
  // in two Unicode forms, and both must match the stored text.
  const tokens = query
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}''-]+/u)
    .map((t) => t.replace(/^[-']+|[-']+$/g, ""))
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map((t) => t.replace(/[':&|!()<>]/g, ""))
    .filter(Boolean);
  return Array.from(new Set(tokens)).slice(0, 12);
}

// Words are matched exactly (no stemming), so also look for the other number
// ("neighbors" / "neighbor") and for common spellings of the same Islamic term.
const SPELLINGS = [
  ["zakat", "zakah", "zakaat"],
  ["salah", "salat", "salaat", "namaz"],
  ["wudu", "wudhu", "ablution"],
  ["sadaqah", "sadaqa", "sadaqat"],
  ["ramadan", "ramadhan", "ramzan"],
  ["hadith", "hadeeth", "ahadith"],
  ["riba", "usury"],
  ["hajj", "haj"],
  ["umrah", "umra"],
  ["neighbor", "neighbour", "neighbors", "neighbours"],
];

function wordForms(word: string): string[] {
  const forms = new Set([word]);
  if (/^[a-z]{4,}$/.test(word)) {
    if (word.endsWith("ies")) forms.add(`${word.slice(0, -3)}y`);
    else if (!word.endsWith("s")) forms.add(`${word}s`);
    else if (!/(ss|us|is)$/.test(word)) forms.add(word.slice(0, -1));
  }
  for (const group of SPELLINGS) if (group.some((w) => forms.has(w))) group.forEach((w) => forms.add(w));
  return [...forms];
}

type ChunkRow = {
  id: string;
  document_id: string;
  title: string;
  section_heading: string | null;
  page_number: number;
  text: string;
  rank: number;
};

const FREQUENCY_TTL_MS = 60 * 60 * 1000;
let commonWords: { loadedAt: number; share: Map<string, number> } | null = null;

/** The share of chunks containing each common word. Postgres already keeps this for its query planner. */
async function loadCommonWords(): Promise<Map<string, number>> {
  if (commonWords && Date.now() - commonWords.loadedAt < FREQUENCY_TTL_MS) return commonWords.share;
  const result = await pool.query<{ word: string; share: number }>(
    `SELECT w.word, w.share
     FROM pg_stats s,
       unnest(s.most_common_elems::text::text[], s.most_common_elem_freqs[1:cardinality(s.most_common_elems::text::text[])])
         AS w(word, share)
     WHERE s.schemaname = current_schema() AND s.tablename = 'document_chunks' AND s.attname = 'search_vector'`,
  );
  commonWords = { loadedAt: Date.now(), share: new Map(result.rows.map((row) => [row.word, Number(row.share)])) };
  return commonWords.share;
}

/**
 * The query's words as tsquery terms, rarest first. Rare words ("loan") say far
 * more about a question than common ones ("Allah"). Words the library never uses are dropped.
 */
async function termsRarestFirst(keywords: string[]): Promise<string[]> {
  const common = await loadCommonWords();
  const terms = new Map<string, number>();
  const uncommon: string[] = [];
  for (const keyword of keywords) {
    const forms = wordForms(keyword);
    const term = forms.length > 1 ? `(${forms.join(" | ")})` : keyword;
    const share = Math.max(...forms.map((form) => common.get(form) ?? 0));
    if (share > 0) terms.set(term, 1 + share); // after every uncommon word
    else uncommon.push(term);
  }
  if (uncommon.length > 0) {
    const counts = await pool.query<{ term: string; chunks: string }>(
      `SELECT t.term, (SELECT count(*) FROM document_chunks c WHERE c.search_vector @@ to_tsquery('simple', t.term)) AS chunks
       FROM unnest($1::text[]) AS t(term)`,
      [uncommon],
    );
    for (const row of counts.rows) {
      const chunks = Number(row.chunks);
      if (chunks > 0) terms.set(row.term, 1 - 1 / (1 + chunks));
    }
  }
  return [...terms].sort((a, b) => a[1] - b[1]).map(([term]) => term);
}

/** "At least `size` of these terms", as a tsquery. */
function atLeast(terms: string[], size: number): string {
  const combos = (from: number, left: number): string[][] =>
    left === 0 ? [[]] : terms.slice(from).flatMap((term, i) => combos(from + i + 1, left - 1).map((rest) => [term, ...rest]));
  return combos(0, size).map((combo) => `(${combo.join(" & ")})`).join(" | ");
}

const KEY_TERMS = 5;

/** Searches from strictest to loosest; each step only runs if more chunks are needed. */
function searchSteps(terms: string[]): string[] {
  const key = terms.slice(0, KEY_TERMS);
  const steps = [terms.join(" & ")];
  for (let size = Math.min(3, key.length); size >= 2; size--) steps.push(atLeast(key, size));
  if (key.length > 0) steps.push(key[0]!);
  return [...new Set(steps)].filter(Boolean);
}

async function runSearch(tsquery: string, limit: number): Promise<ChunkRow[]> {
  const result = await pool.query<ChunkRow>(
    `SELECT c.id, c.document_id, d.title, c.section_heading, c.page_number, c.text,
       ts_rank(c.search_vector, to_tsquery('simple', $1)) AS rank
     FROM document_chunks c
     JOIN documents d ON d.id = c.document_id
     WHERE c.is_active = true
       AND d.status = 'active'
       AND c.search_vector @@ to_tsquery('simple', $1)
     ORDER BY rank DESC
     LIMIT $2`,
    [tsquery, limit],
  );
  return result.rows;
}

const MAX_PER_DOCUMENT = 3;

/**
 * Finds the most relevant chunks: first those containing every keyword, then
 * those containing most of the question's rarest words. Searching on rare words
 * keeps the match set small, so it stays fast on a large knowledge base.
 *
 * At most three chunks come from one document, so answers draw on several
 * sources. Several queries (e.g. English search terms, then the original
 * non-English question) are searched in order, each filling the places left.
 */
export async function searchKnowledgeChunks(query: string | string[], limit = 6): Promise<RetrievedChunk[]> {
  const rows: ChunkRow[] = [];
  const seen = new Set<string>();
  const perDocument = new Map<string, number>();

  search: for (const q of Array.isArray(query) ? query : [query]) {
    const keywords = extractKeywords(q);
    if (keywords.length === 0) continue;
    for (const step of searchSteps(await termsRarestFirst(keywords))) {
      // Ask for extra, since repeats and over-represented documents are skipped.
      for (const row of await runSearch(step, limit * 3)) {
        const fingerprint = row.text.slice(0, 200); // the same book uploaded twice
        const fromDocument = perDocument.get(row.document_id) ?? 0;
        if (seen.has(row.id) || seen.has(fingerprint) || fromDocument >= MAX_PER_DOCUMENT) continue;
        seen.add(row.id).add(fingerprint);
        perDocument.set(row.document_id, fromDocument + 1);
        rows.push(row);
        if (rows.length >= limit) break search;
      }
    }
  }

  return rows.map((row) => ({
    documentTitle: row.title,
    sectionHeading: row.section_heading,
    pageNumber: row.page_number,
    text: row.text,
    rank: Number(row.rank),
  }));
}
