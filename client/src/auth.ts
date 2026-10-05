import { createAuthClient } from "better-auth/react";
import { apiFetch, clearAuthToken, currentInstanceOrigin } from "./instance";
import { adminClient, usernameClient } from "better-auth/client/plugins";

/**
 * The browser half of Better Auth. Same-origin throughout (dev rides
 * the Vite /api proxy), so session cookies just work. The desktop
 * shell is the one cross-origin caller (5b): its instance origin
 * becomes the baseURL and apiFetch rides every call — bearer token
 * attached, sign-in token captured. The client is a module singleton,
 * so switching instances means reloading the window (documented in
 * 5b; simpler and more honest than hot-swapping auth state).
 */
export const authClient = createAuthClient({
  baseURL: currentInstanceOrigin() || undefined,
  plugins: [usernameClient(), adminClient()],
  fetchOptions: { customFetchImpl: apiFetch },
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

  // The desktop's bearer token is now dead weight — drop it.
  const origin = currentInstanceOrigin();

  if (origin !== "") clearAuthToken(origin);
}
