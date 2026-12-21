import { describe, expect, it } from "vitest";
import { matchCosts, parseCostLines } from "../answer-cost-backfill";

const t0 = Date.parse("2026-12-20T10:00:00Z");
const line = (time: number, msg: string, usd: number | null) =>
  `2026-12-20 10:00:00 ${JSON.stringify({ level: 30, time, msg, usd, model: "m" })}`;

describe("parseCostLines", () => {
  it("reads answer and search-term costs, skipping other lines", () => {
    const text = [
      line(t0 + 5000, "Answered with claude-sonnet-5-5", 0.021),
      line(t0 + 1000, "English search terms with claude-haiku-4-5", 0.0005),
      line(t0 + 2000, "Answered with some-unpriced-model", null),
      line(t0 + 3000, "Request completed", 0.1),
      "not json at all",
      "{ broken",
    ].join("\n");
    expect(parseCostLines(text)).toEqual([
      { time: t0 + 1000, usd: 0.0005, kind: "search" },
      { time: t0 + 5000, usd: 0.021, kind: "answer" },
    ]);
  });
});

describe("matchCosts", () => {
  it("gives each answer to the oldest unanswered question before it, with its search terms", () => {
    const rows = [
      { id: "a", createdAt: t0 },
      { id: "b", createdAt: t0 + 2000 },
    ];
    const totals = matchCosts(
      [
        { time: t0 + 500, usd: 0.0005, kind: "search" },
        { time: t0 + 2500, usd: 0.0005, kind: "search" },
        { time: t0 + 9000, usd: 0.02, kind: "answer" },
        { time: t0 + 11000, usd: 0.03, kind: "answer" },
      ],
      rows,
    );
    expect(totals.get("a")).toBeCloseTo(0.0205, 6);
    expect(totals.get("b")).toBeCloseTo(0.0305, 6);
  });

  it("leaves out questions with no answer logged within two minutes", () => {
    const totals = matchCosts(
      [
        { time: t0 + 500, usd: 0.0005, kind: "search" },
        { time: t0 + 200_000, usd: 0.02, kind: "answer" },
      ],
      [{ id: "a", createdAt: t0 }],
    );
    expect(totals.size).toBe(0);
  });
});
