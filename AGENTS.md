# AGENTS.md — golden rules

Rules for anyone (human or AI) working in this repo. Read before touching
anything.

## 1. CONTEXT.md is the source of truth

**Read [`.agents/CONTEXT.md`](.agents/CONTEXT.md) first**, every session,
before writing code. If code and CONTEXT.md disagree, stop and ask which
one is wrong. **Update it after every change that changes the application**,
so it still describes the app as it is now.

**Present tense only — never history.** No dates, commit hashes, branch
names, task or plan codes, plan or checklist file names, work statuses
("landed", "shipped", "pending"), or test counts. A change's story — what
was done, why, its review rounds, its gate counts — goes in its commit
message; the past is the git log (`git log -S`, `git blame`). Rewrite or
delete old entries freely: when a task is done, the files it changed are the
ones the task needed, plus CONTEXT.md only if the application changed.
Design rationale older than this repo lives in the predecessor project's
notes (outside this repo).

## Workflow

1. The user asks for a plan. Know where the work will live first — which
   worktree and branch. If the user has not said, ask; never assume it is
   `main-worktree`. Draft the plan in `.scratch/<TOPIC>.md`; ask what is
   unclear.
2. The user answers; update the plan. Repeat until they ask for execution.
3. **The plan file is the only memory that survives a compaction.**
   Everything execution needs lives in it, never only in chat: decisions,
   the map of work (steps, files, what "done" means for each), any exact
   wording or diff shown for review, paths, commands and gotchas, the
   commit discipline, the verification. When you show something in chat
   that execution will need, put it in the plan in the same turn.
4. Execute in review-sized slices (rule 2), one commit per slice on the
   user's word. At every slice boundary — and before ending any turn with
   work in flight — update the plan's **Where things stand** (done, next,
   what the next slice needs) and apply the compaction test: could an agent
   that knows nothing but this file, AGENTS.md and the repo continue
   correctly? Record a new decision or exception when it arises. Finished
   investigation notes are dropped — the commit holds the result; never
   journal every step.
5. The user may stop and compact at any moment. On resume, read the plan
   file the summary names before anything else; if none is named, ask.

## `.scratch/`

Ephemeral working space, shared across worktrees through a symlink
(`.scratch -> ../.scratch`), git-ignored, never committed. Plans and
working notes go there — never the worktree root. Nothing in it is project
documentation or a record of any kind: CONTEXT.md and this file never
reference its contents, and everything in it is stale unless you created it
in the current session or the user pointed you to it.

**Update only the plan file you are working on.** Never edit another plan or
an older doc there to "keep it current" — that is record-keeping, not work.
A plan lives for the conversation that executes it and is never updated
after, unless the user asks.

## 2. Review-sized slices — the working agreement

Code lands **slowly, one review-sized slice at a time**. One slice — or
one piece of one slice — per change. Every change must leave the repo
working: typecheck + lint + tests green, existing features unbroken.
**Tests ship with the code.** The maintainer reviews every change and gives
feedback; fixing and refactoring on feedback is part of the loop. The
maintainer reviews every change; nothing counts as landed until
reviewed. Prefer small rewrites over growing abstractions early.

Run `pnpm typecheck` after a change that can move types — new/renamed
exports, cross-package edits, i18n key changes, tsconfig or dependency
touches — and always before handing over for review. Don't run it after
every cosmetic edit; that's wasteful. (Type errors that only show up in
the next agent's session are the expensive kind.)

**Note for outside readers:** the working agreement (slice reviews, the
predecessor notes) describes how this repo's maintainer develops; the
rules below apply to any contribution regardless.

## 3. "Very very simple" is a requirement, not a mood

- No new dependency without a one-line justification (in the change
  summary or CONTEXT.md).
- `server/THIRD_PARTY_NOTICES.txt` is **generated** by
  `pnpm run licenses`, never hand-edited. Any slice that moves
  `server/package.json` or `pnpm-lock.yaml` regenerates it in the same
  commit — otherwise `pnpm run licenses:check` fails, and the release
  `checks` job runs it, so a stale copy blocks a release.
- **Use the standard, battle-tested tool, not a handmade one.** Fewer
  maintained lines beats fewer dependencies. Codecs, crypto, auth,
  protocol plumbing, bundling: libraries. Hand-written code is for
  product logic only — and **never hand-roll auth/security**.
- **The workspace boundary is mechanical**: packages import each other
  only via `@amphi/shared` (`workspace:*`); pnpm's strict `node_modules`
  must stay strict (no phantom deps). Tooling lives at the root — no
  duplicate per-folder config; additions need a reason.
- pnpm 10 default-denies dependency build scripts; anything needing one
  goes in `onlyBuiltDependencies` deliberately.
