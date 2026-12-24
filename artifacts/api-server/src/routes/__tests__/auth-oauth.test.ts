/**
 * Google and Apple sign-in against a real database, with the providers' token
 * checks mocked. Runs only when AUTH_OAUTH_PG_TEST_URL points at a throwaway
 * database (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../lib/email", () => ({
  sendWelcomeEmail: vi.fn(async () => {}),
  sendPasswordResetEmail: vi.fn(async () => {}),
}));
const appleVerify = vi.fn();
vi.mock("../../lib/apple-id-token", () => ({ verifyAppleIdToken: appleVerify }));
const googleVerify = vi.fn();
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken = googleVerify;
  },
}));

const url = process.env.AUTH_OAUTH_PG_TEST_URL;

describe.skipIf(!url)("Google and Apple sign-in", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;
  let sendWelcomeEmail: ReturnType<typeof vi.fn>;
  // Unique per run, so the same throwaway database can be reused.
  const run = Date.now().toString(36);
  let n = 0;
  let id = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET ??= "test-secret";
    process.env.GOOGLE_CLIENT_ID = "google-web-client";
    process.env.APPLE_CLIENT_ID = "live.iqra.signin";
    process.env.GOOGLE_IOS_CLIENT_ID = "google-ios-client";
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    sendWelcomeEmail = (await import("../../lib/email")).sendWelcomeEmail as ReturnType<typeof vi.fn>;
    const express = (await import("express")).default;
    const cookieParser = (await import("cookie-parser")).default;
    const authRouter = (await import("../auth.js")).default;
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use(authRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    n += 1;
    id = `${run}-${n}`;
    appleVerify.mockReset();
    googleVerify.mockReset();
    sendWelcomeEmail.mockClear();
  });

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  const userCount = async (email: string) =>
    Number((await pool.query("SELECT count(*) FROM users WHERE email = $1", [email])).rows[0].count);

  it("reports the client IDs to the browser and the iOS app", async () => {
    const res = await fetch(`${base}/auth/config`);
    expect(await res.json()).toEqual({
      googleClientId: "google-web-client",
      appleClientId: "live.iqra.signin",
      googleIosClientId: "google-ios-client",
    });
  });

  it("creates an Apple account with the name Apple shared, then signs the same person in again", async () => {
    const email = `apple${id}@privaterelay.appleid.com`;
    appleVerify.mockResolvedValue({ sub: `apple-sub-${id}`, email });
    const first = await post("/auth/apple", { idToken: "tok", name: "Aisha Rahman" });
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toMatch(/^iqra_session=/);
    expect(await first.json()).toMatchObject({ email, name: "Aisha Rahman", role: "user", legalAccepted: false });
    // The web's Services ID, and the iOS app's bundle ID for native Sign in with Apple.
    expect(appleVerify).toHaveBeenCalledWith("tok", ["live.iqra.signin", "live.iqra.app"]);
    expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);

    // Later sign-ins carry no name, and Apple can leave out the email.
    appleVerify.mockResolvedValue({ sub: `apple-sub-${id}`, email: null });
    const again = await post("/auth/apple", { idToken: "tok2" });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ email, name: "Aisha Rahman" });
    expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(await userCount(email)).toBe(1);
  });

  it("links Apple to an existing email account instead of making a second one", async () => {
    const email = `existing${id}@example.com`;
    await pool.query(`INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Old Name', 'x', 'user')`, [email]);
    appleVerify.mockResolvedValue({ sub: `apple-sub-${id}`, email });
    const res = await post("/auth/apple", { idToken: "tok", name: "New Name" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email, name: "Old Name" });
    expect(await userCount(email)).toBe(1);
    expect(sendWelcomeEmail).not.toHaveBeenCalled();
    const linked = await pool.query(
      `SELECT 1 FROM accounts a JOIN users u ON u.id = a."userId" WHERE a.provider = 'apple' AND u.email = $1`,
      [email],
    );
    expect(linked.rowCount).toBe(1);
  });

  it("refuses an invalid Apple token, and a first sign-in with no email", async () => {
    appleVerify.mockRejectedValue(new Error("bad signature"));
    expect((await post("/auth/apple", { idToken: "bad" })).status).toBe(401);
    appleVerify.mockResolvedValue({ sub: `apple-no-email-${id}`, email: null });
    const res = await post("/auth/apple", { idToken: "tok" });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toMatch(/email address/);
  });

  it("still creates and signs in Google accounts, and Google and Apple share one account by email", async () => {
    const email = `both${id}@gmail.com`;
    googleVerify.mockResolvedValue({
      getPayload: () => ({ sub: `g-${id}`, email, email_verified: true, name: "Yusuf", picture: null }),
    });
    const g = await post("/auth/google", { credential: "gtok" });
    expect(g.status).toBe(200);
    expect(await g.json()).toMatchObject({ email, name: "Yusuf" });
    expect(googleVerify).toHaveBeenCalledWith({ idToken: "gtok", audience: ["google-web-client", "google-ios-client"] });

    appleVerify.mockResolvedValue({ sub: `apple-sub-${id}`, email });
    const a = await post("/auth/apple", { idToken: "tok" });
    expect(a.status).toBe(200);
    expect(await userCount(email)).toBe(1);
  });

  it("refuses a Google token without a verified email", async () => {
    googleVerify.mockResolvedValue({ getPayload: () => ({ sub: `g-${id}`, email: "x@gmail.com", email_verified: false }) });
    expect((await post("/auth/google", { credential: "gtok" })).status).toBe(401);
  });
});
