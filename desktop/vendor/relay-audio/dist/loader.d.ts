/**
 * Resolves the native addon for the current platform.
 *
 * Strategy: prefer a committed prebuilt binary under
 *   prebuilds/<platform>-<arch>/relay_audio.node
 * (N-API is ABI-stable, so one binary per platform+arch serves every Node and
 * Electron version). If no prebuilt is present, fall back to a cmake-js source
 * build at build/Release/relay_audio.node — used during development and on any
 * platform/arch that doesn't yet ship a prebuilt.
 *
 * Returns the raw module; index.ts types it via NativeBinding.
 */
export declare function loadNative(): any;
