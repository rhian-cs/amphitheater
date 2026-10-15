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
import { stubJsdomDialog } from "../testing/jsdomDialog";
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

// ConfirmDialog needs showModal/close in jsdom.
stubJsdomDialog();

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
  it("offers Add and names the shell version", () => {
    renderPicker();

    expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
    expect(screen.getByText(/v9\.9\.9/)).toBeTruthy();
  });

  it("refuses scheme-less input without any network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "amphi.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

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

  it("lists saved instances and connects via the row's Connect button", async () => {
    const restore = stubReload();
    rememberInstance("https://saved.example");
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    // The row itself is inert text — clicking it does nothing.
    fireEvent.click(await screen.findByText("https://saved.example"));
    expect(
      (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
        .reload,
    ).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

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

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    expect(await screen.findByText("unreachable")).toBeTruthy();
    expect(currentInstanceOrigin()).toBe("");
    restore();
  });

  it("removes a saved instance behind the confirm, cancel keeps it", async () => {
    rememberInstance("https://saved.example");
    renderPicker();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://saved.example" }),
    );

    // Removal asks first (D3).
    expect(
      screen.getByText(/Forget https:\/\/saved\.example\?/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("https://saved.example")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://saved.example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.queryByText("https://saved.example")).toBeNull();
    expect(listInstances()).toEqual([]);
  });

  it("asks before committing a non-loopback http instance (L2)", async () => {
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "http://lan.example:8080" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    // The confirm arrives before any probe leaves the building,
    // naming the exact origin it would talk to.
    expect(
      screen.getByText(/travel across the network unencrypted/),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(currentInstanceOrigin()).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("commits the http instance after the confirm", async () => {
    const restore = stubReload();
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "http://lan.example:8080" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Connect anyway" }),
    );

    await waitFor(() =>
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled(),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "http://lan.example:8080/api/health",
      expect.anything(),
    );
    expect(currentInstanceOrigin()).toBe("http://lan.example:8080");
    restore();
  });

  it("loopback http needs no confirm — nothing leaves the machine", async () => {
    const restore = stubReload();
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "http://localhost:4318" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled(),
    );

    expect(screen.queryByRole("button", { name: "Connect anyway" })).toBeNull();
    restore();
  });

  it("saved http rows connect without nagging — the add gate was the choice", async () => {
    const restore = stubReload();
    rememberInstance("http://lan.example:8080");
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    renderPicker();

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() =>
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled(),
    );

    expect(screen.queryByRole("button", { name: "Connect anyway" })).toBeNull();
    restore();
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
