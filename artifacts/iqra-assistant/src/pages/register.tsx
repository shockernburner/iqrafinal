import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRegister, getGetSessionQueryKey } from "@workspace/api-client-react";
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

const registerSchema = z
  .object({
    name: z.string().min(2, { message: "Name must be at least 2 characters." }),
    email: z.string().email({ message: "Please enter a valid email address." }),
    password: z.string().min(12, { message: "Password must be at least 12 characters." }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords do not match.",
    path: ["confirm"],
  });

export default function Register() {
  useSeo({
    title: "Create Account — IQRA",
    description: "Create a free IQRA account to start receiving guidance rooted in traditional Islamic ethics and leadership texts.",
    robots: "noindex, follow",
    canonicalPath: "/register",
  });
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirm: "",
    },
  });

  const registerMutation = useRegister({
    mutation: {
      onSuccess: (user) => {
        queryClient.setQueryData(getGetSessionQueryKey(), { user });
        toast({ title: "Account created", description: "Welcome to IQRA." });
        setLocation("/");
      },
      onError: (error: any) => {
        toast({ 
          title: "Registration failed", 
          description: error?.error || "Please check your details and try again.", 
          variant: "destructive" 
        });
      }
    }
  });

  function onSubmit({ name, email, password }: z.infer<typeof registerSchema>) {
    registerMutation.mutate({ data: { name, email, password } });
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
            <CardTitle className="font-serif text-2xl">Create Account</CardTitle>
            <CardDescription>Join to start your journey of reflection — sign up with Google or Apple, no password needed</CardDescription>
          </CardHeader>
          <CardContent>
            <SocialSignIn mode="signup" />
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full Name</FormLabel>
                      <FormControl>
                        <Input placeholder="Hamza Yusuf" {...field} className="bg-background" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input type="email" autoComplete="email" placeholder="name@example.com" {...field} className="bg-background" />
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
                        <PasswordInput autoComplete="new-password" placeholder="At least 12 characters" {...field} />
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
                      <FormLabel>Confirm Password</FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="new-password" placeholder="Re-enter your password" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full font-medium" disabled={registerMutation.isPending}>
                  {registerMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Account
                </Button>
              </form>
            </Form>
          </CardContent>
          <CardFooter className="flex justify-center border-t border-border/50 pt-6">
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="text-primary font-medium hover:underline">
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
      </div>
    </div>
  );
}
