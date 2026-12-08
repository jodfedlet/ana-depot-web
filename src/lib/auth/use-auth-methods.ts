import { useQuery } from "@tanstack/react-query";
import { type AuthMethods, getAuthMethods } from "./auth-methods";

/**
 * The sign-in methods the Supabase project offers right now (providers enabled in the dashboard appear without a rebuild). `undefined` while the first read is
 * in flight; a failed read resolves to the owner's build-time list (`source: "fallback"`), never to an error screen.
 */
export function useAuthMethods(): AuthMethods | undefined {
  return useQuery({ queryKey: ["auth", "methods"], queryFn: () => getAuthMethods(), staleTime: 0, gcTime: 60_000 }).data;
}
