import { describe, expect, it } from "vitest";
import { bookTitle, formatReference, readExcerpt, resolveCitations } from "../citations.js";

const chunk = (documentTitle: string, text: string, pageNumber = 1) => ({ documentTitle, sectionHeading: null, pageNumber, text, rank: 1 });

describe("readExcerpt", () => {
  it("works out the pages from the PDF's page markers and removes them", () => {
    expect(readExcerpt(chunk("B", "one\n-- 4 of 9 --\ntwo"))).toEqual({ text: "one\ntwo", pages: "pp. 4–5" });
    expect(readExcerpt(chunk("B", "end\n\n-- 9 of 9 --"))).toEqual({ text: "end", pages: "p. 9" });
    expect(readExcerpt(chunk("B", "-- 4 of 9 --\ntwo")).pages).toBe("p. 5");
  });

  it("gives no page when it isn't known", () => {
    expect(readExcerpt(chunk("B", "plain")).pages).toBeNull();
  });
});

describe("resolveCitations", () => {
  const chunks = [chunk("A", "a"), chunk("B", "b"), chunk("C", "c")];

  it("numbers references in reading order across all texts", () => {
    const result = resolveCitations(["First [3]. Then [1, 3].", "Again [1]"], chunks);
    expect(result.texts).toEqual(["First [1]. Then [2][1].", "Again [2]"]);
    expect(result.references.map((r) => r.title)).toEqual(["C", "A"]);
  });

  it("removes numbers that match no excerpt", () => {
    expect(resolveCitations(["Claim [9] and [0]."], chunks)).toEqual({ texts: ["Claim and."], references: [] });
  });

  it("leaves Qur'an references alone", () => {
    expect(resolveCitations(["See [2:275]."], chunks).texts).toEqual(["See [2:275]."]);
  });
});

describe("bookTitle", () => {
  it("removes the part labels added when a book was split", () => {
    expect(bookTitle("Sahih Sunan Abi Dawood-0013-0018")).toBe("Sahih Sunan Abi Dawood");
    expect(bookTitle("Majmu-al-Fatawa-Volume-1-199-204")).toBe("Majmu-al-Fatawa");
    expect(bookTitle("Dar Ta arud al- Aql wa an-Naql-043-048")).toBe("Dar Ta arud al- Aql wa an-Naql");
    expect(bookTitle("A-001")).toBe("A");
    expect(bookTitle("A-vol-2-001")).toBe("A");
    expect(bookTitle("Riyad as-Salihin - Vol 3")).toBe("Riyad as-Salihin");
  });

  it("leaves other titles alone", () => {
    expect(bookTitle("Fiqh us-Sunnah")).toBe("Fiqh us-Sunnah");
    expect(bookTitle("Al-Volubility of Hearts")).toBe("Al-Volubility of Hearts");
    expect(bookTitle("40 Hadith")).toBe("40 Hadith");
    expect(bookTitle("-001")).toBe("-001");
  });
});

describe("references to split books", () => {
  it("lists the parts of one book as a single reference, with the book's page numbers", () => {
    const chunks = [
      chunk("Sahih Sunan Abi Dawood-0013-0018", "a\n-- 5 of 6 --\nb"),
      chunk("Majmu-al-Fatawa-Volume-1-199-204", "c\n-- 3 of 6 --\nd"),
      chunk("Sahih Sunan Abi Dawood-0019-0024", "d\n-- 1 of 6 --\ne"),
    ];
    const result = resolveCitations(["One [1]. Two [2]. Three [3, 1]."], chunks);
    expect(result.texts).toEqual(["One [1]. Two [2]. Three [1]."]);
    expect(result.references.map(formatReference)).toEqual([
      "Sahih Sunan Abi Dawood, pp. 17–18; pp. 19–20",
      "Majmu-al-Fatawa, Vol. 1, pp. 201–202",
    ]);
  });

  it("shows no pages for a part when its name and page count don't agree, or the page isn't known", () => {
    const chunks = [chunk("Sahih Sunan Abi Dawood-0013-0018", "a\n-- 5 of 9 --\nb"), chunk("A-0001-0006", "no markers")];
    const result = resolveCitations(["[1] [2]"], chunks);
    expect(result.references.map(formatReference)).toEqual(["Sahih Sunan Abi Dawood", "A"]);
  });

  it("keeps page numbers for a book that wasn't split, listing each once", () => {
    const chunks = [chunk("Fiqh us-Sunnah", "a\n-- 4 of 90 --\nb"), chunk("Fiqh us-Sunnah", "c\n-- 9 of 90 --\nd")];
    const result = resolveCitations(["[1] [2] [1]"], chunks);
    expect(result.references.map(formatReference)).toEqual(["Fiqh us-Sunnah, pp. 4–5; pp. 9–10"]);
  });
});
