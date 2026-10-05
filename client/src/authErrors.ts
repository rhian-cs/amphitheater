import type { AuthFailure } from "./authActions";

/** Server error codes → copy keys: codes at the logic layer, prose at render. */
const AUTH_FAILURE_COPY_KEYS = {
  INVALID_USERNAME_OR_PASSWORD: "login.errors.invalidCredentials",
  USER_ALREADY_EXISTS: "login.errors.usernameTaken",
  INVALID_USERNAME: "login.errors.invalidUsername",
  FETCH_FAILED: "login.errors.unreachable",
  UNEXPECTED: "login.errors.unexpected",
} as const;

export type AuthFailureCopyKey =
  (typeof AUTH_FAILURE_COPY_KEYS)[keyof typeof AUTH_FAILURE_COPY_KEYS];

/** Unmapped codes fall back to the generic line. */
export function copyKeyForAuthFailure(
  failure: AuthFailure,
): AuthFailureCopyKey {
  return (
    AUTH_FAILURE_COPY_KEYS[
      failure.code as keyof typeof AUTH_FAILURE_COPY_KEYS
    ] ?? AUTH_FAILURE_COPY_KEYS.UNEXPECTED
  );
}
