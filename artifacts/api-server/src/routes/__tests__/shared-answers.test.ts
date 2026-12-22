/**
 * Sharing an answer and opening its link signed out, against a real database.
 * Runs only when SHARED_ANSWERS_PG_TEST_URL points at a throwaway database (all
 * migrations are applied to it).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// The signed-in user is whoever the x-test-user header names; no header means signed out.
vi.mock("../../lib/auth", () => {
  const attachUser = (req: any, _res: unknown, next: () => void) => {
    const id = req.headers["x-test-user"];
    if (id) req.user = { id, role: "user" };
    next();
  };
  const requireUser = (req: any, res: any, next: () => void) =>
    req.user ? next() : res.status(401).json({ error: "Authentication required." });
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { attachUser, requireUser, requireLegalAccepted: pass };
});

const url = process.env.SHARED_ANSWERS_PG_TEST_URL;

describe.skipIf(!url)("shared answers", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;
  let owner: string;
  let stranger: string;
  let threadId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET ??= "test-secret";
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const chatsRouter = (await import("../chats.js")).default;
    const sharedRouter = (await import("../shared.js")).default;
    const app = express();
    app.use(express.json());
    app.use("/chats", chatsRouter);
    app.use(sharedRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const users = await pool.query<{ id: string }>(
      `INSERT INTO users (email) VALUES ($1), ($2) RETURNING id`,
      [`owner-${Date.now()}@example.com`, `stranger-${Date.now()}@example.com`],
    );
    owner = users.rows[0]!.id;
    stranger = users.rows[1]!.id;
    const thread = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title) VALUES ($1, 'Private chat') RETURNING id`,
      [owner],
    );
    threadId = thread.rows[0]!.id;
  });

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  async function turn(userText: string, answer: string, confidence = "high") {
    const turnId = crypto.randomUUID();
    const res = await fetch(`${base}/chats/${threadId}/turn`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": owner },
      body: JSON.stringify({ turnId, userText, assistantPayload: { directAnswer: answer, confidence } }),
    });
    expect(res.status).toBe(200);
    const rows = await pool.query<{ id: string }>(
      `SELECT id FROM chat_messages WHERE thread_id = $1 AND turn_id = $2 AND role = 'assistant'`,
      [threadId, turnId],
    );
    return rows.rows[0]!.id;
  }

  function share(messageId: string, user: string | null = owner, thread = threadId) {
    return fetch(`${base}/chats/${thread}/messages/${messageId}/share`, {
      method: "POST",
      headers: user ? { "x-test-user": user } : {},
    });
  }

  it("shows only the shared question and answer to someone signed out", async () => {
    await turn("First private question", "First private answer");
    const answerId = await turn("What are the rights of neighbours?", "Be kind to them.", "medium");
    await turn("A later private question", "A later private answer");

    const shared = await share(answerId);
    expect(shared.status).toBe(200);
    const { shareId } = (await shared.json()) as { shareId: string };
    expect(shareId).toMatch(/^[A-Za-z0-9_-]{16}$/);

    const open = await fetch(`${base}/shared/${shareId}`);
    expect(open.status).toBe(200);
    const body = (await open.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      question: "What are the rights of neighbours?",
      answer: "Be kind to them.",
      confidence: "medium",
    });
    expect(Object.keys(body).sort()).toEqual(["answer", "confidence", "question", "sharedAt"]);
    expect(JSON.stringify(body)).not.toContain("private");
  });

  it("gives the same link each time the same answer is shared", async () => {
    const answerId = await turn("Same question", "Same answer");
    const a = ((await (await share(answerId)).json()) as { shareId: string }).shareId;
    const b = ((await (await share(answerId)).json()) as { shareId: string }).shareId;
    expect(a).toBe(b);
  });

  it("keeps an attached file's name private", async () => {
    const answerId = await turn("Summarise this\n\nAttached: my-bank-statement.pdf", "Summary");
    const { shareId } = (await (await share(answerId)).json()) as { shareId: string };
    const body = (await (await fetch(`${base}/shared/${shareId}`)).json()) as { question: string };
    expect(body.question).toBe("Summarise this");
  });

  it("refuses to share someone else's answer, a question, or anything signed out", async () => {
    const answerId = await turn("Mine", "My answer");
    expect((await share(answerId, stranger)).status).toBe(404);
    expect((await share(answerId, null)).status).toBe(401);
    const question = await pool.query<{ id: string }>(
      `SELECT q.id FROM chat_messages q JOIN chat_messages a ON a.thread_id = q.thread_id AND a.turn_id = q.turn_id
       WHERE a.id = $1 AND q.role = 'user'`,
      [answerId],
    );
    expect((await share(question.rows[0]!.id)).status).toBe(404);
    expect((await share("not-a-uuid")).status).toBe(404);
  });

  it("is not found for an unknown link, and gone once the chat is deleted", async () => {
    expect((await fetch(`${base}/shared/nothing-here-123`)).status).toBe(404);
    const answerId = await turn("Soon deleted", "Answer");
    const { shareId } = (await (await share(answerId)).json()) as { shareId: string };
    await pool.query(`DELETE FROM chat_threads WHERE id = $1`, [threadId]);
    expect((await fetch(`${base}/shared/${shareId}`)).status).toBe(404);
  });
});
