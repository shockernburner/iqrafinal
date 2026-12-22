import { ReactNode } from "react";
import { AppLayout } from "@/components/layout";
import { PublicHeader } from "@/components/public-header";
import { useOptionalAuth } from "@/hooks/use-auth";

// A page anyone can open (donors, sponsors, terms, privacy, not found).
// Signed-in users see it inside the app, with the app's own menu and
// conversations; everyone else sees it under the public header.
export function PublicPage({ children, actions, width }: { children: ReactNode; actions?: ReactNode; width?: string }) {
  const user = useOptionalAuth()?.user;

  if (user?.legalAccepted) {
    return (
      <AppLayout>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </AppLayout>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicHeader width={width}>{actions}</PublicHeader>
      {children}
    </div>
  );
}
