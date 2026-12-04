import { describe, expect, it } from "vitest";
import { readExcerpt, resolveCitations } from "../citations.js";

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
