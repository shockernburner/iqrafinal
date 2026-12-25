/**
 * Whether IQRA is running inside its iOS app from the App Store, and the bridge
 * to the app's native code (ios/IQRA/Bridge.swift).
 *
 * The iOS app shows iqra.live in a web view. It adds "IQRAiOS/<version>" to the
 * browser's user agent and a message handler named "iqra", which answers each
 * message with a reply (a promise in JavaScript). Both must be there, so a normal
 * Safari visit is never mistaken for the app.
 *
 * Apple only lets the app sell packs through In-App Purchase, so inside the app
 * packs are bought with the App Store, and Stripe, gifts and donations are hidden.
 * Google blocks its sign-in page inside web views, so Google and Apple sign-in run
 * natively in the app and hand the website an ID token.
 */

type NativeHandler = { postMessage(message: { action: string; [key: string]: unknown }): Promise<unknown> };

declare global {
  interface Window {
    webkit?: { messageHandlers?: { iqra?: NativeHandler } };
  }
}

let cached: boolean | null = null;

export function isIosApp(): boolean {
  if (cached !== null) return cached;
  if (typeof window === "undefined") return false;
  cached = /\bIQRAiOS\/\d/u.test(navigator.userAgent) && !!window.webkit?.messageHandlers?.iqra;
  return cached;
}

/** The person closed Apple's or Google's sheet without finishing. Not an error worth showing. */
export const CANCELLED = "cancelled";

/** Asks the iOS app to do something natively. Rejects with an Error whose message is the app's reason. */
export async function native<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const handler = window.webkit?.messageHandlers?.iqra;
  if (!handler) throw new Error("Not in the IQRA iOS app.");
  try {
    return (await handler.postMessage({ action, ...payload })) as T;
  } catch (error) {
    // WebKit turns the app's error reply into a plain string or an Error.
    throw new Error(error instanceof Error ? error.message : String(error));
  }
}

export function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.message === CANCELLED;
}
