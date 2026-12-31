// store-fetch.mjs on fixtures: the run is found through the artifact's
// name, the package is checked against its sidecar, and a bad package is
// refused. The `gh` calls are stand-ins; nothing is downloaded here. Run
// by the root `pnpm test`.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import {
  findRun,
  isPackageFor,
  main,
  parseChecksum,
  sha256,
  verify,
} from "./store-fetch.mjs";

const rm = (dir) => rmSync(dir, { recursive: true, force: true });
const tmp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "store-fetch-"));
  after(() => rm(dir));
  return dir;
};

test("parseChecksum: sha256sum's shape, or a bare hash", () => {
  assert.deepEqual(
    parseChecksum(`${"a".repeat(64)}  AmphitheaterLayer-0.7.0.0.msix\n`),
    {
      hash: "a".repeat(64),
      file: "AmphitheaterLayer-0.7.0.0.msix",
    },
  );
  assert.deepEqual(parseChecksum(`${"b".repeat(64)}\n`), {
    hash: "b".repeat(64),
    file: null,
  });
  assert.throws(
    () => parseChecksum("not-a-hash  file.bin\n"),
    /not a SHA-256 checksum line/,
  );
  assert.throws(() => parseChecksum(""), /not a SHA-256 checksum line/);
});

test("isPackageFor: the package's version is the tag's plus one part", () => {
  assert.equal(isPackageFor("AmphitheaterLayer-0.7.1.0.msix", "v0.7.1"), true);
  assert.equal(
    isPackageFor("AmphitheaterLayer-0.7.1.7.msix", "v0.7.1"),
    true,
    "the fourth part is pack.ps1's to decide",
  );
  for (const bad of [
    "AmphitheaterLayer-0.7.0.0.msix", // another tag
    "AmphitheaterLayer-0.7.1.msix", // no fourth part
    "AmphitheaterLayer-0.7.1.0.0.msix", // a fifth
    "AmphitheaterLayer-0.7.1.0.msix.bak",
    "Other-0.7.1.0.msix",
  ]) {
    assert.equal(isPackageFor(bad, "v0.7.1"), false, bad);
  }
  assert.equal(
    isPackageFor("AmphitheaterLayer-0.7.1.0.msix", "0.7.1"),
    false,
    "the tag carries its v",
  );
});

