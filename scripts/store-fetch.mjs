#!/usr/bin/env node
// Downloads the Store package a release produced and checks it before the
// manual Partner Center upload: finds the green store-msix run whose
// artifact is msix-<tag>, downloads it, and checks the .msix against the
// .sha256 the workflow wrote beside it. Nothing here uploads anywhere; the
// upload is the maintainer's, by hand (RELEASING.md, step 3).
//
//   pnpm run store:fetch -- vX.Y.Z [--out DIR]
//
// `gh` must be authenticated: the artifact's bytes are login-gated.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// What the Store workflow names things. The package's version is the
// tag's plus a fourth part — the Store's version has four, and pack.ps1
// pads the tag's three with zeros. The pad is pack.ps1's to decide; this
// file only checks that the package extends the tag.
const PACKAGE_PATTERN = /^AmphitheaterLayer-(\d+\.\d+\.\d+)\.(\d+)\.msix$/;
const WORKFLOW_FILE = "store-msix.yml";
const ARTIFACT_PREFIX = "msix-";
const SIDECAR_SUFFIX = ".sha256";

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;
const SHA256_HEX_LENGTH = 64;

// GitHub keeps an artifact for 90 days; past that it is gone, not missing.
const ARTIFACT_LIFETIME_DAYS = 90;
// Successful runs to look back through, newest first. One release is one
// run, so ten is a quarter of releases ahead.
const RUNS_TO_SCAN = 10;

const EXIT = { OK: 0, FAILED: 1, USAGE: 2 };
const USAGE = "usage: pnpm run store:fetch -- vX.Y.Z [--out DIR]";

/** `["X", "Y", "Z"]` for a release tag, or null for anything else. */
export function parseTag(tag) {
  const match = TAG_PATTERN.exec(tag ?? "");
  return match ? match.slice(1) : null;
}

/** The artifact the Store workflow leaves for a tag. */
export const artifactName = (tag) => `${ARTIFACT_PREFIX}${tag}`;

/** True when `msix` is the package for `tag`: its version, then one more part. */
export function isPackageFor(msix, tag) {
  const match = PACKAGE_PATTERN.exec(msix);
  return match !== null && match[1] === parseTag(tag)?.join(".");
}

/** `{ hash, file }` from a sidecar's first line — sha256sum's own shape. */
export function parseChecksum(text) {
  const [firstLine] = text.trim().split(/\r?\n/);
  const [hash, file] = firstLine.split(/\s+/);
  const isSha256 = new RegExp(`^[0-9a-f]{${SHA256_HEX_LENGTH}}$`).test(
    hash ?? "",
  );
  if (!isSha256) {
    throw new Error(
      `not a SHA-256 checksum line: ${JSON.stringify(firstLine)}`,
    );
  }
  return { hash, file: file ?? null };
}

export function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * The newest successful run of the Store workflow whose artifact
 * `msix-<tag>` is still live. The run itself carries no tag — a
 * workflow_run's branch is the default branch — so the artifact's name
 * is the link.
 */
export async function findRun({ tag, gh }) {
  const artifact = artifactName(tag);
  for (const run of await gh.successfulRuns()) {
    if ((await gh.artifactNames(run.databaseId)).includes(artifact)) return run;
  }
  throw new Error(
    `no green ${WORKFLOW_FILE} run carries a live artifact ${artifact} — ` +
      `is the tag's Store run green, and less than ${ARTIFACT_LIFETIME_DAYS} days old? (RELEASING.md, step 2)`,
  );
}

/** The directory the package goes to when `--out` is not given. */
const defaultDownloadDir = (tag) =>
  path.join(homedir(), "Downloads", `amphitheater-${artifactName(tag)}`);

/** Refuses a directory that already has files in it. */
function ensureEmpty(dir) {
  if (existsSync(dir) && readdirSync(dir).length > 0) {
    throw new Error(`${dir} is not empty — empty it, or pass --out.`);
  }
}

/** The single `.msix` in `dir` — there must be exactly one. */
function theSingleMsix(dir) {
  const found = readdirSync(dir).filter((name) => name.endsWith(".msix"));
  if (found.length !== 1) {
    throw new Error(`expected one .msix in ${dir}, found ${found.length}`);
  }
  return found[0];
}

