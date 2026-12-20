import { describe, it, expect, vi } from "vitest";

// Only the prices are read; no database is used.
vi.mock("@workspace/db", () => ({ pool: {} }));

const { PRODUCTS } = await import("../billing.js");

// The founder's pricing rules (docs/PRICING.md). Change them there and here together.
const SONNET_PER_ANSWER = 0.07 + 0.0003; // worst-case model cost plus hosting
const FREE_USE_PER_BUYER = 2.58; // 5% of users buy, so each buyer carries 19 free users a month
const KEPT = (1 - 0.3) / (1 + 0.2); // share of the price left after 20% VAT and a 30% store fee
const SG_TAX = 0.17;
const RAMADAN_DISCOUNT = 0.4;

// An attachment credit: a 2 MB, 10-page band read at $0.007 a page, plus one
// re-read for a follow-up. Attachments are paid only, so they carry no free users.
const PER_ATTACHMENT_CREDIT = 0.08;
// A voice call minute: speech-to-text, at most two short Sonnet replies (each
// turn is billed at least 30 seconds), and about 800 characters spoken. Paid only.
const PER_VOICE_MINUTE = 0.06;

/** Profit after tax, as a share of all costs, when the pack sells at this price. */
function profitAt(dollars: number, pack: (typeof PRODUCTS)[keyof typeof PRODUCTS]): number {
  const costs =
    pack.balance === "attachments"
      ? pack.credits * PER_ATTACHMENT_CREDIT
      : pack.balance === "voice"
        ? pack.credits * PER_VOICE_MINUTE
        : pack.credits * SONNET_PER_ANSWER + FREE_USE_PER_BUYER;
  return ((dollars * KEPT - costs) * (1 - SG_TAX)) / costs;
}

describe("no pack can lose money", () => {
  it.each(Object.entries(PRODUCTS))("%s leaves 20% profit even at the Ramadan discount", (_id, pack) => {
    expect(profitAt((pack.cents / 100) * (1 - RAMADAN_DISCOUNT), pack)).toBeGreaterThanOrEqual(0.2);
  });
});
