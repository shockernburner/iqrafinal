import { describe, expect, it } from "vitest";
import { AYAH_COUNTS, arabicLetters, formatScripture, parseScripture, verifyScripture } from "../scripture.js";

const chunk = (text: string) => ({ documentTitle: "Book", sectionHeading: null, pageNumber: 1, text, rank: 1 });

// Qur'an 2:187, a phrase from it with and without vowel marks.
const VOWELLED = "ثُمَّ أَتِمُّوا الصِّيَامَ إِلَى اللَّيْلِ";
const PLAIN = "ثم اتموا الصيام الى الليل";
const HADITH = "لا يزال الناس بخير ما عجلوا الفطر";

const quran = (arabic: string, surah = 2, ayahFrom = 187) =>
  ({ kind: "quran", surah, ayahFrom, ayahTo: ayahFrom, arabic, translation: "Then complete the fast until night." }) as const;
const hadith = (arabic: string, narrator = "Sahl ibn Sa'd") =>
  ({ kind: "hadith", narrator, collection: "Sahih al-Bukhari", number: "1957", arabic, translation: "People remain upon good…" }) as const;

describe("AYAH_COUNTS", () => {
  it("has 114 surahs and 6,236 verses", () => {
    expect(AYAH_COUNTS).toHaveLength(114);
    expect(AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(6236);
  });
});

describe("verifyScripture", () => {
  const library = [chunk(`Allah says: ${PLAIN} (2:187)`), chunk(`Sahl reported: ${HADITH}.`)];

  it("keeps Arabic found in a library excerpt, with or without vowel marks", () => {
    const items = verifyScripture([quran(VOWELLED), hadith(HADITH)], library);
    expect(items.map((item) => item.arabic)).toEqual([VOWELLED, HADITH]);
  });

  it("matches PDF presentation forms and different alef spellings", () => {
    // "الصيام" written in Arabic presentation forms, as some PDFs extract it.
    const pdf = [chunk("ﺛﻢ ﺃﺗﻤﻮﺍ ﺍﻟﺼﻴﺎﻡ ﺇﻟﻰ ﺍﻟﻠﻴﻞ")];
    expect(verifyScripture([quran(VOWELLED)], pdf)[0]!.arabic).toBe(VOWELLED);
  });

  it("removes Arabic that isn't in the library, keeping the translation and citation", () => {
    const items = verifyScripture([quran("وكلوا واشربوا حتى يتبين لكم"), hadith("إذا أقبل الليل من ها هنا")], library);
    expect(items.map((item) => item.arabic)).toEqual(["", ""]);
    expect(items.map((item) => item.translation.length > 0)).toEqual([true, true]);
  });

  it("doesn't count a very short phrase as found", () => {
    expect(verifyScripture([quran("الليل")], library)[0]!.arabic).toBe("");
  });

  it("leaves out verses that don't exist and Hadith without a narrator", () => {
    const items = verifyScripture([quran("", 2, 300), quran("", 115, 1), quran("", 2, 187), hadith("", "")], library);
    expect(items).toEqual([quran("", 2, 187)]);
  });
});

describe("parseScripture", () => {
  it("reads well-formed items and skips the rest", () => {
    const items = parseScripture([
      { kind: "quran", surah: "2", ayahFrom: 187, translation: "t" },
      { kind: "hadith", narrator: "Umar", collection: "Sahih Muslim", number: 1100, translation: "t" },
      { kind: "poem" },
      "text",
      null,
    ]);
    expect(items).toEqual([
      { kind: "quran", surah: 2, ayahFrom: 187, ayahTo: 187, arabic: "", translation: "t" },
      { kind: "hadith", narrator: "Umar", collection: "Sahih Muslim", number: "1100", arabic: "", translation: "t" },
    ]);
    expect(parseScripture("none")).toEqual([]);
  });
});

describe("formatScripture", () => {
  it("shows the Arabic, then the translation, then the citation", () => {
    expect(formatScripture(quran(PLAIN))).toBe(`> ${PLAIN}\n>\n> Then complete the fast until night.\n> — *Qur'an 2:187*`);
    expect(formatScripture(hadith(""))).toBe("> People remain upon good…\n> — *Sahl ibn Sa'd, Sahih al-Bukhari 1957*");
  });
});

describe("arabicLetters", () => {
  it("drops vowel marks, tatweel and spaces", () => {
    expect(arabicLetters("الْـحَمْدُ لِلَّهِ")).toBe("الحمدلله");
  });
});
