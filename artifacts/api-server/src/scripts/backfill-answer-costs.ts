import { readFile } from "node:fs/promises";
import { pool } from "@workspace/db";
import { MATCH_WINDOW_MS, matchCosts, parseCostLines } from "../lib/answer-cost-backfill";

// Saves past answers' costs from exported deployment logs, for questions asked
// before each answer's cost was saved. Only rows with no cost are changed, so
// running it twice, or on overlapping exports, is safe.
//
//   pnpm --filter @workspace/api-server run backfill-costs <log file>          # dry run
//   pnpm --filter @workspace/api-server run backfill-costs <log file> --apply  # write
async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) {
    console.error("Usage: backfill-costs <exported log file> [--apply]");
    process.exit(1);
  }

  const costs = parseCostLines(await readFile(file, "utf8"));
  const answers = costs.filter((cost) => cost.kind === "answer");
  if (!answers.length) {
    console.log('No "Answered with" lines with a usd value in that file.');
    await pool.end();
    return;
  }
  const from = new Date(costs[0]!.time - MATCH_WINDOW_MS);
  const to = new Date(costs[costs.length - 1]!.time);

  const { rows } = await pool.query<{ id: string; created_at: Date }>(
    `SELECT id, created_at FROM question_usage
      WHERE cost_usd IS NULL AND source <> 'voice' AND created_at BETWEEN $1 AND $2`,
    [from, to],
  );
  const totals = matchCosts(
    costs,
    rows.map((row) => ({ id: row.id, createdAt: row.created_at.getTime() })),
  );

  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  console.log(`Log file: ${answers.length} answers from ${from.toISOString()} to ${to.toISOString()}`);
  console.log(`Questions with no saved cost in that time: ${rows.length}`);
  console.log(`Matched: ${totals.size}, average $${totals.size ? (sum / totals.size).toFixed(4) : "0"} per answer`);

  if (!apply) {
    console.log("Dry run: nothing saved. Add --apply to save these costs.");
  } else {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const [id, usd] of totals) {
        await client.query("UPDATE question_usage SET cost_usd = $2 WHERE id = $1 AND cost_usd IS NULL", [
          id,
          Math.round(usd * 10000) / 10000,
        ]);
      }
      await client.query("COMMIT");
      console.log(`Saved ${totals.size} costs.`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
