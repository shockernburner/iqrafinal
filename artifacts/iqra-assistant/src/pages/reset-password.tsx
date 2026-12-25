import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useResetPassword, getGetSessionQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch, Link } from "wouter";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import logoPng from "@/assets/logo.png";
import { PublicHeader } from "@/components/public-header";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeo } from "@/hooks/use-seo";

const resetSchema = z
  .object({
    password: z.string().min(12, { message: "Password must be at least 12 characters." }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords do not match.",
    path: ["confirm"],
  });

export default function ResetPassword() {
  useSeo({
    title: "Set a New Password — IQRA",
    description: "Choose a new password for your IQRA account.",
    robots: "noindex, follow",
    canonicalPath: "/reset-password",
  });
  const [, setLocation] = useLocation();
  const search = useSearch();
  const token = new URLSearchParams(search).get("token") ?? "";
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: "", confirm: "" },
  });

  const resetMutation = useResetPassword({
    mutation: {
      onSuccess: (user) => {
        queryClient.setQueryData(getGetSessionQueryKey(), { user });
        toast({ title: "Password updated", description: "You're now signed in." });
        setLocation("/");
      },
      onError: (error: any) => {
        toast({
          title: "Could not reset password",
          description: error?.error || "This reset link may be invalid or expired. Request a new one.",
          variant: "destructive",
        });
      },
    },
  });

  function onSubmit(values: z.infer<typeof resetSchema>) {
    resetMutation.mutate({ data: { token, password: values.password } });
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <PublicHeader width="max-w-6xl" />
      <div className="flex-1 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-8">
          <Link href="/" aria-label="IQRA home" data-testid="link-logo-home">
            <img src={logoPng} alt="IQRA" className="w-16 h-16 rounded-full mb-4 shadow-md" />
          </Link>
          <h1 className="font-serif text-3xl font-bold text-foreground">IQRA</h1>
          <p className="text-muted-foreground mt-2 text-center">Classical wisdom for principled decisions</p>
        </div>

        <Card className="border-border/50 shadow-lg shadow-primary/5">
          <CardHeader>
            <CardTitle className="font-serif text-2xl">Set a new password</CardTitle>
            <CardDescription>Choose a strong password of at least 12 characters.</CardDescription>
          </CardHeader>
          <CardContent>
            {token ? (
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>New password</FormLabel>
                        <FormControl>
                          <PasswordInput autoComplete="new-password" placeholder="••••••••••••" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="confirm"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Confirm password</FormLabel>
                        <FormControl>
                          <PasswordInput autoComplete="new-password" placeholder="••••••••••••" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button type="submit" className="w-full font-medium" disabled={resetMutation.isPending}>
                    {resetMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Update password
                  </Button>
                </form>
              </Form>
            ) : (
              <div className="text-center space-y-4">
                <CardDescription>
                  This reset link is missing or invalid. Please request a new one.
                </CardDescription>
                <Button asChild className="w-full">
                  <Link href="/forgot-password">Request a new link</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}
