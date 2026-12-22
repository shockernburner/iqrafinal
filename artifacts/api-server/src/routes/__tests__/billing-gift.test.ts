import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const mocks = vi.hoisted(() => ({ create: vi.fn(), claimGift: vi.fn() }));
vi.mock("../../lib/auth", () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return {
    attachUser: (req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { id: "u1", role: "user", email: "buyer@example.com" };
      next();
    },
    requireUser: pass,
    requireLegalAccepted: pass,
  };
});
vi.mock("@workspace/db", () => ({ pool: {} }));
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../lib/stripe-client", () => ({ getStripe: () => ({ checkout: { sessions: { create: mocks.create } } }) }));
vi.mock("../../lib/gifts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/gifts")>()),
  claimGift: mocks.claimGift,
}));

describe("Buying a pack as a gift", () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const express = (await import("express")).default;
    const router = (await import("../billing.js")).default;
    const app = express();
    app.use(express.json());
    app.use(router);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server?.close());
  beforeEach(() => {
    mocks.create.mockReset().mockResolvedValue({ url: "https://checkout.stripe.com/x" });
    mocks.claimGift.mockReset();
  });

  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", origin: "https://iqra.live" }, body: JSON.stringify(body) });
  const sent = () => mocks.create.mock.calls[0]![0];

  it("buys for the buyer when there is no gift", async () => {
    expect((await post("/billing/checkout", { product: "pack20" })).status).toBe(200);
    expect(sent().metadata).toEqual({ kind: "pack", product: "pack20", userId: "u1" });
    expect(sent().success_url).toBe("https://iqra.live/plans?purchase=success");
  });

  it("puts the recipient on the checkout", async () => {
    await post("/billing/checkout", { product: "attach20", gift: { email: "Amina@Example.com", name: " Amina\n" } });
    expect(sent().metadata).toEqual({ kind: "pack", product: "attach20", userId: "u1", giftEmail: "amina@example.com", giftName: "Amina" });
    expect(sent().payment_intent_data.metadata).toEqual(sent().metadata);
    expect(sent().success_url).toBe("https://iqra.live/plans?purchase=gift");
  });

  it("treats a gift to the buyer's own email as for themselves", async () => {
    await post("/billing/checkout", { product: "pack20", gift: { email: "BUYER@example.com" } });
    expect(sent().metadata).toEqual({ kind: "pack", product: "pack20", userId: "u1" });
  });

  it("refuses a recipient email that isn't one", async () => {
    const res = await post("/billing/checkout", { product: "pack20", gift: { email: "not-an-email" } });
    expect(res.status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("claims a gift with the code from the email", async () => {
    mocks.claimGift.mockResolvedValue({ product: "pack100", fromName: "Yusuf" });
    const res = await post("/gifts/claim", { token: "abc" });
    expect(await res.json()).toEqual({ packName: "100 questions", fromName: "Yusuf" });
    expect(mocks.claimGift).toHaveBeenCalledWith("u1", "abc");
  });

  it("says when a gift link was already used", async () => {
    mocks.claimGift.mockResolvedValue(null);
    expect((await post("/gifts/claim", { token: "abc" })).status).toBe(404);
  });
});
