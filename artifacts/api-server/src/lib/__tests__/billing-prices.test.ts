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

/** Profit after tax, as a share of all costs, when the pack sells at this price. */
function profitAt(dollars: number, credits: number): number {
  const costs = credits * SONNET_PER_ANSWER + FREE_USE_PER_BUYER;
  return ((dollars * KEPT - costs) * (1 - SG_TAX)) / costs;
}

describe("no pack can lose money", () => {
  it.each(Object.entries(PRODUCTS))("%s leaves 20% profit even at the Ramadan discount", (_id, pack) => {
    expect(profitAt((pack.cents / 100) * (1 - RAMADAN_DISCOUNT), pack.credits)).toBeGreaterThanOrEqual(0.2);
  });
});
