import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installTokenStore,
  type IpcMainLike,
  type SafeStorageLike,
} from "../src/tokenStore.js";

/**
 * The bearer-token vault (audit L1): tokens are sealed with
 * safeStorage before touching disk, degrade to memory-only when the
 * keyring is absent, and drop entries that no longer decrypt. The
 * file is real (tmpdir) so restart is an honest round-trip; only
 * Electron itself is faked — structural shapes, same as the other
 * install* bridge tests.
 */

type Handler = (event: unknown, ...args: unknown[]) => unknown;

/** ipcMain fake: capture handlers by channel, invoke like Electron. */
function fakeIpcMain(): IpcMainLike & {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
} {
  const handlers = new Map<string, Handler>();

  return {
    handle: (channel, listener) => handlers.set(channel, listener),
    invoke: (channel, ...args) => {
      const handler = handlers.get(channel);

      if (!handler) throw new Error(`no handler for ${channel}`);

      return Promise.resolve(handler({}, ...args));
    },
  };
}

/**
 * safeStorage fake: a deterministic cipher that round-trips —
 * base64("sealed:" + plain). A different prefix means "not this
 * keyring": decrypt throws exactly like the real one on foreign
 * blobs.
 */
function fakeSafeStorage(): SafeStorageLike {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(`sealed:${plain}`, "utf8"),
    decryptString: (sealed) => {
      const text = sealed.toString("utf8");

      if (!text.startsWith("sealed:")) throw new Error("decrypt failed");

      return text.slice("sealed:".length);
    },
  };
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "amphi-token-vault-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const ORIGIN = "https://amphi.example";

describe("token vault (audit L1)", () => {
  it("round-trips a token through the IPC handlers", async () => {
    const ipc = fakeIpcMain();

    installTokenStore({
      ipcMain: ipc,
      safeStorage: fakeSafeStorage(),
      filePath: join(dir, "auth-tokens.json"),
    });

    await ipc.invoke("amphi:store-auth-token", ORIGIN, "tok-1");

    expect(await ipc.invoke("amphi:get-auth-token", ORIGIN)).toBe("tok-1");

    await ipc.invoke("amphi:clear-auth-token", ORIGIN);

    expect(await ipc.invoke("amphi:get-auth-token", ORIGIN)).toBe("");
  });

  it("persists sealed — never plaintext — and survives a restart", async () => {
    const filePath = join(dir, "auth-tokens.json");
    const first = fakeIpcMain();

    installTokenStore({
      ipcMain: first,
      safeStorage: fakeSafeStorage(),
      filePath,
    });
    await first.invoke("amphi:store-auth-token", ORIGIN, "tok-1");

    // The file holds the sealed blob, not the token.
    const onDisk = readFileSync(filePath, "utf8");

    expect(onDisk).not.toContain("tok-1");
    expect(onDisk).toContain("c2VhbGVkOnRvay0x"); // base64("sealed:tok-1")

    // A fresh install on the same file = a restart: still readable.
    const second = fakeIpcMain();

    installTokenStore({
      ipcMain: second,
      safeStorage: fakeSafeStorage(),
      filePath,
    });

    expect(await second.invoke("amphi:get-auth-token", ORIGIN)).toBe("tok-1");
  });

  it("storing an empty token clears (a blank must not resurrect stale)", async () => {
    const ipc = fakeIpcMain();

    installTokenStore({
      ipcMain: ipc,
      safeStorage: fakeSafeStorage(),
      filePath: join(dir, "auth-tokens.json"),
    });

    await ipc.invoke("amphi:store-auth-token", ORIGIN, "tok-1");
    await ipc.invoke("amphi:store-auth-token", ORIGIN, "");

    expect(await ipc.invoke("amphi:get-auth-token", ORIGIN)).toBe("");
  });

  it("drops entries that no longer decrypt (keyring rotated)", async () => {
    const filePath = join(dir, "auth-tokens.json");
    const seeded = fakeIpcMain();

    installTokenStore({
      ipcMain: seeded,
      safeStorage: fakeSafeStorage(),
      filePath,
    });
    await seeded.invoke("amphi:store-auth-token", ORIGIN, "tok-1");

    // Tamper: a blob this safeStorage never produced.
    const vault = JSON.parse(readFileSync(filePath, "utf8")) as {
      tokens: Record<string, string>;
    };

    vault.tokens[ORIGIN] = Buffer.from("foreign:garbage").toString("base64");
    writeFileSync(filePath, JSON.stringify(vault));

    const log = vi.fn();
    const restarted = fakeIpcMain();

    installTokenStore({
      ipcMain: restarted,
      safeStorage: fakeSafeStorage(),
      filePath,
      log,
    });

    expect(await restarted.invoke("amphi:get-auth-token", ORIGIN)).toBe("");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("would not decrypt"));
  });

  it("degrades to memory-only when the keyring is unavailable", async () => {
    const filePath = join(dir, "auth-tokens.json");
    const log = vi.fn();
    const ipc = fakeIpcMain();
    const keyless: SafeStorageLike = {
      ...fakeSafeStorage(),
      isEncryptionAvailable: () => false,
    };

    installTokenStore({
      ipcMain: ipc,
      safeStorage: keyless,
      filePath,
      log,
    });

    // The session still works…
    await ipc.invoke("amphi:store-auth-token", ORIGIN, "tok-1");

    expect(await ipc.invoke("amphi:get-auth-token", ORIGIN)).toBe("tok-1");

    // …but nothing is written to disk and it is said out loud.
    expect(existsSync(filePath)).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("memory"));
  });

  it("ignores malformed channel input instead of throwing", async () => {
    const ipc = fakeIpcMain();

    installTokenStore({
      ipcMain: ipc,
      safeStorage: fakeSafeStorage(),
      filePath: join(dir, "auth-tokens.json"),
    });

    await ipc.invoke("amphi:store-auth-token", "", "tok");
    await ipc.invoke("amphi:store-auth-token", 42, "tok");
    await ipc.invoke("amphi:get-auth-token", undefined);

    // Unknown-origin reads were never stored, malformed or not.
    expect(await ipc.invoke("amphi:get-auth-token", ORIGIN)).toBe("");
  });
});
