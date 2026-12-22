import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetBillingStatusQueryKey, useClaimGift } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";

// The code from a gift email's link waits here while the recipient signs up or signs in.
const KEY = "iqra_gift_token";
const EVENT = "iqra-gift-token";

export function keepGiftToken(token: string) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Private browsing without storage: the claim below still runs if they are signed in.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: token }));
}

function storedGiftToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function forgetGiftToken() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to forget
  }
}

/** Adds a waiting gift to the account as soon as someone is signed in, wherever they land. */
export function GiftClaimer() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();
  const claiming = useRef<string | null>(null);
  const claim = useClaimGift({
    mutation: {
      onSuccess: (gift) => {
        forgetGiftToken();
        void queryClient.invalidateQueries({ queryKey: getGetBillingStatusQueryKey() });
        toast({ title: "Your gift is on your account", description: `${gift.fromName} gave you ${gift.packName}.` });
      },
      onError: (error) => {
        forgetGiftToken();
        const message = (error as { data?: { error?: string } | null }).data?.error;
        toast({ title: "Could not add the gift", description: message ?? "Please open the link in the email again.", variant: "destructive" });
      },
      onSettled: () => {
        claiming.current = null;
        if (window.location.pathname.endsWith("/gift")) setLocation("/");
      },
    },
  });

  useEffect(() => {
    if (!user) return;
    const run = (token: string | null) => {
      if (!token || claiming.current === token) return;
      claiming.current = token;
      claim.mutate({ data: { token } });
    };
    run(storedGiftToken());
    const onToken = (event: Event) => run((event as CustomEvent<string>).detail);
    window.addEventListener(EVENT, onToken);
    return () => window.removeEventListener(EVENT, onToken);
    // `claim` changes every render; the effect only needs to rerun for a new user or page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, location]);

  return null;
}
