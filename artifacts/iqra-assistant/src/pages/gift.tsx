import { useEffect } from "react";
import { Link, useSearch } from "wouter";
import { Gift, Loader2 } from "lucide-react";
import logoPng from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { keepGiftToken } from "@/components/gift-claimer";
import { useAuth } from "@/hooks/use-auth";
import { useSeo } from "@/hooks/use-seo";

/** Where a gift email's link lands. The gift is added by GiftClaimer once the visitor is signed in. */
export default function GiftPage() {
  useSeo({
    title: "Your gift — IQRA",
    description: "Someone has given you a gift on IQRA.",
    robots: "noindex, nofollow",
    canonicalPath: "/gift",
  });
  const token = new URLSearchParams(useSearch()).get("token") ?? "";
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (token) keepGiftToken(token);
  }, [token]);

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-8">
          <Link href="/" aria-label="IQRA home" data-testid="link-logo-home">
            <img src={logoPng} alt="IQRA" className="w-16 h-16 rounded-full mb-4 shadow-md" />
          </Link>
          <h1 className="font-serif text-3xl font-bold text-foreground">IQRA</h1>
        </div>
        <Card className="border-border/50 shadow-lg shadow-primary/5">
          <CardHeader>
            <CardTitle className="font-serif text-2xl flex items-center gap-2">
              <Gift className="w-6 h-6 text-primary" /> You've received a gift
            </CardTitle>
            <CardDescription>
              {!token
                ? "This gift link is incomplete. Please open the link in your email again."
                : user
                  ? "Adding the gift to your account…"
                  : "Create your free account, or sign in if you already have one. The gift is added to your account straight away."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {token && (isLoading || user) ? (
              <div className="flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : token ? (
              <div className="space-y-3">
                <Button asChild className="w-full" data-testid="gift-register">
                  <Link href="/register">Create free account</Link>
                </Button>
                <Button asChild variant="outline" className="w-full" data-testid="gift-login">
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
