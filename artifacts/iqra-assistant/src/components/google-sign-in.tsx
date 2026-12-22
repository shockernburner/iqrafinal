import { useEffect, useRef, useState } from "react";
import { useGoogleSignIn } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useSignedIn } from "@/hooks/use-signed-in";

const GSI_SRC = "https://accounts.google.com/gsi/client";

type GoogleCredentialResponse = { credential?: string };
type GoogleAccountsId = {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: "popup" | "redirect";
    context?: "signin" | "signup" | "use";
  }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

let gsiScriptPromise: Promise<void> | null = null;

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiScriptPromise = null;
        reject(new Error("Failed to load Google sign-in."));
      };
      document.head.appendChild(script);
    });
  }
  return gsiScriptPromise;
}

// Google's own "Continue with Google" button. Hides itself if Google's script
// fails to load.
export function GoogleSignIn({ clientId, mode }: { clientId: string; mode: "signin" | "signup" }) {
  const { toast } = useToast();
  const signedIn = useSignedIn();
  const containerRef = useRef<HTMLDivElement>(null);
  const [scriptFailed, setScriptFailed] = useState(false);

  const googleMutation = useGoogleSignIn({
    mutation: {
      onSuccess: (user) => signedIn(user, "Google"),
      onError: (error: any) => {
        toast({
          title: "Google sign-in failed",
          description: error?.error || "Please try again.",
          variant: "destructive",
        });
      },
    },
  });

  // Keep the latest mutate in a ref so the GIS callback (registered once) never goes stale.
  const mutateRef = useRef(googleMutation.mutate);
  mutateRef.current = googleMutation.mutate;

  useEffect(() => {
    let cancelled = false;
    loadGsiScript()
      .then(() => {
        const container = containerRef.current;
        const gsi = window.google?.accounts?.id;
        if (cancelled || !container || !gsi) return;
        gsi.initialize({
          client_id: clientId,
          ux_mode: "popup",
          context: mode === "signup" ? "signup" : "signin",
          callback: (response) => {
            if (response.credential) {
              mutateRef.current({ data: { credential: response.credential } });
            }
          },
        });
        container.innerHTML = "";
        gsi.renderButton(container, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: mode === "signup" ? "signup_with" : "continue_with",
          logo_alignment: "center",
          width: Math.min(container.clientWidth || 400, 400),
        });
      })
      .catch(() => {
        if (!cancelled) setScriptFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, mode]);

  if (scriptFailed) return null;

  return (
    <div className="relative flex justify-center min-h-[44px]">
      <div ref={containerRef} className="w-full flex justify-center" />
      {googleMutation.isPending && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/70 rounded-md">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      )}
    </div>
  );
}
