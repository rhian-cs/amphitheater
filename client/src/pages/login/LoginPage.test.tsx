// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "./LoginPage";
import type { AuthActions, AuthResult } from "../../authActions";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

function actionsWith(overrides: Partial<AuthActions> = {}): AuthActions {
  return {
    needsSetup: async () => false,
    signIn: async (): Promise<AuthResult> => ({ ok: true }),
    setupAccount: async (): Promise<AuthResult> => ({ ok: true }),
    ...overrides,
  };
}

function renderLogin(actions: AuthActions) {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage actions={actions} />} />
        <Route path="/" element={<div>landing sentinel</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LoginPage (3b/3c)", () => {
  it("offers administrator setup while the instance has no accounts", async () => {
    renderLogin(actionsWith({ needsSetup: async () => true }));

    await screen.findByRole("button", { name: "Create administrator account" });
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  });

  it("offers plain sign-in once an account exists", async () => {
    renderLogin(actionsWith({ needsSetup: async () => false }));

    await screen.findByRole("button", { name: "Sign in" });
    expect(
      screen.queryByRole("button", { name: "Create administrator account" }),
    ).toBeNull();
  });

  it("sign-in failures map their code to copy", async () => {
    renderLogin(
      actionsWith({
        signIn: async () => ({
          ok: false,
          code: "INVALID_USERNAME_OR_PASSWORD",
        }),
      }),
    );

    const username = await screen.findByLabelText("Username");
    fireEvent.change(username, { target: { value: "root" } });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Wrong username or password.");
  });

  it("a rejecting sign-in never sticks on Working — copy + retry", async () => {
    // Belt-and-braces path: run() itself threw. The hook must still
    // land on copy and release the form (the real network case is
    // FETCH_FAILED below; a raw throw maps to the generic line).
    const signIn = vi.fn((): Promise<AuthResult> =>
      Promise.reject(new TypeError("Failed to fetch")),
    );

    renderLogin(
      actionsWith({ signIn: signIn as unknown as AuthActions["signIn"] }),
    );

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: "root" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct horse" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Something went wrong/);
    // And the form is usable again, not stuck mid-submit (no
    // jest-dom here — the attribute is the honest check).
    await waitFor(() => {
      expect(
        screen
          .getByRole("button", { name: "Sign in" })
          .hasAttribute("disabled"),
      ).toBe(false);
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(2));
  });

  it("network failure (FETCH_FAILED) names the unreachable server", async () => {
    // The real-world shape: authActions caught the fetch throw.
    renderLogin(
      actionsWith({
        signIn: async () => ({ ok: false, code: "FETCH_FAILED" }),
      }),
    );

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: "root" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct horse" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Couldn't reach the server/);
  });

  it("successful sign-in sends trimmed credentials and navigates home", async () => {
    const signIn = vi.fn(async (): Promise<AuthResult> => ({ ok: true }));

    renderLogin(actionsWith({ signIn: signIn as AuthActions["signIn"] }));

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: " root " },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct horse" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("landing sentinel")).toBeTruthy();
    });
    expect(signIn).toHaveBeenCalledWith("root", "correct horse");
  });

  it("setup submits trimmed username and falls back to it for the name", async () => {
    const setupAccount = vi.fn(async (): Promise<AuthResult> => ({ ok: true }));

    renderLogin(
      actionsWith({
        needsSetup: async () => true,
        setupAccount: setupAccount as AuthActions["setupAccount"],
      }),
    );

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: " root " },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct horse" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Create administrator account" }),
    );

    await waitFor(() => {
      expect(screen.getByText("landing sentinel")).toBeTruthy();
    });
    expect(setupAccount).toHaveBeenCalledWith({
      username: "root",
      password: "correct horse",
      name: undefined,
    });
  });
});
