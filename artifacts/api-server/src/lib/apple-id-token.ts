import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const APPLE_ISSUER = "https://appleid.apple.com";
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

export type AppleIdentity = { sub: string; email: string | null };

// Verifies a Sign in with Apple identity token: Apple's signature, issuer,
// audience (our Services ID, or the iOS app's bundle ID) and expiry. Returns the email only when Apple
// says it is verified. Throws when the token is not valid.
export async function verifyAppleIdToken(
  idToken: string,
  audience: string | string[],
  keys: JWTVerifyGetKey = appleKeys,
): Promise<AppleIdentity> {
  const { payload } = await jwtVerify(idToken, keys, {
    issuer: APPLE_ISSUER,
    audience,
    algorithms: ["RS256"],
  });
  if (!payload.sub) throw new Error("Apple identity token has no subject.");
  // Apple sends email_verified as either a boolean or the string "true".
  const verified = payload.email_verified === true || payload.email_verified === "true";
  const email = typeof payload.email === "string" && verified ? payload.email.trim().toLowerCase() : null;
  return { sub: payload.sub, email: email || null };
}
