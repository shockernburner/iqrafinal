import { useState } from "react";
import { useAppleSignIn, useGoogleSignIn } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppleLogo } from "@/components/apple-sign-in";
import { useToast } from "@/hooks/use-toast";
import { useSignedIn } from "@/hooks/use-signed-in";
import { isCancelled, native } from "@/lib/ios-app";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="h-[18px] w-[18px]">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * "Continue with Apple" and "Continue with Google" inside the iOS app. Both run
 * natively (Apple's sign-in sheet, and Google's page in a secure system browser
 * sheet, since Google blocks its sign-in inside web views) and hand back an ID
 * token, which signs in through the same /auth/apple and /auth/google as the web.
 * Apple's button always shows; Google's only when the server has its iOS client ID.
 */
export function NativeSignIn({ googleIosClientId, mode }: { googleIosClientId: string | null; mode: "signin" | "signup" }) {
  const { toast } = useToast();
  const signedIn = useSignedIn();
  const [sheetOpen, setSheetOpen] = useState<"apple" | "google" | null>(null);

  const failed = (provider: string) => (error: any) =>
    toast({ title: `${provider} sign-in failed`, description: error?.error || error?.data?.error || "Please try again.", variant: "destructive" });
  const appleMutation = useAppleSignIn({ mutation: { onSuccess: (user) => signedIn(user, "Apple"), onError: failed("Apple") } });
  const googleMutation = useGoogleSignIn({ mutation: { onSuccess: (user) => signedIn(user, "Google"), onError: failed("Google") } });
  const busy = sheetOpen !== null || appleMutation.isPending || googleMutation.isPending;

  async function withApple() {
    setSheetOpen("apple");
    try {
      const result = await native<{ idToken: string; name?: string }>("appleSignIn");
      const name = result.name?.trim();
      appleMutation.mutate({ data: { idToken: result.idToken, ...(name ? { name } : {}) } });
    } catch (error) {
      if (!isCancelled(error)) failed("Apple")(null);
    } finally {
      setSheetOpen(null);
    }
  }

  async function withGoogle(clientId: string) {
    setSheetOpen("google");
    try {
      const result = await native<{ idToken: string }>("googleSignIn", { clientId });
      googleMutation.mutate({ data: { credential: result.idToken } });
    } catch (error) {
      if (!isCancelled(error)) failed("Google")(null);
    } finally {
      setSheetOpen(null);
    }
  }

  const spinner = <Loader2 className="h-4 w-4 animate-spin" />;
  return (
    <>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => void withApple()}
          disabled={busy}
          data-testid="button-apple-sign-in"
          className="flex h-11 w-full max-w-[400px] items-center justify-center gap-2 rounded-[6px] bg-black px-3 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-70"
        >
          {sheetOpen === "apple" || appleMutation.isPending ? spinner : <AppleLogo />}
          {mode === "signup" ? "Sign up with Apple" : "Continue with Apple"}
        </button>
      </div>
      {googleIosClientId && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void withGoogle(googleIosClientId)}
            disabled={busy}
            data-testid="button-google-sign-in"
            className="flex h-11 w-full max-w-[400px] items-center justify-center gap-2 rounded-[6px] border border-[#747775] bg-white px-3 text-[15px] font-medium text-[#1F1F1F] transition-opacity hover:opacity-90 disabled:opacity-70"
          >
            {sheetOpen === "google" || googleMutation.isPending ? spinner : <GoogleLogo />}
            {mode === "signup" ? "Sign up with Google" : "Continue with Google"}
          </button>
        </div>
      )}
    </>
  );
}
