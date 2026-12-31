// release-bump.mjs, on a throwaway repo: the refusals happen before a
// byte is written, and the bump itself preserves the files it touches.
// Run by the root `pnpm test`.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { after } from "node:test";

import {
  CARGO_TOML,
  PACKAGE_JSONS,
  apply,
  cargoVersion,
  check,
  compareVersions,
  main,
  notesFile,
  ownVersion,
  parseVersion,
  withCargoVersion,
  withOwnVersion,
} from "./release-bump.mjs";

const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    stdio: "ignore",
  });

/** A committed repo at 1.2.3 with notes for 1.3.0 — the happy starting point. */
function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "release-bump-"));
  after(() => rmSync(root, { recursive: true, force: true }));

  for (const file of PACKAGE_JSONS) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    // Two styles on purpose: the bump must keep each file's own shape.
    const body =
      file === "package.json"
        ? `{\n  "name": "amphitheater",\n  "private": true,\n  "version": "1.2.3",\n  "scripts": {}\n}\n`
        : `{\n  "name": "@amphi/x",\n  "version": "1.2.3",\n  "dependencies": {\n    "left-pad": "1.2.3"\n  }\n}\n`;
    writeFileSync(path.join(root, file), body);
  }
  mkdirSync(path.join(root, "layer"));
  writeFileSync(
    path.join(root, CARGO_TOML),
    '[workspace]\nmembers = ["core"]\n\n[workspace.package]\nversion = "1.2.3"\nedition = "2024"\n\n[workspace.lints.rust]\nunsafe_op_in_unsafe_fn = "warn"\n',
  );
  mkdirSync(path.join(root, ".github/release-notes"), { recursive: true });
  writeFileSync(path.join(root, notesFile("1.3.0")), "# 1.3.0\n");
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
  return root;
}

const write = (root, file, text) => writeFileSync(path.join(root, file), text);

test("parseVersion: plain X.Y.Z only", () => {
  assert.deepEqual(parseVersion("1.2.3"), [1, 2, 3]);
  assert.deepEqual(parseVersion(" 0.10.0 "), [0, 10, 0]);
  for (const bad of ["1.2", "1.2.3.4", "1.2.3-rc.1", "v1.2.3", "", "latest"]) {
    assert.equal(parseVersion(bad), null, bad);
  }
  assert.equal(compareVersions([1, 2, 3], [1, 2, 3]), 0);
  assert.equal(compareVersions([1, 10, 0], [1, 9, 9]), 1);
  assert.equal(compareVersions([1, 0, 9], [1, 1, 0]), -1);
});

test("the version setters touch the first version only and keep the shape", () => {
  const json =
    '{\n  "name": "@amphi/x",\n  "version": "1.2.3",\n  "dependencies": {\n    "left-pad": "1.2.3"\n  }\n}\n';
  assert.equal(ownVersion(json), "1.2.3");
  const bumped = withOwnVersion(json, "1.3.0");
  assert.equal(ownVersion(bumped), "1.3.0");
  assert.ok(
    bumped.includes('"left-pad": "1.2.3"'),
    "a dependency's version is not the package's",
  );
  assert.equal(bumped.length, json.length, "same bytes, one number swapped");

  const toml =
    '[workspace]\nmembers = ["core"]\n\n[workspace.package]\nversion = "1.2.3"\n';
  assert.equal(cargoVersion(toml), "1.2.3");
  assert.equal(cargoVersion(withCargoVersion(toml, "1.3.0")), "1.3.0");
  // A plain package's version is not the workspace's.
  assert.equal(cargoVersion('[package]\nversion = "9.9.9"\n'), null);
  assert.throws(
    () => withCargoVersion('[package]\nversion = "9.9.9"\n', "1.3.0"),
    /no workspace version/,
  );
});

test("a clean, agreeing tree with the notes in place may bump", () => {
  const root = fixture();
  assert.deepEqual(check(root, "1.3.0").problems, []);
  assert.equal(check(root, "1.3.0").current, "1.2.3");
});

test("refuses a version that is not a plain X.Y.Z", () => {
  const root = fixture();
  for (const bad of ["1.3", "1.3.0.0", "1.3.0-rc.1", "v1.3.0"]) {
    const { problems } = check(root, bad);
    assert.equal(problems.length, 1, bad);
    assert.match(problems[0], /not a plain X\.Y\.Z/);
  }
});

test("refuses when the versions in the tree disagree", () => {
  const root = fixture();
  write(
    root,
    "docs/package.json",
    '{\n  "name": "@amphi/docs",\n  "version": "1.2.2"\n}\n',
  );
  git(root, "add", "-A");
  git(root, "commit", "-qm", "one left behind");
  const { problems } = check(root, "1.3.0");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /disagree: .*docs\/package\.json 1\.2\.2/);
});

test("refuses a version that is not above the current one", () => {
  const root = fixture();
  assert.match(check(root, "1.2.3").problems.join("\n"), /not above 1\.2\.3/);
  assert.match(check(root, "1.2.2").problems.join("\n"), /not above 1\.2\.3/);
  assert.match(check(root, "0.99.0").problems.join("\n"), /not above 1\.2\.3/);
});

