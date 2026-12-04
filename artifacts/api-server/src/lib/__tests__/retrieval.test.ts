import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@workspace/db", () => ({ pool: { query } }));

import { extractKeywords } from "../retrieval.js";

type Row = { id: string; document_id: string; title: string; section_heading: null; page_number: number; text: string; rank: number };
const row = (id: string, document_id = `doc-${id}`): Row => ({
  id, document_id, title: `Doc ${id}`, section_heading: null, page_number: 1, text: `text ${id}`, rank: 0.5,
});

// Word statistics as Postgres would report them, and the chunks each search returns.
let common: Record<string, number> = {};
let counts: Record<string, number> = {};
let results: Row[][] = [];
const searches: string[] = [];

beforeEach(() => {
  common = {};
  counts = {};
  results = [];
  searches.length = 0;
  query.mockReset();
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("pg_stats")) return { rows: Object.entries(common).map(([word, share]) => ({ word, share })) };
    if (sql.includes("AS t(term)")) {
      return { rows: (params[0] as string[]).map((term) => ({ term, chunks: String(counts[term] ?? 10) })) };
    }
    searches.push(params[0] as string);
    return { rows: results.shift() ?? [] };
  });
});

describe("extractKeywords", () => {
  it("keeps meaningful words, drops stopwords and short words, de-duplicates", () => {
    expect(extractKeywords("What are the rights of neighbors? Rights matter!")).toEqual(["rights", "neighbors", "matter"]);
  });

  it("strips tsquery operators so user text can't break the query", () => {
    expect(extractKeywords("anger & (patience) | !envy <sabr>")).toEqual(["anger", "patience", "envy", "sabr"]);
  });

  it("skips Bengali filler words so the key terms keep their places", () => {
    const q = "মৃত্যুর পর থেকে কিয়ামত, পুনরুত্থান ও চূড়ান্ত বিচার পর্যন্ত মানুষের আত্মা, চেতনা এবং পরিচয়ের অবস্থা কী থাকে? বারযাখে মানুষ কীভাবে অস্তিত্ব বজায় রাখে?";
    const keywords = extractKeywords(q);
    for (const filler of ["থেকে", "পর্যন্ত", "এবং", "থাকে", "কীভাবে"]) expect(keywords).not.toContain(filler.normalize("NFC"));
    expect(keywords).toContain("বারযাখে"); // was cut by the 12-keyword cap before fillers were skipped
    expect(keywords).toHaveLength(12);
  });

  it("matches both Unicode forms of Bengali letters such as য় (normalised like the indexer)", () => {
    const precomposed = "\u0995\u09BF\u09DF\u09BE\u09AE\u09A4"; // কিয়ামত typed with the single য় character
    const decomposed = "\u0995\u09BF\u09AF\u09BC\u09BE\u09AE\u09A4"; // য + nukta, as stored after NFC
    expect(extractKeywords(precomposed)).toEqual([decomposed]);
    expect(extractKeywords(decomposed)).toEqual([decomposed]);
  });

  it("keeps Arabic and Bengali words and caps at 12 keywords", () => {
    expect(extractKeywords("الصبر والشكر")).toEqual(["الصبر", "والشكر"]);
    expect(extractKeywords("প্রতিবেশীর অধিকার")).toEqual(["প্রতিবেশীর", "অধিকার"]);
    expect(extractKeywords("الصَّبْرُ مِفْتَاحُ الْفَرَجِ")).toEqual(["الصَّبْرُ", "مِفْتَاحُ", "الْفَرَجِ"]);
    expect(extractKeywords(Array.from({ length: 20 }, (_, i) => `word${i}x`).join(" "))).toHaveLength(12);
  });
});

describe("searchKnowledgeChunks", () => {
  // Fresh module per test: word statistics are remembered for an hour.
  const search = async (q: string | string[], limit: number) => {
    vi.resetModules();
    return (await import("../retrieval.js")).searchKnowledgeChunks(q, limit);
  };

  it("stops after the all-words search when that fills the results", async () => {
    results = [[1, 2, 3].map((n) => row(`a${n}`))];
    expect(await search("sabr gratitude", 3)).toHaveLength(3);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toContain(" & ");
  });

  it("loosens the search around the rarest words, not the common ones", async () => {
    common = { allah: 0.75, people: 0.4 };
    counts = { "(loan | loans)": 5 };
    await search("does allah allow people a loan", 6);
    expect(searches.at(-1)).toBe("(loan | loans)");
  });

  it("drops words the library never uses, so a typo doesn't empty the results", async () => {
    counts = { "(mortgagge | mortgagges)": 0 };
    await search("mortgagge rules", 6);
    expect(searches).toEqual(["(rules | rule)"]);
  });

  it("finds other spellings of the same term", async () => {
    await search("zakah", 6);
    expect(searches[0]).toContain("zakat");
  });

  it("takes at most three chunks per document and skips repeated text", async () => {
    const copy = { ...row("copy"), text: "text b1" };
    results = [[row("a1", "A"), row("a2", "A"), row("a3", "A"), row("a4", "A"), row("b1", "B"), copy]];
    expect((await search("patience", 6)).map((r) => r.text)).toEqual(["text a1", "text a2", "text a3", "text b1"]);
  });

  it("fills remaining places from the next query", async () => {
    results = [[row("e1")], [row("b1")]];
    const found = await search(["barzakh", "বারযাখ"], 6);
    expect(found.map((r) => r.text)).toEqual(["text e1", "text b1"]);
  });

  it("skips the database when there are no meaningful keywords", async () => {
    expect(await search("what is it?", 6)).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
});
