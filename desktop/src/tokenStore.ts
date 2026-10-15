/**
 * The desktop's half of bearer-token persistence (audit L1).
 *
 * The client used to keep instance tokens in the app://shell
 * localStorage — plaintext inside the profile directory, readable by
 * anything with the user's file access. This vault moves them behind
 * the bridge: values are sealed with Electron safeStorage (the OS
 * keyring's secret — libsecret on Linux) before they ever touch
 * disk, in one JSON file under userData.
 *
 * When the keyring is unavailable (headless sessions, odd setups)
 * the vault degrades deliberately: tokens live in memory for the
 * session and NOTHING is written to disk — the user re-signs-in on
 * restart instead of getting plaintext at rest. A decrypt failure on
 * load (keyring rotated, file copied between machines) drops that
 * entry the same way: a dead token reads as absent, never crashes
 * boot.
 *
 * Structural ipc/safeStorage shapes so tests fake Electron without
 * loading it, same as the other install* bridges. The file itself is
 * real node:fs — tests round-trip an actual tmpdir file, restart
 * included.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";

export interface IpcMainLike {
  handle(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ): void;
}

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/** Everything the vault needs; main.ts supplies real Electron. */
export interface TokenStoreDeps {
  ipcMain: IpcMainLike;
  safeStorage: SafeStorageLike;
  /** The backing JSON file (userData/auth-tokens.json in practice). */
  filePath: string;
  log?: (message: string) => void;
}

/** Envelope on disk: sealed values are base64 safeStorage blobs. */
type VaultFile = { v: 1; tokens: Record<string, string> };

const CHANNEL_GET = "amphi:get-auth-token";
const CHANNEL_STORE = "amphi:store-auth-token";
const CHANNEL_CLEAR = "amphi:clear-auth-token";

export function installTokenStore(deps: TokenStoreDeps): void {
  const { ipcMain, safeStorage, filePath } = deps;
  const log = deps.log ?? (() => {});
  const isPersistable = safeStorage.isEncryptionAvailable();

  if (!isPersistable) {
    log("safeStorage unavailable — tokens stay in memory this session only");
  }

  // Plaintext in memory while running (the renderer needs the value
  // anyway); sealing happens only at the disk boundary.
  const tokens = loadVault();

  function loadVault(): Map<string, string> {
    const vault = new Map<string, string>();

    if (!isPersistable || !existsSync(filePath)) return vault;

    let parsed: VaultFile;

    try {
      parsed = JSON.parse(readFileSync(filePath, "utf8")) as VaultFile;
    } catch {
      log(`token vault unreadable — starting empty (${filePath})`);

      return vault;
    }

    for (const [origin, sealed] of Object.entries(parsed.tokens ?? {})) {
      try {
        vault.set(origin, safeStorage.decryptString(Buffer.from(sealed, "base64")));
      } catch {
        log(`token for ${origin} would not decrypt — dropped (keyring rotated?)`);
      }
    }

    return vault;
  }

  function persist(): void {
    if (!isPersistable) return;

    const sealed: Record<string, string> = {};

    for (const [origin, token] of tokens) {
      sealed[origin] = safeStorage.encryptString(token).toString("base64");
    }

    writeFileSync(filePath, JSON.stringify({ v: 1, tokens: sealed }));
  }

  ipcMain.handle(CHANNEL_GET, (_event, origin) => {
    return typeof origin === "string" ? (tokens.get(origin) ?? "") : "";
  });

  ipcMain.handle(CHANNEL_STORE, (_event, origin, token) => {
    if (typeof origin !== "string" || origin === "") return;
    if (typeof token !== "string") return;

    // An empty token IS a clear — a stale value must never survive
    // an intentional blank.
    if (token === "") {
      tokens.delete(origin);
    } else {
      tokens.set(origin, token);
    }

    persist();
    log(`token ${token === "" ? "cleared" : "stored"} for ${origin}`);
  });

  ipcMain.handle(CHANNEL_CLEAR, (_event, origin) => {
    if (typeof origin !== "string" || origin === "") return;

    tokens.delete(origin);
    persist();
    log(`token cleared for ${origin}`);
  });
}
