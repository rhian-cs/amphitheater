// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Popover } from "./Popover";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

function renderPopover() {
  return render(
    <Popover label="Concern" buttonContent={<>badge</>}>
      panel body
    </Popover>,
  );
}

describe("Popover (D4)", () => {
  it("starts closed; the toggle opens the named dialog", () => {
    renderPopover();

    expect(screen.queryByText("panel body")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Concern" }));

    expect(screen.getByRole("dialog", { name: "Concern" })).toBeTruthy();
    expect(screen.getByText("panel body")).toBeTruthy();
  });

  it("aria-expanded tracks the state; a second click closes", () => {
    renderPopover();
    const button = screen.getByRole("button", { name: "Concern" });

    expect(button.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape closes an open panel", () => {
    renderPopover();

    fireEvent.click(screen.getByRole("button", { name: "Concern" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a pointer-down outside the popover closes it", () => {
    renderPopover();

    fireEvent.click(screen.getByRole("button", { name: "Concern" }));
    // The listener sits on document; anything outside the root closes.
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a disabled trigger stays put and never opens", () => {
    render(
      <Popover label="Concern" buttonContent={<>badge</>} disabled>
        panel body
      </Popover>,
    );

    const button = screen.getByRole("button", {
      name: "Concern",
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);

    fireEvent.click(button);

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
