import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const mocks = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  query: vi.fn(),
  recordDonationFromSession: vi.fn(),
  sendDonationThankYouEmail: vi.fn(),
  fulfilCheckout: vi.fn(),
  syncSubscription: vi.fn(),
}));

vi.mock("@workspace/db", () => ({ pool: { query: mocks.query } }));
vi.mock("../../lib/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../lib/stripe-client", () => ({ getStripe: () => ({ webhooks: { constructEvent: mocks.constructEvent } }) }));
vi.mock("../../lib/email", () => ({ sendDonationThankYouEmail: mocks.sendDonationThankYouEmail }));
vi.mock("../../lib/donations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/donations")>()),
  recordDonationFromSession: mocks.recordDonationFromSession,
}));
vi.mock("../../lib/billing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/billing")>()),
  fulfilCheckout: mocks.fulfilCheckout,
  syncSubscription: mocks.syncSubscription,
}));

describe("Stripe webhook", () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    const express = (await import("express")).default;
    const router = (await import("../stripe-webhook.js")).default;
    const app = express();
    app.use("/hook", express.raw({ type: "application/json" }), router);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });

  afterAll(() => server?.close());

  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.query.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  async function deliver(event: unknown) {
    mocks.constructEvent.mockReturnValue(event);
    const res = await fetch(base, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": "t=1" }, body: "{}" });
    expect(res.status).toBe(200);
  }

  const checkout = (metadata: Record<string, string>) => ({
    id: "evt_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_1", amount_total: 200, currency: "usd", metadata, customer_details: { email: "a@example.com" } } },
  });

  it("fulfils a question pack and doesn't record it as a donation", async () => {
    await deliver(checkout({ kind: "pack", product: "pack20", userId: "u1", amount_usd: "2" }));
    expect(mocks.fulfilCheckout).toHaveBeenCalledTimes(1);
    expect(mocks.recordDonationFromSession).not.toHaveBeenCalled();
    expect(mocks.sendDonationThankYouEmail).not.toHaveBeenCalled();
    expect(JSON.parse(mocks.query.mock.calls[0]![1][2])).toMatchObject({ sessionId: "cs_1", kind: "pack" });
  });

  it("fulfils Plus the same way", async () => {
    await deliver(checkout({ kind: "plus", product: "plus_yearly", userId: "u1" }));
    expect(mocks.fulfilCheckout).toHaveBeenCalledTimes(1);
    expect(mocks.recordDonationFromSession).not.toHaveBeenCalled();
  });

  it("still records a donation and thanks the donor", async () => {
    await deliver(checkout({ userId: "u1", amount_usd: "25" }));
    expect(mocks.recordDonationFromSession).toHaveBeenCalledTimes(1);
    expect(mocks.sendDonationThankYouEmail).toHaveBeenCalledWith("a@example.com", 2500);
    expect(mocks.fulfilCheckout).not.toHaveBeenCalled();
    expect(JSON.parse(mocks.query.mock.calls[0]![1][2])).toMatchObject({ kind: "donation" });
  });

  it.each(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"])(
    "keeps Plus in step on %s",
    async (type) => {
      await deliver({ id: "evt_2", type, data: { object: { id: "sub_1" } } });
      expect(mocks.syncSubscription).toHaveBeenCalledWith({ id: "sub_1" });
    },
  );
});
