"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadNative = loadNative;
const node_path_1 = __importDefault(require("node:path"));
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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadNative() {
    const root = node_path_1.default.join(__dirname, "..");
    const prebuilt = node_path_1.default.join(root, "prebuilds", `${process.platform}-${process.arch}`, "relay_audio.node");
    try {
        return require(prebuilt);
    }
    catch {
        // Fall through to the source build.
    }
    return require(node_path_1.default.join(root, "build", "Release", "relay_audio.node"));
}
