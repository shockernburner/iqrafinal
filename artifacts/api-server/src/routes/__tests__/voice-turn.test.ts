/**
 * A voice call turn, against a real database, with Google speech and the
 * answer mocked. Runs only when CHAT_FILE_PG_TEST_URL points at a throwaway database.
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
const heard = vi.fn();
vi.mock("../../lib/google-speech", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/google-speech.js")>()),
  speechConfigured: () => true,
  transcribe: heard,
  synthesize: async () => ({ wav: Buffer.from("RIFF"), seconds: 20 }),
}));

const url = process.env.CHAT_FILE_PG_TEST_URL;

function silentWav(seconds: number): Buffer {
  const data = Math.round(seconds * 16_000) * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data, 4);
  header.write("WAVEfmt ", 8, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16_000, 24);
  header.writeUInt32LE(32_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data, 40);
  return Buffer.concat([header, Buffer.alloc(data)]);
}

describe.skipIf(!url)("POST /voice/turn", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const app = express();
    app.use((await import("../voice.js")).default);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('vt-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id`,
    );
    currentUser = { id: rows[0]!.id, role: "user" };
    generate.mockReset().mockResolvedValue({ directAnswer: "Answer", framework: [], source: "Test", sourceLinks: [], spokenText: "Answer" });
    heard.mockReset().mockResolvedValue({ transcript: "Is music allowed?", languageCode: "en-us" });
  });

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  function turn(fields: { seconds?: number; callId?: string; file?: boolean } = {}) {
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(silentWav(fields.seconds ?? 10))], { type: "audio/wav" }), "q.wav");
    if (fields.callId) form.append("callId", fields.callId);
    if (fields.file) form.append("file", new Blob([new Uint8Array(1000)], { type: "image/png" }), "a.png");
    return fetch(`${base}/voice/turn`, { method: "POST", body: form });
  }
  const balance = async () =>
    (await pool.query("SELECT voice_minutes, attachment_credits, pack_credits FROM user_entitlements WHERE user_id = $1", [currentUser.id]))
      .rows[0] as { voice_minutes: number; attachment_credits: number; pack_credits: number } | undefined;

  it("refuses without voice minutes, before listening", async () => {
    const res = await turn();
    expect(res.status).toBe(402);
    expect(heard).not.toHaveBeenCalled();
  });

  it("answers, speaks, and bills the call from the recording's own length", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, voice_minutes, pack_credits) VALUES ($1, 5, 3)", [currentUser.id]);
    const res = await turn({ seconds: 30 }); // 30 s asked + 20 s reply
    expect(res.status).toBe(200);
    const body = (await res.json()) as { callId: string; minutesLeft: number; transcript: string };
    expect(body).toMatchObject({ transcript: "Is music allowed?", minutesLeft: 4, callMinutes: 1 });
    expect(generate.mock.calls[0]![4]).toBe(true); // asked as a voice question
    const next = (await (await turn({ seconds: 15, callId: body.callId })).json()) as { minutesLeft: number };
    expect(next.minutesLeft).toBe(3); // 85 s in the call: 2 minutes
    expect(await balance()).toMatchObject({ pack_credits: 3 }); // no question credits used
  });

  it("charges a file's attachment credits on top, and gives them back if nothing was heard", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, voice_minutes, attachment_credits) VALUES ($1, 5, 2)", [currentUser.id]);
    heard.mockResolvedValueOnce({ transcript: "", languageCode: "en-us" });
    expect((await turn({ file: true })).status).toBe(422);
    expect(await balance()).toMatchObject({ voice_minutes: 5, attachment_credits: 2 });
    expect((await turn({ file: true })).status).toBe(200);
    expect(await balance()).toMatchObject({ voice_minutes: 4, attachment_credits: 1 });
  });

  it("refuses a recording over a minute", async () => {
    await pool.query("INSERT INTO user_entitlements (user_id, voice_minutes) VALUES ($1, 5)", [currentUser.id]);
    expect((await turn({ seconds: 62 })).status).toBe(400);
    expect(heard).not.toHaveBeenCalled();
  });
});
