/**
 * Curated attribution (§4.11 layer 2) — the parts license scanners
 * cannot see: code compiled into binaries, vendored runtimes, and
 * things with no npm license field at all. The generated files
 * (client third-party-licenses.txt, desktop/server
 * THIRD_PARTY_NOTICES.txt) cover the npm trees; these entries cover
 * everything else. One UI surface renders them: the About card.
 */

export type CuratedCredit = {
  name: string;
  /** Shown under the name; says what it is and where it lives. */
  note: string;
  /** Renders only in the desktop shell (binary-side things). */
  desktopOnly: boolean;
};

export const CURATED_CREDITS: readonly CuratedCredit[] = [
  {
    name: "Electron & Chromium",
    note: "The desktop shell is an Electron app. Chromium's and Electron's full license texts ship inside the app distribution itself (LICENSES.chromium.html).",
    desktopOnly: true,
  },
  {
    name: "Relay-derived modules",
    note: "Display capture, the per-app audio runtime, and the audio worklet derive from the upstream Relay project, ported with the upstream author's knowledge. Module-level attribution lives in desktop/src/relay/ATTRIBUTION.md; redistribution waits on the upstream license decision.",
    desktopOnly: true,
  },
];
