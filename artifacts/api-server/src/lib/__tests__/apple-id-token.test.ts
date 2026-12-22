import { describe, it, expect, beforeAll } from "vitest";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from "jose";
import { APPLE_ISSUER, verifyAppleIdToken } from "../apple-id-token";

const AUD = "live.iqra.signin";

describe("verifyAppleIdToken", () => {
  let keys: JWTVerifyGetKey;
  let sign: (claims: Record<string, unknown>, opts?: { iss?: string; aud?: string; exp?: string }) => Promise<string>;
  let otherKey: CryptoKey;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    otherKey = (await generateKeyPair("RS256")).privateKey;
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
    keys = createLocalJWKSet({ keys: [jwk] });
    sign = (claims, opts = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(opts.iss ?? APPLE_ISSUER)
        .setAudience(opts.aud ?? AUD)
        .setSubject("001234.abc")
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? "5m")
        .sign(privateKey);
  });

  it("returns the subject and a verified email (string or boolean flag)", async () => {
    await expect(
      verifyAppleIdToken(await sign({ email: "A@Example.com", email_verified: "true" }), AUD, keys),
    ).resolves.toEqual({ sub: "001234.abc", email: "a@example.com" });
    await expect(
      verifyAppleIdToken(await sign({ email: "x@privaterelay.appleid.com", email_verified: true }), AUD, keys),
    ).resolves.toEqual({ sub: "001234.abc", email: "x@privaterelay.appleid.com" });
  });

  it("drops an unverified or missing email", async () => {
    await expect(verifyAppleIdToken(await sign({ email: "a@example.com", email_verified: "false" }), AUD, keys))
      .resolves.toEqual({ sub: "001234.abc", email: null });
    await expect(verifyAppleIdToken(await sign({}), AUD, keys)).resolves.toEqual({ sub: "001234.abc", email: null });
  });

  it("rejects the wrong audience, issuer, an expired token or a foreign signature", async () => {
    await expect(verifyAppleIdToken(await sign({}, { aud: "other.app" }), AUD, keys)).rejects.toThrow();
    await expect(verifyAppleIdToken(await sign({}, { iss: "https://evil.example" }), AUD, keys)).rejects.toThrow();
    await expect(verifyAppleIdToken(await sign({}, { exp: "-1m" }), AUD, keys)).rejects.toThrow();
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(APPLE_ISSUER)
      .setAudience(AUD)
      .setSubject("001234.abc")
      .setExpirationTime("5m")
      .sign(otherKey);
    await expect(verifyAppleIdToken(forged, AUD, keys)).rejects.toThrow();
  });
});
