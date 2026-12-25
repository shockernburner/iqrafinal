import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useLogin, getGetSessionQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/password-input";
import { SocialSignIn } from "@/components/social-sign-in";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import logoPng from "@/assets/logo.png";
import { PublicHeader } from "@/components/public-header";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { useSeo } from "@/hooks/use-seo";

const loginSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address." }),
  password: z.string().min(1, { message: "Password is required." }),
});

export default function Login() {
  useSeo({
    title: "Sign In — IQRA",
    description: "Sign in to your IQRA account to continue your conversations on Islamic ethics and leadership.",
    robots: "noindex, follow",
    canonicalPath: "/login",
  });
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const loginMutation = useLogin({
    mutation: {
      onSuccess: (user) => {
        queryClient.setQueryData(getGetSessionQueryKey(), { user });
        toast({ title: "Welcome back", description: "Successfully signed in." });
        setLocation("/");
      },
      onError: (error: any) => {
        toast({ 
          title: "Sign in failed", 
          description: error?.error || "Please check your credentials and try again.", 
          variant: "destructive" 
        });
      }
    }
  });

  function onSubmit(values: z.infer<typeof loginSchema>) {
    loginMutation.mutate({ data: values });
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
            <CardTitle className="font-serif text-2xl">Sign In</CardTitle>
            <CardDescription>Continue with Google or Apple, or sign in with your email and password</CardDescription>
          </CardHeader>
          <CardContent>
            <SocialSignIn mode="signin" />
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input type="email" autoComplete="username" placeholder="name@example.com" {...field} className="bg-background" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Password</FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="current-password" placeholder="••••••••" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end -mt-2">
                  <Link href="/forgot-password" className="text-sm text-primary font-medium hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <Button type="submit" className="w-full font-medium" disabled={loginMutation.isPending}>
                  {loginMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Sign In
                </Button>
              </form>
            </Form>
          </CardContent>
          <CardFooter className="flex justify-center border-t border-border/50 pt-6">
            <p className="text-sm text-muted-foreground">
              Don't have an account?{" "}
              <Link href="/register" className="text-primary font-medium hover:underline">
                Create one
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
      </div>
    </div>
  );
}
