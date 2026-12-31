#!/usr/bin/env node
// Moves every version a release carries to one number — the six
// package.json files and the Audio Layer's Cargo workspace, then (through
// the standard tools) the lock's workspace entries and the third-party
// notices that name @amphi/shared — or refuses, before touching anything,
// when the tree is dirty, the release notes for the new version are
// missing, the version is not a plain X.Y.Z above the current one, or the
// versions in the tree disagree. What it does not do is run the gates: it
// prints them, so the release tree is measured before the tag
// (RELEASING.md, step 0.4).
//
//   pnpm run release:bump -- X.Y.Z [--dry-run]

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_JSONS = [
  "package.json",
  "server/package.json",
  "client/package.json",
  "shared/package.json",
  "e2e/package.json",
  "docs/package.json",
];
export const CARGO_TOML = "layer/Cargo.toml";
export const EVERY_VERSION = [...PACKAGE_JSONS, CARGO_TOML];
export const notesFile = (version) => `.github/release-notes/v${version}.md`;

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
// The package's own version: the first one in the file, which in these
// manifests precedes every dependency entry.
const OWN_VERSION = /("version"\s*:\s*")([^"]*)(")/;
// The workspace's version: the first `version =` after the header.
const WORKSPACE_VERSION =
  /(\[workspace\.package\][\s\S]*?^\s*version\s*=\s*")([^"]*)(")/m;

/** `[major, minor, patch]`, or null when `text` is not a plain X.Y.Z. */
export function parseVersion(text) {
  const match = VERSION.exec(text.trim());
  return match ? match.slice(1).map(Number) : null;
}

/** -1, 0 or 1 — numeric, part by part. */
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

function replaceFirst(text, pattern, next, what) {
  if (!pattern.test(text)) throw new Error(`no ${what} in the file`);
  return text.replace(pattern, `$1${next}$3`);
}

export function ownVersion(packageJson) {
  return OWN_VERSION.exec(packageJson)?.[2] ?? null;
}

/** The same text with the package's own version set to `next`. */
export function withOwnVersion(packageJson, next) {
  return replaceFirst(packageJson, OWN_VERSION, next, '"version"');
}

export function cargoVersion(cargoToml) {
  return WORKSPACE_VERSION.exec(cargoToml)?.[2] ?? null;
}

/** The same text with the workspace's version set to `next`. */
export function withCargoVersion(cargoToml, next) {
  return replaceFirst(cargoToml, WORKSPACE_VERSION, next, "workspace version");
}

function read(root, file) {
  try {
    return readFileSync(path.join(root, file), "utf8");
  } catch (error) {
    return null;
  }
}

/** `git status --porcelain` in `root`, or an explanation when git can't. */
export function gitStatus(root) {
  try {
    return execFileSync("git", ["status", "--porcelain"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    return `git status failed: ${error.message.split("\n")[0]}`;
  }
}

/**
 * Everything that would make the bump wrong, as messages — empty when
 * the bump may go ahead. Reads only.
 */
export function check(root, version) {
  const problems = [];
  const next = parseVersion(version ?? "");
  if (!next) {
    return {
      problems: [
        `"${version}" is not a plain X.Y.Z — the Store takes X.Y.Z.0 from the tag`,
      ],
    };
  }

  const current = {};
  for (const file of EVERY_VERSION) {
    const text = read(root, file);
    const found =
      text === null
        ? null
        : file.endsWith(".json")
          ? ownVersion(text)
          : cargoVersion(text);
    current[file] = found ?? "(none)";
  }
  const distinct = new Set(Object.values(current));
  if (distinct.size !== 1) {
    const listed = Object.entries(current)
      .map(([file, found]) => `${file} ${found}`)
      .join(", ");
    problems.push(`the versions in the tree disagree: ${listed}`);
  }

  const currentVersion = [...distinct][0];
  const parsedCurrent = parseVersion(currentVersion ?? "");
  if (parsedCurrent && compareVersions(next, parsedCurrent) <= 0) {
    problems.push(`${version} is not above ${currentVersion}`);
  }

  if (!existsSync(path.join(root, notesFile(version)))) {
    problems.push(
      `no ${notesFile(version)} — write the release notes first (RELEASING.md, step 0.2)`,
    );
  }

  const dirty = gitStatus(root);
  if (dirty) {
    problems.push(
      `the tree is dirty — commit or stash first:\n${dirty
        .split("\n")
        .map((line) => `    ${line}`)
        .join("\n")}`,
    );
  }

  return { problems, current: currentVersion };
}

/** Writes the new version into the seven files; returns them. */
export function apply(root, version) {
  const written = [];
  for (const file of PACKAGE_JSONS) {
    const full = path.join(root, file);
    writeFileSync(full, withOwnVersion(readFileSync(full, "utf8"), version));
    written.push(file);
  }
  const cargo = path.join(root, CARGO_TOML);
  writeFileSync(cargo, withCargoVersion(readFileSync(cargo, "utf8"), version));
  written.push(CARGO_TOML);
  return written;
}

function run(command, args, cwd, what) {
  try {
    execFileSync(command, args, { cwd, stdio: "inherit" });
  } catch (error) {
    console.error(
      `\n"${command} ${args.join(" ")}" failed (${what}) — run it by hand before committing.`,
    );
    return false;
  }
  return true;
}

/** The CLI. Returns the exit code. */
export function main(
  argv,
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
) {
  const dryRun = argv.includes("--dry-run");
  // pnpm forwards a literal `--` to the script; npm and older pnpm do not.
  const args = argv.filter((arg) => arg !== "--dry-run" && arg !== "--");
  if (args.length !== 1) {
    console.error("usage: pnpm run release:bump -- X.Y.Z [--dry-run]");
    return 2;
  }
  const [version] = args;

  const { problems, current } = check(root, version);
  if (problems.length > 0) {
    console.error(
      `release:bump ${version} refused:\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
    return 1;
  }
  if (dryRun) {
    console.log(
      `release:bump ${version}: ${current} → ${version} in ${EVERY_VERSION.length} files; nothing written (--dry-run).`,
    );
    return 0;
  }

  const written = apply(root, version);
  console.log(`${current} → ${version}: ${written.join(", ")}`);

  const notices = run(
    "pnpm",
    ["run", "licenses"],
    root,
    "regenerates server/THIRD_PARTY_NOTICES.txt",
  );
  const lock = run(
    "cargo",
    ["update", "--workspace", "--offline"],
    path.join(root, "layer"),
    "moves Cargo.lock's two workspace entries; drop --offline if the index is not cached",
  );

  console.log(
    [
      "",
      "Not run — the gates, on this tree (RELEASING.md, step 0.4): pnpm typecheck, pnpm lint,",
      "pnpm test, pnpm build, pnpm test:e2e, pnpm run licenses:check; in layer/: cargo fmt",
      "--check, cargo clippy --workspace --all-targets -- -D warnings, cargo test, both builds.",
      `Then one commit "${version}: <headline>" — versions, notices and notes only (step 0.5).`,
    ].join("\n"),
  );
  return notices && lock ? 0 : 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
