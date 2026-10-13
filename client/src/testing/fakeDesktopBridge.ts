import type { DesktopBridge } from "@amphi/shared/desktop";

/**
 * A DesktopBridge for jsdom tests: every capability present, every
 * method a spy-shaped no-op. The audio half (5c) records what the
 * client asked for — the assertions live in the tests that care.
 * The token half (L1) is a real in-memory map — store then read
 * behaves like the shell's vault without Electron.
 */
export function fakeDesktopBridge(
  overrides: Partial<DesktopBridge> = {},
): DesktopBridge {
  const listeners: Parameters<DesktopBridge["onAudioApps"]>[0][] = [];
  const tokens = new Map<string, string>();

  const bridge: DesktopBridge = {
    isDesktop: true,
    platform: "linux",
    appVersion: "0",
    getAuthToken: async (origin) => tokens.get(origin) ?? "",
    storeAuthToken: async (origin, token) => {
      tokens.set(origin, token);
    },
    clearAuthToken: async (origin) => {
      tokens.delete(origin);
    },
    getDesktopNotices: async () => "",
    getAudioApps: async () => [],
    refreshAudioApps: async () => [],
    onAudioApps: (cb) => {
      listeners.push(cb);
      return () => {
        const i = listeners.indexOf(cb);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    startShareAudio: () => {},
    stopShareAudio: () => {},
    setAudioDataHandler: () => {},
    ...overrides,
  };
  return bridge;
}
