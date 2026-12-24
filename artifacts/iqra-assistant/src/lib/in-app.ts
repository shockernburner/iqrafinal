import { isAndroidApp } from "@/lib/android-app";
import { isIosApp } from "@/lib/ios-app";

/**
 * Whether IQRA is running inside one of its store apps (Google Play or the App Store).
 * Both stores allow digital goods to be sold only through their own billing, so in
 * either app Stripe checkout, gifts and donation links are hidden, and neither app
 * points to the other store.
 */
export function isStoreApp(): boolean {
  return isAndroidApp() || isIosApp();
}