test("refuses when the release notes for the new version are missing", () => {
  const root = fixture();
  rmSync(path.join(root, notesFile("1.3.0")));
  git(root, "add", "-A");
  git(root, "commit", "-qm", "no notes");
  const { problems } = check(root, "1.3.0");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no \.github\/release-notes\/v1\.3\.0\.md/);
});

test("refuses a dirty tree, naming what is dirty", () => {
  const root = fixture();
  write(
    root,
    "client/package.json",
    '{\n  "name": "@amphi/client",\n  "version": "1.2.3"\n}\n',
  );
  const { problems } = check(root, "1.3.0");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /dirty[\s\S]*M client\/package\.json/);
});

test("every refusal comes before a write", () => {
  const root = fixture();
  write(
    root,
    "client/package.json",
    '{\n  "name": "@amphi/client",\n  "version": "1.2.3"\n}\n',
  );
  const before = PACKAGE_JSONS.map((file) =>
    readFileSync(path.join(root, file), "utf8"),
  );
  assert.equal(main(["1.3.0"], root), 1);
  assert.deepEqual(
    PACKAGE_JSONS.map((file) => readFileSync(path.join(root, file), "utf8")),
    before,
  );
});

test("apply writes the seven files and keeps each one's shape", () => {
  const root = fixture();
  const before = PACKAGE_JSONS.map((file) =>
    readFileSync(path.join(root, file), "utf8"),
  );
  const cargoBefore = readFileSync(path.join(root, CARGO_TOML), "utf8");
  assert.equal(apply(root, "1.3.0").length, 7);

  PACKAGE_JSONS.forEach((file, i) => {
    const after = readFileSync(path.join(root, file), "utf8");
    assert.equal(ownVersion(after), "1.3.0", file);
    assert.equal(
      after.length,
      before[i].length,
      `${file}: same bytes, one number swapped`,
    );
  });
  const cargoAfter = readFileSync(path.join(root, CARGO_TOML), "utf8");
  assert.equal(cargoVersion(cargoAfter), "1.3.0");
  assert.equal(cargoAfter.length, cargoBefore.length);
  assert.ok(
    cargoAfter.endsWith('unsafe_op_in_unsafe_fn = "warn"\n'),
    "the rest of the file stands",
  );
});

test("the CLI: --dry-run writes nothing; a refused bump exits 1; bad usage exits 2", () => {
  const root = fixture();
  const before = PACKAGE_JSONS.map((file) =>
    readFileSync(path.join(root, file), "utf8"),
  );
  assert.equal(main(["1.3.0", "--dry-run"], root), 0);
  assert.equal(
    main(["--", "1.3.0", "--dry-run"], root),
    0,
    "pnpm forwards the literal --",
  );
  assert.deepEqual(
    PACKAGE_JSONS.map((file) => readFileSync(path.join(root, file), "utf8")),
    before,
  );

  assert.equal(main(["1.2.3"], root), 1, "not above the current version");
  assert.equal(main([], root), 2);
  assert.equal(main(["1.3.0", "extra"], root), 2);
});

const hasCargo = (() => {
  try {
    execFileSync("cargo", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

test(
  "the CLI end to end: writes, runs the licenses script, moves the lock's workspace entries",
  { skip: !hasCargo && "cargo is not on PATH" },
  () => {
    const root = fixture();
    // A root script standing in for `pnpm run licenses`, and a real
    // one-crate workspace whose lock carries the member's version.
    write(
      root,
      "package.json",
      JSON.stringify(
        {
          name: "amphitheater",
          version: "1.2.3",
          scripts: {
            licenses:
              "node -e \"const v=require('./shared/package.json').version; require('fs').writeFileSync('server/THIRD_PARTY_NOTICES.txt', '@amphi/shared@' + v + '\\n')\"",
          },
        },
        null,
        2,
      ) + "\n",
    );
    mkdirSync(path.join(root, "layer/core/src"), { recursive: true });
    write(
      root,
      "layer/core/Cargo.toml",
      '[package]\nname = "x-core"\nversion.workspace = true\n',
    );
    write(root, "layer/core/src/lib.rs", "");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "scripts and crate");
    execFileSync("cargo", ["generate-lockfile", "--offline"], {
      cwd: path.join(root, "layer"),
      stdio: "ignore",
    });
    git(root, "add", "-A");
    git(root, "commit", "-qm", "lock");
    assert.equal(check(root, "1.3.0").problems.length, 0);

    assert.equal(main(["1.3.0"], root), 0);
    for (const file of PACKAGE_JSONS)
      assert.equal(
        ownVersion(readFileSync(path.join(root, file), "utf8")),
        "1.3.0",
        file,
      );
    assert.equal(
      cargoVersion(readFileSync(path.join(root, CARGO_TOML), "utf8")),
      "1.3.0",
    );
    assert.equal(
      readFileSync(path.join(root, "server/THIRD_PARTY_NOTICES.txt"), "utf8"),
      "@amphi/shared@1.3.0\n",
    );
    const lock = readFileSync(path.join(root, "layer/Cargo.lock"), "utf8");
    assert.match(lock, /name = "x-core"\nversion = "1\.3\.0"/);
  },
);
