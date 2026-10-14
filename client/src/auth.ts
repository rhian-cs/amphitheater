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
      }
    : {
        baseURL: instanceOrigin,
        plugins: [usernameClient(), adminClient()],
        fetchOptions: { customFetchImpl: apiFetch },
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
