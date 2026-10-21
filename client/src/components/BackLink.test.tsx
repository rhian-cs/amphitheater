// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { BackLink } from "./BackLink";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

/** A stub page shaped like the real ones: a BackLink plus a marker. */
function PageWithBack({
  marker,
  backLabel,
  backTo,
}: {
  marker: string;
  backLabel: string;
  backTo: string;
}) {
  return (
    <main>
      <BackLink to={backTo} label={backLabel} />
      <p>{marker}</p>
    </main>
  );
}

function renderBackLinks(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/" element={<p>home-stub</p>} />
        <Route
          path="/settings"
          element={
            <PageWithBack marker="settings-stub" backLabel="Back" backTo="/" />
          }
        />
        <Route
          path="/about"
          element={
            <PageWithBack
              marker="about-stub"
              backLabel="Settings"
              backTo="/settings"
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("BackLink", () => {
  it("with app history: goes back to the page the user came from", () => {
    renderBackLinks(["/", "/settings"]);

    fireEvent.click(screen.getByRole("link", { name: "Back" }));

    expect(screen.getByText("home-stub")).toBeTruthy();
  });

  it("deep-linked (first history entry): falls through to the fixed parent", () => {
    renderBackLinks(["/about"]);

    fireEvent.click(screen.getByRole("link", { name: "Settings" }));

    expect(screen.getByText("settings-stub")).toBeTruthy();
  });

  // The reported bug: About's back was a pushed /settings link, so
  // Settings' history-back landed on /about again — endless
  // ping-pong, home unreachable via the back affordances.
  it("settings → about → back → back reaches home, no ping-pong", () => {
    renderBackLinks(["/", "/settings", "/about"]);

    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    expect(screen.getByText("settings-stub")).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: "Back" }));

    expect(screen.getByText("home-stub")).toBeTruthy();
  });
});
