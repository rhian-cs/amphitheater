import { useMemo } from "react";
import { createAuthClient } from "better-auth/react";
import { adminClient, usernameClient } from "better-auth/client/plugins";

/**
 * The browser half of Better Auth. Same-origin throughout (dev rides
 * the Vite /api proxy), so session cookies just work and no baseURL
 * is named — better-auth resolves it from the page origin.
 */

/** Better-auth refetches the session on every tab refocus by default —
 * pure chatter here: the room socket keys to identity, not fetch state
 * (it latches its session gate), and freshness is already covered by
 * the mount-time fetch plus the cross-tab broadcast better-auth posts
 * on sign-in/sign-out. The one trade: a navbar could show a stale
 * signed-in state until the next navigation if the session expires
 * while the tab sits in the background — acceptable for 7-day tokens. */
const SESSION_OPTIONS = { refetchOnWindowFocus: false };

export const authClient = createAuthClient({
  plugins: [usernameClient(), adminClient()],
  sessionOptions: SESSION_OPTIONS,
});

/** Session seam for the UI (mocked in tests): pending → known state.
 * The `user` projection is memoized — it feeds effect deps, and a
 * fresh object per render would churn those effects forever. */
export function useSessionUser(): {
  isPending: boolean;
  user: { username: string; name: string; role: string } | null;
} {
  const { data, isPending } = authClient.useSession();

  const user = useMemo(
    () =>
      data?.user
        ? {
            username: data.user.username ?? "",
            name: data.user.name,
            role: data.user.role ?? "user",
          }
        : null,
    [data],
  );

  return { isPending, user };
}

/** Sign out and let useSession refetch behind it. */
export async function signOut(): Promise<void> {
  await authClient.signOut();
}
