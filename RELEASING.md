# Releasing

One flow, in one direction: a tag builds the GitHub Release, the
Release feeds the Microsoft Store package, and the Store package goes up
by hand. Nothing moves the other way — the Store never leads, because
its package is built from the released `.exe`. Every command below runs
on `main`, from a clean tree.

## 0. Before the tag

The only phase with judgement in it; the rest is watching.

1. **Everything is merged.** `git pull --ff-only`, clean tree. If the
   release points at a docs page that just changed (a privacy policy, a
   Store link), the docs deploy must be green first.
2. **Write the notes** — `.github/release-notes/vX.Y.Z.md`. This is what
   users read on the release page: headlines first, in their terms. Say
   whether server and client both need the update or the client alone;
   name the protocol numbers when they move; one line for the Audio
   Layer and one for the Store ("the Store package is built from this
   very `.exe` and goes live after certification"). Commit it.
3. **Bump**: `pnpm run release:bump -- X.Y.Z`. It writes the version
   into the six `package.json` files (the root's drives `/api/health`
   and the About box) and the Audio Layer's `Cargo.toml` — the daemon
   reports the product version, so the Store package (`X.Y.Z.0`) and
   the daemon's log agree — then regenerates
   `server/THIRD_PARTY_NOTICES.txt` (it names `@amphi/shared@<version>`)
   and `Cargo.lock`'s two workspace entries. It refuses, before writing
   a byte, when the versions in the tree disagree, when
   `.github/release-notes/vX.Y.Z.md` is missing, when X.Y.Z is not
   above the current version (the Store takes no version twice), or
   when the tree is dirty — and it prints the gates it did not run.
4. **Gates, on the release tree, before the tag** — a tag whose release
   run fails is a tag burned:
   - `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`,
     `pnpm test:e2e`, `pnpm run licenses:check`;
   - in `layer/`: `cargo fmt --check`,
     `cargo clippy --workspace --all-targets -- -D warnings`,
     `cargo test`, and the release job's two builds:

     ```sh
     cargo build --release -p amphitheater-layer-app --features engine
     cargo xwin build --release -p amphitheater-layer-app --features engine --target x86_64-pc-windows-msvc
     ```
5. **One commit**, `X.Y.Z: <headline>` — versions, notices and notes,
   no product code. The commit message is where the release's story
   goes: what moves, the gates as measured. Push `main`.

## 1. The tag

`git tag vX.Y.Z && git push origin vX.Y.Z` — a lightweight tag; the
push is the trigger. Two workflows follow, in order:

- `.github/workflows/release.yml` (about ten minutes). `checks` — full
  install, typecheck, lint, test, notices current — gates the two
  publishers. `layer` builds the daemon twice (Linux with the PipeWire
  engine, Windows by cross compile) and creates the GitHub Release with
  five assets: the bare Windows `.exe` and its `.sha256`, the Linux
  `.tar.gz` and its `.sha256`, and `THIRD_PARTY_NOTICES.txt`. `docker`
  pushes `rhianmoraes/amphitheater:X.Y.Z` and `:latest`. The notes file
  is the release body; without it, GitHub's generated notes stand in.
- `.github/workflows/store-msix.yml` (about two minutes; fires on the
  release run's success, needs no hand). Downloads the released `.exe`,
  packs and installs the MSIX on a Windows runner, starts the daemon by
  its app ID and again through `amphitheater://audio-layer/`, and
  leaves the artifact `msix-vX.Y.Z`: the `.msix` and a test
  certificate.

Watch: `gh run list --workflow release.yml --limit 1`, then
`gh run watch <run-id>`.

## 2. Verify

- The release page: five assets, the curated notes as the body.
- The `docker` job is green.
- The Store run is green and its log ends with `smoke test passed`,
  after three `log:` lines — `the daemon is up`,
  `registered nothing (the packaged rule)` (the manifest declares the
  scheme) and `the launch URL went through the manifest`.
- The Store run's summary carries the `.msix` SHA-256 — the same hash
  the artifact holds as `<name>.msix.sha256` beside the package.

If the Store run fails, the release itself is already final: fix
forward on `main`, merge, then dispatch `store-msix.yml` with the tag.
Nothing else repeats.

## 3. The Microsoft Store — by hand

1. Fetch the package: `pnpm run store:fetch -- vX.Y.Z`. It finds the
   green Store run whose artifact is `msix-vX.Y.Z`, downloads it to
   `~/Downloads/amphitheater-msix-vX.Y.Z/` and checks the package — the
   tag's version plus the Store's fourth part, `AmphitheaterLayer-X.Y.Z.0.msix`
   — against the sidecar; a mismatch or a missing sidecar stops it before
   anything reaches Partner Center.
   The `.cer` beside it is the test certificate; leave it.

2. Partner Center → the app → **Start submission** → _Packages_:
   upload the `.msix` — only the `.msix`. The `.cer` is the test
   certificate the workflow signed with; the Store signs the package
   itself. The Store reads the identity and the version from the
   manifest. Under _Submission options_ the publishing hold stays
   **Manual**. _Notes for certification_: only what a tester would
   otherwise miss. **Submit**.
3. Certification re-runs its automated checks on every submission —
   hours, up to three business days. Then **Publish now**.

Rejected is not published: the report names the test or the policy, the
same version may be resubmitted with a corrected listing, and only a
change to the `.exe` itself needs a new tag.

## 4. After

Nothing in the repo changes: the docs' "Getting it" page is
versionless, the Store page shows the new version within minutes, and
the Docker tag and the release assets are already out. The next release
starts at step 0.

## Why it is shaped this way

- The Store package is built from the GitHub Release, never the other
  way around: one set of bytes, one place it comes from.
- Every submission is certified again — the `runFullTrust` justification
  was a one-time review — so Store time is planned, never a surprise.
- The Store workflow runs from `main`: GitHub fires `workflow_run` only
  for a workflow file on the default branch, so a change to it must be
  on `main` before the tag that should use it.
