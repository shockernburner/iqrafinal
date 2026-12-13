import { describe, it, expect, vi } from "vitest";

// Only the prices and limits are read; no database is used.
vi.mock("@workspace/db", () => ({ pool: {} }));

const { PRODUCTS } = await import("../billing.js");
const { questionLimits } = await import("../entitlements.js");

// Worst case per Sonnet answer (measured answers cost about $0.05-0.07), and
// Stripe's fee per payment (2.9% + $0.30). Raise these if the real figures rise.
const WORST_COST_PER_ANSWER = 0.07;
const keptAfterStripe = (cents: number) => (cents / 100) * (1 - 0.029) - 0.3;

describe("no purchase can lose money", () => {
  const { plusPerMonth } = questionLimits();

  it.each(Object.entries(PRODUCTS))("%s covers the most Sonnet answers it can buy", (_id, product) => {
    const maxAnswers =
      product.kind === "pack" ? product.credits : plusPerMonth * (product.interval === "year" ? 12 : 1);
    // A Plus payment is per month or per year; the monthly cap applies to each month.
    expect(keptAfterStripe(product.cents)).toBeGreaterThan(maxAnswers * WORST_COST_PER_ANSWER);
  });
});
