import { authClient } from "./auth";
import { syntheticEmail } from "@amphi/shared/names";
import { apiFetch } from "./instance";

/**
 * The thin, injectable seam between the UI and Better Auth's client.
 * UI components take `AuthActions` so tests drive forms without a
 * server; failure results carry a code, never prose.
 */

export type AuthFailure = { ok: false; code: string };
export type AuthResult = AuthFailure | { ok: true };

export type AuthActions = {
  /** True while the instance has no users (first-run setup). */
  needsSetup(): Promise<boolean>;
  signIn(username: string, password: string): Promise<AuthResult>;
  setupAccount(fields: {
    username: string;
    password: string;
    name?: string;
  }): Promise<AuthResult>;
};

export const authActions: AuthActions = {
  async needsSetup() {
    // apiFetch, not a bare fetch: in the desktop shell a relative
    // URL hits app://shell/api/* and 404s by design (fail loud).
    const response = await apiFetch("/api/setup");

    if (!response.ok) {
      throw new Error(`setup check: ${response.status}`);
    }

    return (await response.json()).needsSetup === true;
  },

  async signIn(username, password) {
    // Better Auth resolves server-side failures as {error} but THROWS
    // on network failure — an uncaught throw here left the form stuck
    // on "Working…" forever. Network failure is a typed failure too.
    try {
      const { error } = await authClient.signIn.username({
        username,
        password,
      });

      return error
        ? { ok: false, code: error.code ?? "UNKNOWN" }
        : { ok: true };
    } catch {
      return { ok: false, code: "FETCH_FAILED" };
    }
  },

  async setupAccount(fields) {
    try {
      const { error } = await authClient.signUp.email({
        username: fields.username,
        password: fields.password,
        name: fields.name ?? fields.username,
        // The server overwrites this; sending it just satisfies the
        // client-side shape before the hook runs.
        email: syntheticEmail(fields.username),
      });

      return error
        ? { ok: false, code: error.code ?? "UNKNOWN" }
        : { ok: true };
    } catch {
      return { ok: false, code: "FETCH_FAILED" };
    }
  },
};
