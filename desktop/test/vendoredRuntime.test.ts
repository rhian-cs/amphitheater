import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

/**
 * The vendored @relay/audio runtime must be COMPLETE from a fresh
 * git checkout. The 0.1.0/0.1.1 AppImages shipped audio-dead
 * ("app audio unavailable … valid 'main' entry") because
 * .gitignore's bare `dist/` rule kept vendor/relay-audio/dist out
 * of git — the files existed on the dev machine, so every local
 * build worked while CI checkouts packed a hollow package.
 *
 * Resolution, not loading: require.resolve walks package.json's
 * `main` and throws exactly the wild error when the entry is
 * missing — and never dlopens the addon or touches PipeWire
 * (dist/index.js loads the native binary at module scope).
 */
describe("vendored @relay/audio runtime", () => {
  it("resolves its main entry from a fresh checkout", () => {
    const require = createRequire(import.meta.url);

    const entry = require.resolve("@relay/audio");

    expect(existsSync(entry)).toBe(true);
  });
});
