/**
 * Asking about an attached file, against a real database, with the answer
 * itself mocked. Runs only when CHAT_FILE_PG_TEST_URL points at a throwaway
 * database (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

let currentUser = { id: "", role: "user" };
vi.mock("../../lib/auth", () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return {
    attachUser: (req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = currentUser;
      next();
    },
    requireUser: pass,
    requireLegalAccepted: pass,
  };
});
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const generate = vi.fn();
vi.mock("../../lib/chat", () => ({ generateIqraChatResponse: generate }));

const url = process.env.CHAT_FILE_PG_TEST_URL;

describe.skipIf(!url)("POST /chat/with-file", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const chatRouter = (await import("../chat.js")).default;
    const app = express();
    app.use(express.json());
    app.use(chatRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('file-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    currentUser = { id: rows[0]!.id, role: "user" };
    generate.mockReset();
    generate.mockResolvedValue({ directAnswer: "Answer", framework: [], source: "Test", sourceLinks: [] });
  });

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  function ask(file: { bytes: number; type: string; name: string }, prompt = "What does this say?") {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("file", new Blob([new Uint8Array(file.bytes)], { type: file.type }), file.name);
    return fetch(`${base}/chat/with-file`, { method: "POST", body: form });
  }

  async function credits() {
    const { rows } = await pool.query("SELECT attachment_credits FROM user_entitlements WHERE user_id = $1", [currentUser.id]);
    return (rows[0] as { attachment_credits?: number } | undefined)?.attachment_credits;
  }

  it("refuses a file without attachment credits, spending nothing", async () => {
    const res = await ask({ bytes: 1000, type: "image/png", name: "a.png" });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { code?: string }).code).toBe("attachment_credits_exhausted");
    expect(generate).not.toHaveBeenCalled();
  });

  it("answers with the file in memory and charges its band", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, attachment_credits, pack_credits) VALUES ($1, 10, 5)", [currentUser.id]);
    const res = await ask({ bytes: 3 * 1024 * 1024, type: "image/jpeg", name: "scan.jpg" });
    expect(res.status).toBe(200);
    expect(await credits()).toBe(7);
    const attachment = generate.mock.calls[0]![3];
    expect(attachment).toMatchObject({ name: "scan.jpg", credits: 3, block: { type: "image" } });
  });

  it("gives the credits back when the answer fails", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, attachment_credits, pack_credits) VALUES ($1, 10, 5)", [currentUser.id]);
    generate.mockRejectedValue(new Error("model down"));
    const res = await ask({ bytes: 1000, type: "image/png", name: "a.png" });
    expect(res.status).toBe(502);
    await new Promise((resolve) => setTimeout(resolve, 100)); // the refund runs after the reply
    expect(await credits()).toBe(10);
  });

  it("refuses files it can't read, and files over 20 MB", async () => {
    expect((await ask({ bytes: 10, type: "application/zip", name: "a.zip" })).status).toBe(400);
    expect((await ask({ bytes: 20 * 1024 * 1024 + 1, type: "image/png", name: "big.png" })).status).toBe(413);
    expect(generate).not.toHaveBeenCalled();
  });
});
