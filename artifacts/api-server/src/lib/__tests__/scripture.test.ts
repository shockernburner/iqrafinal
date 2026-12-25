import { describe, expect, it } from "vitest";
import {
  AYAH_COUNTS,
  arabicLetters,
  formatScripture,
  hadithWords,
  parseScripture,
  quranArabic,
  verifyScripture,
} from "../scripture.js";

const chunk = (text: string) => ({ documentTitle: "Book", sectionHeading: null, pageNumber: 1, text, rank: 1 });

// Qur'an 2:187, a phrase from it with and without vowel marks.
const VOWELLED = "ثُمَّ أَتِمُّوا الصِّيَامَ إِلَى اللَّيْلِ";
const PLAIN = "ثم اتموا الصيام الى الليل";
const HADITH = "لا يزال الناس بخير ما عجلوا الفطر";

const quran = (arabic: string, surah = 2, ayahFrom = 187) =>
  ({ kind: "quran", surah, ayahFrom, ayahTo: ayahFrom, arabic, translation: "Then complete the fast until night.", explanation: "" }) as const;
const hadith = (arabic: string, narrator = "Sahl ibn Sa'd") =>
  ({ kind: "hadith", narrator, collection: "Sahih al-Bukhari", number: "1957", arabic, translation: "People remain upon good…" }) as const;

describe("AYAH_COUNTS", () => {
  it("has 114 surahs and 6,236 verses", () => {
    expect(AYAH_COUNTS).toHaveLength(114);
    expect(AYAH_COUNTS.reduce((a, b) => a + b, 0)).toBe(6236);
  });
});

describe("quranArabic", () => {
  it("gives the verses' Uthmani text, each with its verse-end mark", () => {
    const first = quranArabic(1, 1, 1);
    expect(arabicLetters(first)).toBe(arabicLetters("بسم الله الرحمن الرحيم"));
    expect(first.endsWith(" ﴿١﴾")).toBe(true);
    const range = quranArabic(112, 1, 2);
    expect(range).toMatch(/^[^﴿]+ ﴿١﴾ [^﴿]+ ﴿٢﴾$/);
    expect(arabicLetters(range)).toBe(arabicLetters("قل هو الله احد الله الصمد"));
    expect(arabicLetters(quranArabic(2, 187, 187))).toContain(arabicLetters("ثم أتموا الصيام"));
  });
});

describe("verifyScripture", () => {
  const library = [chunk(`Allah says: ${PLAIN} (2:187)`), chunk(`Sahl reported: ${HADITH}.`)];

  it("always shows a verse's Arabic from the Qur'an text, never the model's", () => {
    const [item] = verifyScripture([quran("وكلوا واشربوا من عندي")], []);
    expect(item!.arabic).toBe(quranArabic(2, 187, 187));
  });

  it("keeps Hadith Arabic found in a library excerpt", () => {
    expect(verifyScripture([hadith(HADITH)], library)[0]!.arabic).toBe(HADITH);
  });

  it("matches PDF presentation forms and different alef spellings", () => {
    // "الصيام" written in Arabic presentation forms, as some PDFs extract it.
    const pdf = [chunk("ﺛﻢ ﺃﺗﻤﻮﺍ ﺍﻟﺼﻴﺎﻡ ﺇﻟﻰ ﺍﻟﻠﻴﻞ")];
    expect(verifyScripture([hadith(VOWELLED)], pdf)[0]!.arabic).toBe(VOWELLED);
  });

  it("removes Hadith Arabic that isn't in the library, keeping the translation and citation", () => {
    const items = verifyScripture([hadith("إذا أقبل الليل من ها هنا")], library);
    expect(items.map((item) => item.arabic)).toEqual([""]);
    expect(items[0]!.translation.length > 0).toBe(true);
  });

  it("doesn't count a very short phrase as found", () => {
    expect(verifyScripture([hadith("الليل")], library)[0]!.arabic).toBe("");
  });

  it("leaves out verses that don't exist and Hadith without a narrator", () => {
    const items = verifyScripture([quran("", 2, 300), quran("", 115, 1), quran("", 2, 187), hadith("", "")], library);
    expect(items).toEqual([quran(quranArabic(2, 187, 187), 2, 187)]);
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
      { kind: "quran", surah: 2, ayahFrom: 187, ayahTo: 187, arabic: "", translation: "t", explanation: "" },
      { kind: "hadith", narrator: "Umar", collection: "Sahih Muslim", number: "1100", arabic: "", translation: "t" },
    ]);
    expect(parseScripture("none")).toEqual([]);
  });
});

describe("hadith quotes", () => {
  const words = "Charity does not decrease wealth.";
  const abuHurairah = (translation: string) =>
    ({ kind: "hadith", narrator: "Abu Hurairah", collection: "Sahih Muslim", number: "2588", arabic: "", translation }) as const;

  it("takes the narrator line off the translation, so the quote doesn't repeat it", () => {
    const [item] = verifyScripture([abuHurairah(`Abu Hurairah reported that the Prophet (ﷺ) said: "${words}"`)], []);
    expect(formatScripture(item!)).toBe(
      `> **Abu Hurairah reported that the Prophet (ﷺ) said:** *"${words}"* (**Sahih Muslim 2588**)`,
    );
  });

  it("takes off other forms of the narrator line too", () => {
    expect(hadithWords(`Narrated Abu Hurayrah: The Messenger of Allah (ﷺ) said: ${words}`, "Abu Hurairah")).toBe(words);
    expect(hadithWords(`Abu Hurayrah (RA) reported that the Messenger of Allah said: ${words}`, "Abu Hurairah")).toBe(words);
    expect(hadithWords(`The Prophet (ﷺ) said: ${words}`, "Abu Hurairah")).toBe(words);
    expect(hadithWords(words, "Abu Hurairah")).toBe(words);
  });

  it("leaves out a Hadith whose wording the model says should be checked", () => {
    const doubted = [
      `${words} (should be checked against the original text)`,
      `${words} [wording to be verified]`,
      `Paraphrased: ${words}`,
    ];
    expect(verifyScripture(doubted.map(abuHurairah), [])).toEqual([]);
    expect(verifyScripture([abuHurairah(words)], [])).toHaveLength(1);
  });
});

describe("formatScripture", () => {
  it("shows a verse's Arabic, its translation with the verse in bold, then how it applies", () => {
    const item = { ...quran(PLAIN), explanation: "Sunset ends the fast." };
    expect(formatScripture(item)).toBe(
      `> ${PLAIN}\n>\n> "Then complete the fast until night." (**Qur'an 2:187**)\n>\n> Sunset ends the fast.`,
    );
  });

  it("puts a Hadith's narrator first, in bold, then the narration and its collection", () => {
    expect(formatScripture(hadith(""))).toBe(
      `> **Sahl ibn Sa'd reported that the Prophet (ﷺ) said:** *"People remain upon good…"* (**Sahih al-Bukhari 1957**)`,
    );
    expect(formatScripture({ ...hadith(HADITH), translation: "“Quoted.”" }, "রিপোর্ট করেছেন")).toBe(
      `> ${HADITH}\n>\n> **Sahl ibn Sa'd রিপোর্ট করেছেন:** *"Quoted."* (**Sahih al-Bukhari 1957**)`,
    );
  });
});

describe("arabicLetters", () => {
  it("drops vowel marks, tatweel and spaces", () => {
    expect(arabicLetters("الْـحَمْدُ لِلَّهِ")).toBe("الحمدلله");
  });
});