/** A downloaded artifact: the package, its sidecar (right or wrong), the .cer. */
function artifact(dir, { tag = "v0.7.1", sidecar, version } = {}) {
  const name = `AmphitheaterLayer-${version ?? tag.slice(1)}.0.msix`;
  const bytes = Buffer.from(`PK\u0003\u0004 fake msix for ${name}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), bytes);
  const hash = createHash("sha256").update(bytes).digest("hex");
  writeFileSync(
    path.join(dir, `${name}.sha256`),
    sidecar ?? `${hash}  ${name}\n`,
  );
  writeFileSync(path.join(dir, "AmphitheaterLayer-0.7.1.0.cer"), "cert");
  return { name, hash, bytes };
}

test("verify: a package with a matching sidecar passes", () => {
  const dir = tmp();
  const { name, hash, bytes } = artifact(dir);
  const checked = verify(dir, "v0.7.1");
  assert.equal(checked.msix, path.join(dir, name));
  assert.equal(checked.hash, hash);
  assert.equal(checked.size, bytes.length);
  assert.equal(sha256(path.join(dir, name)), hash);
});

test("verify: refuses a mismatch, a missing sidecar, a wrong version, two packages", () => {
  const dir = tmp();
  artifact(dir, {
    sidecar: `${"0".repeat(64)}  AmphitheaterLayer-0.7.1.0.msix\n`,
  });
  assert.throws(() => verify(dir, "v0.7.1"), /SHA-256 mismatch/);

  const noSidecar = tmp();
  const { name } = artifact(noSidecar);
  rmSync(path.join(noSidecar, `${name}.sha256`));
  assert.throws(
    () => verify(noSidecar, "v0.7.1"),
    /no .*\.sha256 beside the package/,
  );

  const wrongVersion = tmp();
  artifact(wrongVersion, { version: "0.7.0" });
  assert.throws(
    () => verify(wrongVersion, "v0.7.1"),
    /is not the tag's version plus a fourth part \(v0\.7\.1\)/,
  );

  const two = tmp();
  artifact(two);
  writeFileSync(path.join(two, "Another-0.7.1.0.msix"), "PK");
  assert.throws(() => verify(two, "v0.7.1"), /expected one \.msix .* found 2/);
});

/** A stand-in for the gh calls, over a fixed set of runs and artifacts. */
function fakeGh(runs, { downloads = {}, failDownload = false } = {}) {
  return {
    async successfulRuns() {
      return runs;
    },
    async artifactNames(runId) {
      return runs.find((run) => run.databaseId === runId)?.artifacts ?? [];
    },
    async download(runId, name, dir) {
      if (failDownload) throw new Error("gh: 401 Unauthorized");
      const which = downloads[`${runId}/${name}`];
      assert.ok(which, `unexpected download ${runId}/${name}`);
      artifact(dir, which);
    },
  };
}

const runs = [
  {
    databaseId: 30,
    createdAt: "2026-12-31T10:00:00Z",
    artifacts: ["msix-v0.7.2"],
  },
  {
    databaseId: 20,
    createdAt: "2026-12-30T10:00:00Z",
    artifacts: ["msix-v0.7.1"],
  },
  {
    databaseId: 10,
    createdAt: "2026-12-29T10:00:00Z",
    artifacts: ["msix-v0.7.0"],
  },
];

test("findRun: the newest successful run whose live artifact is msix-<tag>", async () => {
  assert.equal(
    (await findRun({ tag: "v0.7.1", gh: fakeGh(runs) })).databaseId,
    20,
  );
  await assert.rejects(
    findRun({ tag: "v0.8.0", gh: fakeGh(runs) }),
    /no green store-msix\.yml run carries a live artifact msix-v0\.8\.0/,
  );
});

test("the CLI: downloads, checks, prints; refuses a non-empty dir, a failed download, a bad package", async () => {
  const out = tmp();
  const empty = path.join(out, "fresh");
  const lines = [];
  const log = (line) => lines.push(line);
  const ok = fakeGh(runs, { downloads: { "20/msix-v0.7.1": {} } });
  assert.equal(await main(["v0.7.1", "--out", empty], { gh: ok, log }), 0);
  assert.match(
    lines.join("\n"),
    /matches the sidecar \(run 20, 2026-12-30T10:00:00Z\)/,
  );
  assert.match(lines.join("\n"), /upload the \.msix only, hold Manual/);
  assert.deepEqual(readdirSync(empty).sort(), [
    "AmphitheaterLayer-0.7.1.0.cer",
    "AmphitheaterLayer-0.7.1.0.msix",
    "AmphitheaterLayer-0.7.1.0.msix.sha256",
  ]);

  // The same directory again: not empty, refused before any download.
  assert.equal(
    await main(["v0.7.1", "--out", empty], { gh: ok, log: () => {} }),
    1,
  );

  const failed = path.join(out, "failed");
  assert.equal(
    await main(["v0.7.1", "--out", failed], {
      gh: fakeGh(runs, { failDownload: true }),
      log: () => {},
    }),
    1,
  );

  const tampered = path.join(out, "tampered");
  const bad = fakeGh(runs, {
    downloads: {
      "20/msix-v0.7.1": {
        sidecar: `${"0".repeat(64)}  AmphitheaterLayer-0.7.1.0.msix\n`,
      },
    },
  });
  assert.equal(
    await main(["v0.7.1", "--out", tampered], { gh: bad, log: () => {} }),
    1,
  );

  assert.equal(await main([], { gh: ok, log: () => {} }), 2);
  assert.equal(
    await main(["0.7.1"], { gh: ok, log: () => {} }),
    2,
    "the tag carries its v",
  );
  assert.equal(await main(["v0.7.1", "--out"], { gh: ok, log: () => {} }), 2);
  assert.equal(
    await main(["--", "v0.7.1", "--out", path.join(out, "pnpm")], {
      gh: ok,
      log: () => {},
    }),
    0,
    "pnpm forwards the literal --",
  );
});
