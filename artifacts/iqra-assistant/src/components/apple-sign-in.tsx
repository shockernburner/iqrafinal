import { useEffect, useState } from "react";
import { useAppleSignIn } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useSignedIn } from "@/hooks/use-signed-in";

const APPLE_JS_SRC = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";

type AppleSignInResponse = {
  authorization: { id_token: string; code: string; state?: string };
  user?: { email?: string; name?: { firstName?: string; lastName?: string } };
};

declare global {
  interface Window {
    AppleID?: {
      auth: {
        init: (config: {
          clientId: string;
          scope: string;
          redirectURI: string;
          state?: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<AppleSignInResponse>;
      };
    };
  }
}

let appleScriptPromise: Promise<void> | null = null;

function loadAppleScript(): Promise<void> {
  if (window.AppleID?.auth) return Promise.resolve();
  if (!appleScriptPromise) {
    appleScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = APPLE_JS_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        appleScriptPromise = null;
        reject(new Error("Failed to load Sign in with Apple."));
      };
      document.head.appendChild(script);
    });
  }
  return appleScriptPromise;
}

export function AppleLogo() {
  return (
    <svg viewBox="0 0 17 20" aria-hidden="true" className="h-[18px] w-[18px] fill-current">
      <path d="M14.06 10.63c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.75.73 1.05 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.32-3.5zM11.88 4.17c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
    </svg>
  );
}

// A "Sign in with Apple" button in Apple's black style, using Apple's JS in
// popup mode. Apple sends the redirect URI back to the page, so /login must be
// registered as a Return URL on the Services ID. Hides itself if Apple's script
// fails to load.
export function AppleSignIn({ clientId, mode }: { clientId: string; mode: "signin" | "signup" }) {
  const { toast } = useToast();
  const signedIn = useSignedIn();
  const [ready, setReady] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);

  const appleMutation = useAppleSignIn({
    mutation: {
      onSuccess: (user) => signedIn(user, "Apple"),
      onError: (error: any) => {
        toast({
          title: "Apple sign-in failed",
          description: error?.error || "Please try again.",
          variant: "destructive",
        });
      },
    },
  });

  useEffect(() => {
    let cancelled = false;
    loadAppleScript()
      .then(() => {
        if (!cancelled && window.AppleID?.auth) setReady(true);
      })
      .catch(() => {
        if (!cancelled) setScriptFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleClick() {
    const appleId = window.AppleID;
    if (!appleId) return;
    const state = crypto.randomUUID();
    appleId.auth.init({
      clientId,
      scope: "name email",
      redirectURI: `${window.location.origin}/login`,
      state,
      usePopup: true,
    });
    setPopupOpen(true);
    let response: AppleSignInResponse;
    try {
      response = await appleId.auth.signIn();
    } catch (error: any) {
      // Closing the popup or pressing Cancel is not an error worth showing.
      const code = error?.error;
      if (code !== "popup_closed_by_user" && code !== "user_cancelled_authorize") {
        toast({ title: "Apple sign-in failed", description: "Please try again.", variant: "destructive" });
      }
      return;
    } finally {
      setPopupOpen(false);
    }
    if (response.authorization.state !== state || !response.authorization.id_token) {
      toast({ title: "Apple sign-in failed", description: "Please try again.", variant: "destructive" });
      return;
    }
    // Apple sends the name only the first time someone signs in to IQRA.
    const name = [response.user?.name?.firstName, response.user?.name?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    appleMutation.mutate({
      data: { idToken: response.authorization.id_token, ...(name ? { name } : {}) },
    });
  }

  if (scriptFailed) return null;

  const busy = !ready || popupOpen || appleMutation.isPending;
  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        data-testid="button-apple-sign-in"
        className="flex h-10 w-full max-w-[400px] items-center justify-center gap-2 rounded-[4px] bg-black px-3 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-70"
      >
        {appleMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <AppleLogo />}
        {mode === "signup" ? "Sign up with Apple" : "Continue with Apple"}
      </button>
    </div>
  );
}
