// Matches the cost in exported "Answered with" / "English search terms with"
// log lines to the question_usage rows they belong to, for answers asked
// before each answer's cost was saved (scripts/backfill-answer-costs.ts).
// The log lines carry no question id, so they are matched by time.

/** A question is answered within the chat timeout (90s), so its log lines come at most this long after its row. */
export const MATCH_WINDOW_MS = 120_000;

export type LoggedCost = { time: number; usd: number; kind: "answer" | "search" };
export type UsageRow = { id: string; createdAt: number };

/** Reads the model-call costs from pino JSON log lines; other lines are skipped. */
export function parseCostLines(text: string): LoggedCost[] {
  const costs: LoggedCost[] = [];
  for (const line of text.split(/\r?\n/)) {
    const start = line.indexOf("{");
    if (start < 0) continue;
    let entry: { msg?: unknown; usd?: unknown; time?: unknown };
    try {
      entry = JSON.parse(line.slice(start));
    } catch {
      continue;
    }
    if (typeof entry.msg !== "string" || typeof entry.usd !== "number" || typeof entry.time !== "number") continue;
    const kind = entry.msg.startsWith("Answered with")
      ? "answer"
      : entry.msg.startsWith("English search terms with")
        ? "search"
        : null;
    if (kind) costs.push({ time: entry.time, usd: entry.usd, kind });
  }
  return costs.sort((a, b) => a.time - b.time);
}

/**
 * Gives each answer's cost to the oldest row, asked up to MATCH_WINDOW_MS
 * before it, that has no answer yet (questions mostly finish in the order
 * they were asked). A search-terms call, or a second answer call for the same
 * question, goes to the newest row asked before it. Returns row id → US$.
 */
export function matchCosts(costs: LoggedCost[], rows: UsageRow[]): Map<string, number> {
  const sorted = [...rows].sort((a, b) => a.createdAt - b.createdAt);
  const answered = new Set<string>();
  const totals = new Map<string, number>();
  const add = (id: string, usd: number) => totals.set(id, (totals.get(id) ?? 0) + usd);
  const inWindow = (cost: LoggedCost) =>
    sorted.filter((row) => row.createdAt <= cost.time && row.createdAt >= cost.time - MATCH_WINDOW_MS);

  for (const cost of [...costs].sort((a, b) => a.time - b.time)) {
    const candidates = inWindow(cost);
    if (!candidates.length) continue;
    const open = cost.kind === "answer" ? candidates.find((row) => !answered.has(row.id)) : undefined;
    const row = open ?? candidates[candidates.length - 1]!;
    if (open) answered.add(open.id);
    add(row.id, cost.usd);
  }
  // A row that only got a search-terms cost had no answer logged: leave it out.
  for (const id of totals.keys()) if (!answered.has(id)) totals.delete(id);
  return totals;
}