- In-memory state by default. Only users/sessions persist. No features
  from CONTEXT.md's non-goals list until the maintainer explicitly moves them
  into scope. If a feature isn't in the plan, it doesn't get built
  "while we're here".

## 4. Ask, don't assume

If something is unspecified, ask the maintainer. If proceeding anyway is
genuinely low-risk, take the simplest option, state it in CONTEXT.md where
the change is described, and flag it in the summary. Treating your own
recommendation as a shared commitment is the classic failure — ask.

## 5. Third-party code (the capture-engine submodule)

- The only third-party source in the tree is the git submodule
  `layer/vendor/bnuuy-audio-capture` (`@ventsin/audio-capture`, MIT) —
  pinned by commit, bumped deliberately (review the upstream diff;
  never `--remote` blindly).
- The daemon talks to it through one narrow, documented interface:
  `layer/app/ffi/engine_ffi.{h,cpp}` (our C ABI) →
  `layer/app/src/engine_ffi.rs`.
- MIT's notice ships with every layer binary: the release job
  generates `THIRD_PARTY_NOTICES.txt` from the submodule's LICENSE —
  never hand-maintain it.
- Fresh clones and worktrees start with an empty submodule dir:
  `git submodule update --init`; `build.rs` says so when it's
  missing.

## 6. Always observable

- Everything logs to stdout (pino on the server) with sensible levels —
  this project exists partly because a predecessor tool was
  undebuggable for lack of logs; never repeat that.
- A join/leave/share/stop/state-change event that isn't logged didn't
  happen.

## 7. Deployment conventions

- The reference deployment is Docker behind a TLS reverse proxy
  (Caddy): the app binds to loopback and the proxy terminates TLS; RTC
  media rides a UDP port range the proxy never touches. On SELinux
  hosts, bind mounts need the `:Z` label. IPv6-only hosts are a known
  (and supported) case.
- Secrets live only in `.env` (gitignored). Ports: pick an unused high
  port (check with `ss` first); dev and deployed ports stay split so a
  running dev server can't be mistaken for (or poison) the deployed
  instance.
- Local dev runs with plain `pnpm dev`-style commands, no containers.

## 8. Git etiquette

- No commits, pushes, branch creation, or history edits unless the maintainer
  asks.
- Keep diffs reviewable: one topic per change.

## 9. Hard limits

- **Microphone audio: never.** The only audio this app ever carries is
  screen audio (tab/system) captured as part of a screen share. Never
  call `getUserMedia` for audio — the webcam's call is `audio: false`,
  video only — and keep mic paths in the capture engine unwired.
- No p2p mesh, no recording/TURN, no multi-server
  — CONTEXT.md's non-goals list is binding, no matter how tempting.
  (Chat is the one exception: the ephemeral room text chat is in scope
  — see CONTEXT.md.)

## 10. Code style

- Vertical spacing is readability: separate the logical steps of a
  block (guards → work → return) with blank lines, not just top-level
  blocks. Dense code reads as clever; this codebase prefers obvious.
- Prefer self-documenting units over comments that narrate them — a
  comment should say *why*, the code should say *what*.
- Mechanical formatting belongs to the tools (prettier, oxlint), never
  to prose rules here; this section is only for what tools can't judge.
- Keep functions and components flat by construction, not by
  discipline: when one body accumulates distinct cases (switch arms,
  early-return variants, nested conditionals), split each case into its
  own component/function and let the parent be a dumb dispatcher.
  Nesting and cyclomatic complexity are design smells — the fix is
  extraction, not re-indenting.
- Booleans are predicates: name them `isX` / `hasX` / `canX`
  (`isBadId`, `hasPeers`), never nouns that read like values
  (`badId` reads as an id).
- Module-level constant tokens — config values, protocol constants,
  regexes, style/class strings — are SCREAMING_SNAKE_CASE (`PILL`,
  `MAX_ROOMS`, `ROOM_ID_PATTERN`). Values that hold runtime references
  or are computed at load stay camelCase (`app`, `pkg`, `port`).
- Responsive UI is mobile-first: base styles are the phone layout
  and `sm:`/`md:` variants are the desktop enhancement, never the
  other way round. New UI must work on a ~360 px viewport before
  it's polished for desktop — overflow goes behind a toggle (the
  navbar's `NavbarMenu` hamburger panel is the pattern), not
  `hidden` on small screens: items hidden on mobile are features
  lost on mobile.
- No hardcoded user-facing copy: every string a human reads in the UI
  comes from i18next — `useTranslation()` + `t('some.key')`, with the
  text living in `client/src/i18n/en.json` (EN-only for now; new
  languages = new JSON files, nothing else). Logic stores codes, not
  prose — components translate at render. The typed keys make a
  missing string a typecheck error, so don't bypass them.
