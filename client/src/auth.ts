import { useMemo } from "react";
import { createAuthClient } from "better-auth/react";
import { adminClient, usernameClient } from "better-auth/client/plugins";
import { isDesktopClient } from "./desktop";
import { apiFetch, clearAuthToken, currentInstanceOrigin } from "./instance";

/**
 * The browser half of Better Auth. Same-origin throughout (dev rides
 * the Vite /api proxy), so session cookies just work. The desktop
 * shell is the one cross-origin caller (5b): its instance origin
 * becomes the baseURL and apiFetch rides every call — bearer token
 * attached, sign-in token captured. The client is a module singleton,
 * so switching instances means reloading the window (documented in
 * 5b; simpler and more honest than hot-swapping auth state).
 */
const instanceOrigin = currentInstanceOrigin();

/** Better-auth refetches the session on every tab refocus by default —
 * pure chatter here: the room socket keys to identity, not fetch state
 * (it latches its session gate), and freshness is already covered by
 * the mount-time fetch plus the cross-tab broadcast better-auth posts
 * on sign-in/sign-out. The one trade: a navbar could show a stale
 * signed-in state until the next navigation if the session expires
 * while the tab sits in the background — acceptable for 7-day tokens. */
const SESSION_OPTIONS = { refetchOnWindowFocus: false };

export const authClient = createAuthClient(
  instanceOrigin === ""
    ? {
        // Better-auth resolves a missing baseURL AT CONSTRUCTION via
        // window.location.origin — and "app://shell" fails its
        // http(s) validation, so a picker-state desktop must name a
        // base. The placeholder is never called: before an instance
        // exists only the picker mounts, and it makes no auth
        // requests. The post-choice reload rebuilds this module
        // against the real instance. Browsers keep the fallback —
        // their origin already is http(s).
        ...(isDesktopClient() ? { baseURL: "http://127.0.0.1" } : {}),
        plugins: [usernameClient(), adminClient()],
        sessionOptions: SESSION_OPTIONS,
      }
    : {
        baseURL: instanceOrigin,
        plugins: [usernameClient(), adminClient()],
        fetchOptions: { customFetchImpl: apiFetch },
        sessionOptions: SESSION_OPTIONS,
      },
);

/** Session seam for the UI (mocked in tests): pending → known state.
 * The `user` projection is memoized — it feeds effect deps
 * (useRoomSocket's token read, audit L3), and a fresh object per
 * render would churn those effects forever. */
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

  // The desktop's bearer token is now dead weight — drop it.
  const origin = currentInstanceOrigin();

  if (origin !== "") await clearAuthToken(origin);
}
