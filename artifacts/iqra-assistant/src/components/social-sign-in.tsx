import { useGetAuthConfig } from "@workspace/api-client-react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { AppleSignIn } from "@/components/apple-sign-in";
import { NativeSignIn } from "@/components/native-sign-in";
import { isIosApp } from "@/lib/ios-app";

// "Continue with Google" and "Continue with Apple" buttons plus an "or" divider.
// Each button shows only when the server has its client ID configured, and
// nothing renders when neither is. In the iOS app both sign in natively instead.
export function SocialSignIn({ mode }: { mode: "signin" | "signup" }) {
  // @ts-ignore - generated hook option typing requires queryKey but it is supplied internally
  const { data: config } = useGetAuthConfig({ query: { staleTime: Infinity, retry: false } });
  const googleClientId = config?.googleClientId ?? null;
  const appleClientId = config?.appleClientId ?? null;
  const inIosApp = isIosApp();
  if (!inIosApp && !googleClientId && !appleClientId) return null;

  return (
    <div className="space-y-6 mb-6">
      <div className="space-y-3">
        {inIosApp ? (
          <NativeSignIn googleIosClientId={config?.googleIosClientId ?? null} mode={mode} />
        ) : (
          <>
            {googleClientId && <GoogleSignIn clientId={googleClientId} mode={mode} />}
            {appleClientId && <AppleSignIn clientId={appleClientId} mode={mode} />}
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          or {mode === "signup" ? "sign up" : "sign in"} with email
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
