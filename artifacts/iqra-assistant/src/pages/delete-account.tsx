import { useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useDeleteAccount } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicPage } from "@/components/public-page";
import { useOptionalAuth } from "@/hooks/use-auth";
import { useSeo } from "@/hooks/use-seo";
import { isAndroidApp } from "@/lib/android-app";
import { isIosApp } from "@/lib/ios-app";

/**
 * Deleting an IQRA account. Google Play asks for this both inside the app and at
 * a web address anyone can open (https://iqra.live/delete-account), so the page
 * also explains what happens for visitors who aren't signed in.
 */
export default function DeleteAccount() {
  useSeo({
    title: "Delete your account — IQRA",
    description: "How to delete your IQRA account and the data stored with it.",
    robots: "index, follow",
    canonicalPath: "/delete-account",
  });
  const user = useOptionalAuth()?.user;
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState("");
  const [deleted, setDeleted] = useState(false);
  const remove = useDeleteAccount({
    mutation: {
      onSuccess: () => {
        setDeleted(true);
        queryClient.clear();
      },
    },
  });
  const error = (remove.error as { data?: { error?: string } | null } | null)?.data?.error;

  return (
    <PublicPage width="max-w-3xl">
      <main className="max-w-2xl mx-auto px-4 py-10 space-y-6">
        <h1 className="font-serif text-3xl font-bold">Delete your account</h1>

        {deleted ? (
          <div className="space-y-4" data-testid="delete-account-done">
            <p>Your IQRA account has been deleted. We're sorry to see you go.</p>
            <Button onClick={() => (window.location.href = "/")}>Back to IQRA</Button>
          </div>
        ) : (
          <>
            <section className="space-y-2 text-sm leading-relaxed">
              <h2 className="font-serif text-xl font-semibold">What is deleted</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>Your account: name, email address, password and Google or Apple sign-in.</li>
                <li>All your conversations, and any answers you shared by link.</li>
                <li>Your free questions, and any questions, file credits or voice minutes you have left. These can't be given back after deleting.</li>
              </ul>
              <h2 className="font-serif text-xl font-semibold pt-2">What is kept</h2>
              <p>
                Records of payments and donations, which the law requires us to keep for our accounts. They are no longer
                linked to your account. Deleting your account does not cancel or refund past purchases:{" "}
                {isIosApp()
                  ? "for a purchase made in the iPhone app, ask Apple for a refund at reportaproblem.apple.com."
                  : isAndroidApp()
                    ? "for a purchase made in the Android app, ask Google Play for a refund."
                    : "for a purchase made in the Android app, ask Google Play for a refund, and for one made in the iPhone app, ask Apple."}
              </p>
              <p>Deleting happens straight away and can't be undone.</p>
            </section>

            {user ? (
              <form
                className="rounded-lg border border-border bg-card p-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  remove.mutate({ data: { confirm } });
                }}
              >
                <p className="text-sm">
                  Signed in as <b>{user.email}</b>.
                </p>
                <div className="space-y-1">
                  <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
                  <Input
                    id="delete-confirm"
                    autoComplete="off"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    data-testid="delete-account-confirm"
                  />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={confirm.trim().toUpperCase() !== "DELETE" || remove.isPending}
                  data-testid="delete-account-submit"
                >
                  {remove.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Delete my account
                </Button>
              </form>
            ) : (
              <section className="rounded-lg border border-border bg-card p-4 space-y-2 text-sm">
                <p>
                  <Link href="/login" className="text-primary hover:underline font-medium">
                    Sign in
                  </Link>{" "}
                  to delete your account here, or in the IQRA app under the menu, <b>Delete account</b>.
                </p>
                <p>
                  Can't sign in? Email{" "}
                  <a href="mailto:contact@iqra.live?subject=Delete%20my%20account" className="text-primary hover:underline">
                    contact@iqra.live
                  </a>{" "}
                  from the address you signed up with, and we'll delete your account within 7 days.
                </p>
              </section>
            )}
          </>
        )}
      </main>
    </PublicPage>
  );
}
