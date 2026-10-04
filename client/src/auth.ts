import { createAuthClient } from "better-auth/react";
import { adminClient, usernameClient } from "better-auth/client/plugins";

/**
 * The browser half of Better Auth. Same-origin throughout (dev rides
 * the Vite /api proxy), so no baseURL is needed and session cookies
 * just work.
 */
export const authClient = createAuthClient({
  plugins: [usernameClient(), adminClient()],
});

/** Session seam for the UI (mocked in tests): pending → known state. */
export function useSessionUser(): {
  isPending: boolean;
  user: { username: string; name: string; role: string } | null;
} {
  const { data, isPending } = authClient.useSession();

  return {
    isPending,
    user: data?.user
      ? {
          username: data.user.username ?? "",
          name: data.user.name,
          role: data.user.role ?? "user",
        }
      : null,
  };
}

/** Sign out and let useSession refetch behind it. */
export async function signOut(): Promise<void> {
  await authClient.signOut();
}
