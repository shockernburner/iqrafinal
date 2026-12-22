/**
 * Reporting an answer, against a real database. Runs only when
 * ANSWER_REPORTS_PG_TEST_URL points at a throwaway database.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const who = vi.hoisted(() => ({ user: null as null | { id: string; role: string; email: string } }));
const emailed = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../lib/email", () => ({ sendAnswerReportEmail: emailed }));
vi.mock("../../lib/auth", () => ({
  attachUser: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    if (who.user) req.user = who.user;
    next();
  },
}));

const url = process.env.ANSWER_REPORTS_PG_TEST_URL;

describe.skipIf(!url)("Reporting an answer (Postgres)", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;
  let userId: string;
  let answerId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const router = (await import("../reports.js")).default;
    const app = express();
    app.use(express.json());
    app.use(router);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  beforeEach(async () => {
    emailed.mockClear();
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('rep-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    userId = rows[0]!.id;
    who.user = { id: userId, role: "user", email: "x@example.com" };
    const thread = await pool.query<{ id: string }>("INSERT INTO chat_threads (user_id) VALUES ($1) RETURNING id", [userId]);
    await pool.query("INSERT INTO chat_messages (thread_id, role, content, created_at) VALUES ($1, 'user', 'Is it fine to lie to my boss?', now() - interval '1 minute')", [thread.rows[0]!.id]);
    const answer = await pool.query<{ id: string }>(
      "INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'An answer.') RETURNING id",
      [thread.rows[0]!.id],
    );
    answerId = answer.rows[0]!.id;
  });

  const report = (body: unknown) =>
    fetch(`${base}/answers/report`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("keeps a signed-in user's report with the saved question and answer, and emails the team", async () => {
    expect((await report({ messageId: answerId, reason: "offensive", note: " rude " })).status).toBe(200);
    const { rows } = await pool.query("SELECT user_id, message_id, reason, note, question, answer FROM answer_reports WHERE message_id = $1", [answerId]);
    expect(rows).toEqual([{ user_id: userId, message_id: answerId, reason: "offensive", note: "rude", question: "Is it fine to lie to my boss?", answer: "An answer." }]);
    expect(emailed).toHaveBeenCalledOnce();
  });

  it("won't take another user's answer", async () => {
    who.user = { id: "00000000-0000-4000-8000-000000000000", role: "user", email: "y@example.com" };
    expect((await report({ messageId: answerId, reason: "incorrect" })).status).toBe(404);
  });

  it("takes a visitor's report with the answer's text", async () => {
    who.user = null;
    expect((await report({ question: "Q?", answer: "Visitor answer", reason: "harmful" })).status).toBe(200);
    expect((await report({ messageId: answerId, reason: "harmful" })).status).toBe(404);
    expect((await report({ reason: "harmful" })).status).toBe(400);
    expect((await report({ answer: "x", reason: "spam" })).status).toBe(400);
  });

  it("goes with the account when it is deleted", async () => {
    await report({ messageId: answerId, reason: "other" });
    await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    expect((await pool.query("SELECT 1 FROM answer_reports WHERE user_id = $1", [userId])).rowCount).toBe(0);
  });
});
