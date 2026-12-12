import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchKnowledgeChunks: vi.fn(),
  generateLlmChatResponse: vi.fn(),
  englishSearchTerms: vi.fn(),
}));

vi.mock("../retrieval.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../retrieval.js")>()),
  searchKnowledgeChunks: mocks.searchKnowledgeChunks,
}));
vi.mock("@workspace/db", () => ({ pool: { query: vi.fn() } }));
vi.mock("../logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../iqra-llm.js", async () => {
  const NON_LATIN = /(?=\p{L})\P{Script=Latin}/u;
  return {
    generateLlmChatResponse: mocks.generateLlmChatResponse,
    englishSearchTerms: mocks.englishSearchTerms,
    needsEnglishSearchTerms: (text: string) => NON_LATIN.test(text),
    localizeMessage: vi.fn(),
  };
});

const { generateIqraChatResponse } = await import("../chat.js");

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.searchKnowledgeChunks.mockResolvedValue([]);
  mocks.generateLlmChatResponse.mockImplementation(async (_prompt: string, chunks: unknown[]) => ({
    result: { answer: "উত্তর", framework: [], scripture: [], confidence: "medium", requiresScholarReferral: false },
    chunks,
  }));
});

describe("generateIqraChatResponse search language", () => {
  it("searches a Bengali question with English terms first, then the original wording", async () => {
    mocks.englishSearchTerms.mockResolvedValueOnce("barzakh soul resurrection");
    const q = "বারযাখে মানুষ কীভাবে অস্তিত্ব বজায় রাখে?";
    await generateIqraChatResponse(q).catch(() => undefined);
    expect(mocks.englishSearchTerms).toHaveBeenCalledWith(q, undefined);
    expect(mocks.searchKnowledgeChunks).toHaveBeenCalledWith(["barzakh soul resurrection", q], 14);
  });

  it("falls back to the original wording when English terms aren't available", async () => {
    mocks.englishSearchTerms.mockResolvedValueOnce(null);
    const q = "বারযাখ কী?";
    await generateIqraChatResponse(q).catch(() => undefined);
    expect(mocks.searchKnowledgeChunks).toHaveBeenCalledWith(q, 14);
  });

  it("does not make the extra call for English questions", async () => {
    await generateIqraChatResponse("What are the rights of neighbors?").catch(() => undefined);
    expect(mocks.englishSearchTerms).not.toHaveBeenCalled();
    expect(mocks.searchKnowledgeChunks).toHaveBeenCalledWith("What are the rights of neighbors?", 14);
  });
});

describe("library references", () => {
  const chunk = (documentTitle: string, text: string) => ({ documentTitle, sectionHeading: null, pageNumber: 1, text, rank: 1 });
  const llm = (answer: string, framework: string[] = []) => ({
    answer, framework, scripture: [], confidence: "high", requiresScholarReferral: false, referencesHeading: "References", frameworkHeading: "Framework",
  });
  const answers = (result: ReturnType<typeof llm>) => async (_prompt: string, chunks: unknown[]) => ({ result, chunks });

  it("lists the cited books and pages under the answer", async () => {
    mocks.searchKnowledgeChunks.mockResolvedValue([chunk("Unused", "x"), chunk("Book_of_Loans", "a\n-- 12 of 90 --\nb")]);
    mocks.generateLlmChatResponse.mockImplementation(answers(llm("Repay in full [2].", ["Amanah: keep promises [2]"])));
    const result = await generateIqraChatResponse("Must I repay a loan?");
    expect(result.directAnswer).toContain("Repay in full [1].");
    expect(result.directAnswer).toContain("**References**\n\n1. Book of Loans, pp. 12–13");
    expect(result.directAnswer).not.toContain("Unused");
    expect(result.confidence).toBe("high");
  });

  it("doesn't claim library grounding when nothing is cited", async () => {
    mocks.searchKnowledgeChunks.mockResolvedValue([chunk("Unused", "x")]);
    mocks.generateLlmChatResponse.mockImplementation(answers(llm("General advice.")));
    const result = await generateIqraChatResponse("Must I repay a loan?");
    expect(result.confidence).toBe("medium");
    expect(result.sourceLinks).toEqual([]);
  });
});

describe("answer layout", () => {
  const chunk = (documentTitle: string, text: string) => ({ documentTitle, sectionHeading: null, pageNumber: 1, text, rank: 1 });
  const ARABIC = "لا يزال الناس بخير ما عجلوا الفطر";

  it("shows the answer, then Qur'an and Hadith, then the framework, then library references", async () => {
    const first = [chunk("Riyad as-Salihin", `Sahl reported: ${ARABIC}.\n-- 40 of 300 --\nmore`)];
    const more = chunk("Fiqh us-Sunnah", "Iftar at sunset");
    mocks.searchKnowledgeChunks.mockResolvedValue(first);
    mocks.generateLlmChatResponse.mockImplementation(async (_prompt: string, chunks: unknown[], options: { search: (q: string[]) => Promise<unknown[]> }) => {
      mocks.searchKnowledgeChunks.mockResolvedValueOnce([first[0], more]);
      const found = await options.search(["iftar sunset"]);
      return {
        chunks: [...chunks, ...found],
        result: {
          answer: "Break the fast at sunset [1].",
          framework: ["Hastening Iftar: the Sunnah is to break promptly [2]."],
          frameworkHeading: "Ethical Framework & Principles",
          scripture: [
            { kind: "quran", surah: 2, ayahFrom: 187, ayahTo: 187, arabic: "ثم أتموا الصيام إلى الليل", translation: "Then complete the fast until the night." },
            { kind: "hadith", narrator: "Sahl ibn Sa'd", collection: "Sahih al-Bukhari", number: "1957", arabic: ARABIC, translation: "People remain upon good as long as they hasten to break the fast." },
            { kind: "hadith", narrator: "", collection: "Sahih Muslim", number: "1", arabic: "", translation: "No narrator." },
          ],
          scriptureHeading: "Reference",
          referencesHeading: "References from the IQRA library",
          confidence: "high",
          requiresScholarReferral: false,
        },
      };
    });

    const result = await generateIqraChatResponse("Break the fast at the adhan or sunset?");
    const text = result.directAnswer;
    // The model's extra search left out the excerpt it already had.
    expect(mocks.searchKnowledgeChunks).toHaveBeenLastCalledWith("iftar sunset", 6);

    const order = ["Break the fast at sunset [1].", "**Reference**", "Qur'an 2:187", "Sahl ibn Sa'd, Sahih al-Bukhari 1957", "**Ethical Framework & Principles**", "**References from the IQRA library**"];
    const positions = order.map((part) => text.indexOf(part));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);

    // Arabic only when the library has it: the hadith is in the excerpt, the verse isn't.
    expect(text).toContain(`> ${ARABIC}`);
    expect(text).not.toContain("ثم أتموا الصيام");
    expect(text).toContain("> Then complete the fast until the night.");
    expect(text).not.toContain("No narrator.");
    // A citation of an excerpt from the extra search links to its book.
    expect(text).toContain("1. Riyad as-Salihin, pp. 40–41\n2. Fiqh us-Sunnah");
  });
});
