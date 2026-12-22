import { describe, it, expect } from "vitest";
import { assetLinks } from "../asset-links";

const A = "AB:".repeat(31) + "CD";
const B = "12:".repeat(31) + "EF";

describe("assetlinks.json", () => {
  it("lists every valid fingerprint for the IQRA app", () => {
    expect(assetLinks(` ${A.toLowerCase()} , ${B}`)).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: "live.iqra.app", sha256_cert_fingerprints: [A, B] },
      },
    ]);
  });

  it("is empty until a fingerprint is set, and skips mistyped ones", () => {
    expect(assetLinks(undefined)).toEqual([]);
    expect(assetLinks("AB:CD, not a fingerprint")).toEqual([]);
  });
});
