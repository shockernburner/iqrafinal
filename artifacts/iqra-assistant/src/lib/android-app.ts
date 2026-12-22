/**
 * Whether IQRA is running inside its Android app from Google Play (a Trusted
 * Web Activity: iqra.live opened full screen in Chrome).
 *
 * The app opens every page with ?app=android (android/app/.../LauncherActivity.java).
 * It is remembered in sessionStorage, which belongs to the app's own Chrome tab, so
 * it holds for every page of that visit but never leaks into the user's normal
 * Chrome tabs, which share cookies and localStorage with the app.
 *
 * Google Play only lets the app sell packs through Google Play, so inside the app
 * packs are bought with Play Billing, and Stripe, gifts and donations are hidden.
 */

const KEY = "iqra-android-app";
const PACKAGE = "live.iqra.app";

let cached: boolean | null = null;

export function isAndroidApp(): boolean {
  if (cached !== null) return cached;
  if (typeof window === "undefined") return false;
  let remembered = false;
  try {
    remembered = sessionStorage.getItem(KEY) === "1";
  } catch {
    // Storage blocked: fall back to the launch signals below.
  }
  const params = new URLSearchParams(window.location.search);
  const launched = params.get("app") === "android" || document.referrer.startsWith(`android-app://${PACKAGE}`);
  cached = remembered || launched;
  if (launched) {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      // The flag still holds for this page load.
    }
  }
  return cached;
}

/** Notes the app launch, and takes ?app=android out of the address so shared links stay clean. */
export function rememberAndroidLaunch(): void {
  if (typeof window === "undefined" || !isAndroidApp()) return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("app")) return;
  url.searchParams.delete("app");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}
