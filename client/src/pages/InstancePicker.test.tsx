// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { InstancePicker } from "./InstancePicker";
import {
  clearInstance,
  currentInstanceOrigin,
  forgetInstance,
  listInstances,
  rememberInstance,
} from "../instance";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const DESKTOP: Bridge = fakeDesktopBridge({ appVersion: "9.9.9" });

/** The chooser commits by reloading; jsdom's reload is unimplemented. */
function stubReload() {
  const reload = vi.fn();
  const original = window.location;

  Object.defineProperty(window, "location", {
    value: { ...original, reload },
    writable: true,
    configurable: true,
  });

  return () =>
    Object.defineProperty(window, "location", {
      value: original,
      writable: true,
      configurable: true,
    });
}

function healthy(origin = "https://amphi.example") {
  return vi.fn(
    async () =>
      new Response(
        JSON.stringify({ ok: true, name: "amphitheater", version: "1.0.0" }),
        { status: 200, headers: { "x-probe-origin": origin } },
      ),
  );
}

afterEach(() => {
  delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
  clearInstance();
  for (const origin of listInstances()) forgetInstance(origin);
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderPicker() {
  (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;

  return render(<InstancePicker />);
}

describe("InstancePicker", () => {
  it("offers Connect and names the shell version", () => {
    renderPicker();

    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
    expect(screen.getByText(/v9\.9\.9/)).toBeTruthy();
  });

  it("refuses scheme-less input without any network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "amphi.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toMatch(/doesn't look like a server address/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports unreachable when the probe fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("refused");
      }),
    );
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "https://down.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toMatch(/Couldn't reach/);
  });

  it("rejects a reachable server that isn't Amphitheater", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true, name: "not-us" }), {
            status: 200,
          }),
      ),
    );
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "https://other.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toMatch(/isn't an Amphitheater instance/);
    expect(currentInstanceOrigin()).toBe("");
  });

  it("commits a healthy new instance: probed, remembered, reloaded", async () => {
    const restore = stubReload();
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "https://amphi.example/ignored/path" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() =>
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled(),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://amphi.example/api/health",
      expect.anything(),
    );
    expect(currentInstanceOrigin()).toBe("https://amphi.example");
    expect(listInstances()).toEqual(["https://amphi.example"]);
    restore();
  });

  it("lists saved instances and connects by clicking one", async () => {
    const restore = stubReload();
    rememberInstance("https://saved.example");
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.click(await screen.findByText("https://saved.example"));

    await waitFor(() =>
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled(),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://saved.example/api/health",
      expect.anything(),
    );
    expect(currentInstanceOrigin()).toBe("https://saved.example");
    restore();
  });

  it("marks a saved instance unreachable instead of committing to it", async () => {
    const restore = stubReload();
    rememberInstance("https://down.example");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("refused");
      }),
    );
    renderPicker();

    fireEvent.click(await screen.findByText("https://down.example"));

    expect(await screen.findByText("unreachable")).toBeTruthy();
    expect(currentInstanceOrigin()).toBe("");
    restore();
  });

  it("removes a saved instance from the list", async () => {
    rememberInstance("https://saved.example");
    renderPicker();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://saved.example" }),
    );

    expect(screen.queryByText("https://saved.example")).toBeNull();
    expect(listInstances()).toEqual([]);
  });

  it("banner + continue-anyway appear only in the offline variant", () => {
    renderPicker();

    expect(screen.queryByText(/Continue anyway/)).toBeNull();

    cleanup();
    render(
      <InstancePicker
        offlineOrigin="https://gone.example"
        onDismiss={() => {}}
      />,
    );

    expect(
      screen.getByText("https://gone.example is unreachable"),
    ).toBeTruthy();
    expect(screen.getByText("Continue anyway")).toBeTruthy();
  });
});
