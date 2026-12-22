/** The Android app's package name: fixed for ever once the app is on Google Play. */
export const ANDROID_PACKAGE_NAME = process.env.ANDROID_PACKAGE_NAME || "live.iqra.app";

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/u;

/**
 * The Digital Asset Links file served at https://iqra.live/.well-known/assetlinks.json.
 * It tells Android that the IQRA app may open iqra.live full screen, with no
 * browser bar (a Trusted Web Activity). ANDROID_CERT_SHA256 lists the SHA-256
 * fingerprints of the keys that sign the app, separated by commas: the "App
 * signing key" from Play Console (Test and release → App integrity), and the
 * upload key for builds installed by hand. Without it the app still opens, but
 * shows a browser bar at the top.
 */
export function assetLinks(env: string | undefined = process.env.ANDROID_CERT_SHA256): unknown[] {
  const fingerprints = (env ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => FINGERPRINT.test(value));
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE_NAME, sha256_cert_fingerprints: fingerprints },
    },
  ];
}