/** The digest the sidecar beside the package promises. */
function promisedHash(dir, msix) {
  const sidecar = msix + SIDECAR_SUFFIX;
  if (!readdirSync(dir).includes(sidecar)) {
    throw new Error(
      `no ${sidecar} beside the package — the artifact predates the checksum`,
    );
  }
  const { hash, file } = parseChecksum(
    readFileSync(path.join(dir, sidecar), "utf8"),
  );
  if (file && file !== msix) {
    throw new Error(`the sidecar names ${file}, the package is ${msix}`);
  }
  return hash;
}

/**
 * Checks one downloaded package: a single `.msix` whose version is the
 * tag's plus one part, a sidecar beside it, and the digest equal.
 * Returns what it checked; throws otherwise.
 */
export function verify(dir, tag) {
  const msix = theSingleMsix(dir);
  if (!isPackageFor(msix, tag)) {
    throw new Error(
      `${msix} is not the tag's version plus a fourth part (${tag}) — the tag and the package disagree`,
    );
  }
  const promised = promisedHash(dir, msix);
  const file = path.join(dir, msix);
  const actual = sha256(file);
  if (actual !== promised) {
    throw new Error(
      `SHA-256 mismatch for ${msix}: sidecar ${promised}, file ${actual}`,
    );
  }
  return { msix: file, hash: actual, size: statSync(file).size };
}

/** The `gh` calls, as functions — the tests pass a stand-in. */
export function ghCli(cwd) {
  const gh = (args) =>
    execFileSync("gh", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
  return {
    async successfulRuns() {
      const listing = gh([
        "run",
        "list",
        "--workflow",
        WORKFLOW_FILE,
        "--status",
        "success",
        "--limit",
        String(RUNS_TO_SCAN),
        "--json",
        "databaseId,createdAt",
      ]);
      return JSON.parse(listing);
    },
    async artifactNames(runId) {
      // gh fills {owner}/{repo} from the git remote of the cwd.
      const listing = gh([
        "api",
        `repos/{owner}/{repo}/actions/runs/${runId}/artifacts`,
      ]);
      const live = JSON.parse(listing).artifacts.filter((a) => !a.expired);
      return live.map((a) => a.name);
    },
    async download(runId, name, dir) {
      try {
        gh(["run", "download", String(runId), "--name", name, "--dir", dir]);
      } catch (error) {
        throw new Error(
          `gh run download failed — is gh authenticated? ${error.message.split("\n")[0]}`,
        );
      }
    },
  };
}

/** The only option: `--out DIR`. undefined = absent, null = malformed. */
function readOutOption(options) {
  if (options.length === 0) return undefined;
  const [flag, dir] = options;
  return options.length === 2 && flag === "--out" && dir ? dir : null;
}

/** `{ tag, out }` from the command line, or null when the usage is wrong. */
export function parseArgs(argv) {
  const args = argv.filter((arg) => arg !== "--"); // pnpm forwards a literal `--`
  const [tag, ...options] = args;
  const out = readOutOption(options);
  const tagIsWellFormed = args.length >= 1 && parseTag(tag) !== null;
  return tagIsWellFormed && out !== null ? { tag, out } : null;
}

/** Finds, downloads and checks; returns what was checked, and where from. */
async function fetchPackage({ tag, out }, gh) {
  const dir = out ?? defaultDownloadDir(tag);
  const run = await findRun({ tag, gh });
  ensureEmpty(dir);
  await gh.download(run.databaseId, artifactName(tag), dir);
  return { ...verify(dir, tag), run };
}

/** What the maintainer sees. */
function report({ msix, hash, size, run }) {
  return [
    msix,
    `  SHA-256 ${hash} — matches the sidecar (run ${run.databaseId}, ${run.createdAt})`,
    `  ${size} bytes; the .cer beside it is the test certificate - the Store signs afresh.`,
    "Next: Partner Center > the app > Start submission > Packages - upload the .msix only, hold Manual (RELEASING.md, step 3).",
  ].join("\n");
}

/** The CLI. Returns the exit code. */
export async function main(argv, { root, gh, log = console.log } = {}) {
  const parsed = parseArgs(argv);
  if (!parsed) {
    log(USAGE);
    return EXIT.USAGE;
  }
  const cwd =
    root ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  try {
    log(report(await fetchPackage(parsed, gh ?? ghCli(cwd))));
    return EXIT.OK;
  } catch (error) {
    log(error.message);
    return EXIT.FAILED;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
