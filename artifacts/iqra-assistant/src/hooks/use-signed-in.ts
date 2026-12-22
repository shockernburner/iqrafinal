import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { getGetSessionQueryKey, type AuthUser } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

// What happens once Google or Apple has signed the user in.
export function useSignedIn() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return (user: AuthUser, provider: "Google" | "Apple") => {
    queryClient.setQueryData(getGetSessionQueryKey(), { user });
    toast({ title: "Welcome", description: `Signed in with ${provider}.` });
    setLocation("/");
  };
}
