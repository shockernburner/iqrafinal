import { describe, it, expect, beforeEach, vi } from "vitest";
import type Stripe from "stripe";

const mocks = vi.hoisted(() => ({ addPackCredits: vi.fn(), sendPackReceiptEmail: vi.fn() }));
vi.mock("../entitlements", () => ({ addPackCredits: mocks.addPackCredits }));
vi.mock("../email", () => ({ sendPackReceiptEmail: mocks.sendPackReceiptEmail }));
vi.mock("../logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@workspace/db", () => ({ pool: {} }));
vi.mock("../gifts", () => ({ fulfilGift: vi.fn() }));

const { fulfilCheckout } = await import("../billing");
const { renderPackReceiptEmailHtml } = await vi.importActual<typeof import("../email")>("../email");

const session = (overrides: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id: "cs_1",
    payment_status: "paid",
    amount_total: 1499,
    created: Date.UTC(2026, 11, 22) / 1000,
    customer_details: { email: "buyer@example.com" },
    metadata: { kind: "pack", product: "pack20", userId: "u1" },
    ...overrides,
  }) as unknown as Stripe.Checkout.Session;

describe("pack receipt", () => {
  beforeEach(() => {
    mocks.addPackCredits.mockReset();
    mocks.sendPackReceiptEmail.mockReset();
  });

  it("emails the buyer a receipt when the credits are added", async () => {
    mocks.addPackCredits.mockResolvedValue(true);
    await fulfilCheckout(session());
    expect(mocks.sendPackReceiptEmail).toHaveBeenCalledWith("buyer@example.com", {
      packName: "IQRA: 20 questions",
      amountCents: 1499,
      paidAt: new Date(Date.UTC(2026, 11, 22)),
    });
  });

  it("sends no second receipt when Stripe repeats the event", async () => {
    mocks.addPackCredits.mockResolvedValue(false);
    await fulfilCheckout(session());
    expect(mocks.sendPackReceiptEmail).not.toHaveBeenCalled();
  });

  it("sends nothing for an unpaid session", async () => {
    await fulfilCheckout(session({ payment_status: "unpaid" }));
    expect(mocks.addPackCredits).not.toHaveBeenCalled();
    expect(mocks.sendPackReceiptEmail).not.toHaveBeenCalled();
  });

  it("says who the pack is for and escapes it", () => {
    const self = renderPackReceiptEmailHtml({ packName: "IQRA: 20 questions", amountCents: 1499, paidAt: new Date(Date.UTC(2026, 11, 22)) });
    expect(self).toContain("For you");
    expect(self).toContain("$14.99");
    expect(self).toContain("December 22, 2026");
    const gift = renderPackReceiptEmailHtml({ packName: "IQRA: 20 questions", amountCents: 1499, paidAt: new Date(), giftFor: "<b>Amina</b>" });
    expect(gift).toContain("Gift for &lt;b&gt;Amina&lt;/b&gt;");
    expect(gift).not.toContain("<b>Amina</b>");
  });
});
