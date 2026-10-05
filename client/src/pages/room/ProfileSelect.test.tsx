// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileSelect } from "./ProfileSelect";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const ON_CHANGE = vi.fn();

function option(id: string): HTMLOptionElement {
  const found = screen
    .getByRole("combobox", { name: "Quality" })
    .querySelector(`option[value="${id}"]`);

  if (!found) throw new Error(`no option ${id}`);

  return found as HTMLOptionElement;
}

describe("ProfileSelect", () => {
  it("annotates 1080p60 as best quality on an exactly-1080p screen", () => {
    render(
      <ProfileSelect
        profileId="1080p30"
        onChange={ON_CHANGE}
        capability={{ above1080p: false, exactly1080p: true }}
      />,
    );

    expect(option("1080p60").textContent).toContain("best quality");
  });

  it("keeps every option pickable; 1440p60 holds the static annotation", () => {
    render(
      <ProfileSelect
        profileId="1440p30"
        onChange={ON_CHANGE}
        capability={{ above1080p: false, exactly1080p: false }}
      />,
    );

    // Never disabled — user call. Sub-1080p screen here: 1080p60
    // carries no annotation while 1440p60 keeps its static one.
    expect(option("1440p60").disabled).toBe(false);
    expect(option("1080p60").textContent).not.toContain("best quality");
    expect(option("1440p60").textContent).toContain("best quality");
  });

  it("reports selection changes by id", () => {
    render(
      <ProfileSelect
        profileId="1080p30"
        onChange={ON_CHANGE}
        capability={{ above1080p: false, exactly1080p: false }}
      />,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Quality" }), {
      target: { value: "720p60" },
    });

    expect(ON_CHANGE).toHaveBeenCalledWith("720p60");
  });
});
