/**
 * Questions from visitors without an account, against a real database, with
 * the answer itself mocked. Runs only when CHAT_GUEST_PG_TEST_URL points at a
 * throwaway database (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

vi.mock("../../lib/auth", () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { attachUser: pass, requireUser: pass, requireLegalAccepted: pass };
});
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const generate = vi.fn();
vi.mock("../../lib/chat", () => ({ generateIqraChatResponse: generate }));

const url = process.env.CHAT_GUEST_PG_TEST_URL;

describe.skipIf(!url)("POST /chat/guest", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;
  let ip: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET ??= "test-secret";
    process.env.GUEST_QUESTIONS = "3";
    process.env.GUEST_QUESTIONS_PER_IP_PER_DAY = "5";
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const cookieParser = (await import("cookie-parser")).default;
    const chatRouter = (await import("../chat.js")).default;
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use(chatRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    ip = `203.0.113.${Math.floor(Math.random() * 250)}-${Date.now()}`;
    generate.mockReset();
    generate.mockResolvedValue({ directAnswer: "Answer", framework: [], source: "Test", sourceLinks: [] });
  });

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  function ask(cookie?: string, prompt = "Is a Shariah card different?") {
    return fetch(`${base}/chat/guest`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ prompt }),
    });
  }

  function cookieOf(res: Response): string {
    return res.headers.get("set-cookie")!.split(";")[0]!;
  }

  it("answers on Haiku, gives the visitor a cookie and counts down", async () => {
    const first = await ask();
    expect(first.status).toBe(200);
    expect(generate.mock.calls[0]![2]).toBe("haiku");
    expect(((await first.json()) as { guestQuestionsLeft: number }).guestQuestionsLeft).toBe(2);
    const cookie = cookieOf(first);
    expect(cookie).toMatch(/^iqra_guest=/);

    const left = await fetch(`${base}/chat/guest`, { headers: { cookie } });
    expect(await left.json()).toEqual({ left: 2, limit: 3 });

    expect((await ask(cookie)).status).toBe(200);
    expect((await ask(cookie)).status).toBe(200);
    const refused = await ask(cookie);
    expect(refused.status).toBe(402);
    expect(((await refused.json()) as { code: string }).code).toBe("guest_limit_reached");
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("caps one network's questions a day, even with new cookies", async () => {
    for (let i = 0; i < 5; i++) expect((await ask()).status).toBe(200);
    const refused = await ask();
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { code: string }).code).toBe("guest_ip_limit_reached");
  });

  it("gives the question back when the answer fails", async () => {
    generate.mockRejectedValueOnce(new Error("model down"));
    const failed = await ask();
    expect(failed.status).toBe(502);
    const cookie = cookieOf(failed);
    await new Promise((resolve) => setTimeout(resolve, 100)); // the refund runs after the reply
    const left = await fetch(`${base}/chat/guest`, { headers: { cookie } });
    expect(await left.json()).toEqual({ left: 3, limit: 3 });
  });

  it("refuses an empty or overlong question without spending one", async () => {
    expect((await ask(undefined, "   ")).status).toBe(400);
    expect((await ask(undefined, "x".repeat(2001))).status).toBe(400);
    expect(generate).not.toHaveBeenCalled();
  });
});
