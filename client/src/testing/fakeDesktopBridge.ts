import type { DesktopBridge } from "@amphi/shared/desktop";

/**
 * A DesktopBridge for jsdom tests: every capability present, every
 * method a spy-shaped no-op. The audio half (5c) records what the
 * client asked for — the assertions live in the tests that care.
 */
export function fakeDesktopBridge(
  overrides: Partial<DesktopBridge> = {},
): DesktopBridge {
  const listeners: Parameters<DesktopBridge["onAudioApps"]>[0][] = [];

  const bridge: DesktopBridge = {
    isDesktop: true,
    platform: "linux",
    appVersion: "0",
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
