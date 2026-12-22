/**
 * Deleting an account, against a real database. Runs only when
 * DELETE_ACCOUNT_PG_TEST_URL points at a throwaway database.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const who = vi.hoisted(() => ({ user: { id: "", role: "user", email: "" } }));
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/auth")>()),
  attachUser: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = who.user;
    next();
  },
}));

const url = process.env.DELETE_ACCOUNT_PG_TEST_URL;

describe.skipIf(!url)("Deleting an account (Postgres)", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET ??= "test-secret";
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    const express = (await import("express")).default;
    const authRouter = (await import("../auth.js")).default;
    const app = express();
    app.use(express.json());
    app.use(authRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  beforeEach(async () => {
    const { rows } = await pool.query<{ id: string; email: string }>(
      `INSERT INTO users (email, name) VALUES ('del-' || gen_random_uuid() || '@example.com', 'Test') RETURNING id, email`,
    );
    who.user = { id: rows[0]!.id, role: "user", email: rows[0]!.email };
    await pool.query("INSERT INTO user_entitlements (user_id, pack_credits) VALUES ($1, 7)", [who.user.id]);
    await pool.query(
      "INSERT INTO purchases (session_id, user_id, product, amount_usd_cents) VALUES ($1, $2, 'pack20', 1499)",
      [`cs_${who.user.id}`, who.user.id],
    );
  });

  const del = (confirm: string) =>
    fetch(`${base}/auth/delete-account`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm }) });

  it("deletes the account and its balances, keeps the purchase record unlinked, and signs out", async () => {
    const res = await del("delete");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/iqra_session=;/u);
    expect((await pool.query("SELECT 1 FROM users WHERE id = $1", [who.user.id])).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM user_entitlements WHERE user_id = $1", [who.user.id])).rowCount).toBe(0);
    const purchase = await pool.query("SELECT user_id FROM purchases WHERE session_id = $1", [`cs_${who.user.id}`]);
    expect(purchase.rows).toEqual([{ user_id: null }]);
  });

  it("does nothing until DELETE is typed", async () => {
    expect((await del("yes")).status).toBe(400);
    expect((await pool.query("SELECT 1 FROM users WHERE id = $1", [who.user.id])).rowCount).toBe(1);
  });

  it("refuses to delete an admin", async () => {
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [who.user.id]);
    expect((await del("DELETE")).status).toBe(403);
    expect((await pool.query("SELECT 1 FROM users WHERE id = $1", [who.user.id])).rowCount).toBe(1);
  });
});
