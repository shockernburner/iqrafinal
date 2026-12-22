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

  function ask(cookie?: string, prompt = "Is a Shariah card different?", guestId?: string) {
    return fetch(`${base}/chat/guest`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
        ...(cookie ? { cookie } : {}),
        ...(guestId ? { "x-iqra-guest": guestId } : {}),
      },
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
    expect(await left.json()).toEqual({ left: 2, limit: 3, guestId: cookie.split("=")[1] });

    expect((await ask(cookie)).status).toBe(200);
    expect((await ask(cookie)).status).toBe(200);
    const refused = await ask(cookie);
    expect(refused.status).toBe(402);
    expect(((await refused.json()) as { code: string }).code).toBe("guest_limit_reached");
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("keeps the device's total when the cookie or local storage is cleared", async () => {
    const first = await ask();
    const { guestId } = (await first.json()) as { guestId: string };
    expect(cookieOf(first)).toBe(`iqra_guest=${guestId}`);

    // Cookie cleared, local storage kept: the same id, and the cookie comes back.
    const noCookie = await ask(undefined, undefined, guestId);
    expect(((await noCookie.json()) as { guestQuestionsLeft: number }).guestQuestionsLeft).toBe(1);
    expect(cookieOf(noCookie)).toBe(`iqra_guest=${guestId}`);

    // Local storage cleared, cookie kept: the app is told the id again.
    const noStorage = await ask(`iqra_guest=${guestId}`);
    expect(await noStorage.json()).toMatchObject({ guestQuestionsLeft: 0, guestId });

    expect((await ask(undefined, undefined, guestId)).status).toBe(402);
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
    expect(await left.json()).toMatchObject({ left: 3, limit: 3 });
  });

  it("stops visitor questions for the day once their spending limit is reached", async () => {
    process.env.GUEST_DAILY_BUDGET_USD = "0.5";
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO question_usage (source, tier, guest_id, cost_usd) VALUES ('guest', 'haiku', gen_random_uuid(), 0.5) RETURNING id",
    );
    try {
      const refused = await ask();
      expect(refused.status).toBe(429);
      expect(((await refused.json()) as { code: string }).code).toBe("guest_budget_reached");
      expect(generate).not.toHaveBeenCalled();
    } finally {
      delete process.env.GUEST_DAILY_BUDGET_USD;
      await pool.query("DELETE FROM question_usage WHERE id = $1", [rows[0]!.id]);
    }
  });

  it("refuses an empty or overlong question without spending one", async () => {
    expect((await ask(undefined, "   ")).status).toBe(400);
    expect((await ask(undefined, "x".repeat(2001))).status).toBe(400);
    expect(generate).not.toHaveBeenCalled();
  });
});
