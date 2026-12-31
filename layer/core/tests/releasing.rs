#![allow(clippy::expect_used, clippy::unwrap_used)]

//! `RELEASING.md` is only worth anything while its commands exist. The
//! runbook names workflows and `pnpm` scripts; a renamed script or a
//! moved workflow would turn the one list the maintainer reads per
//! release into a trap. So every workflow path and every `pnpm <script>`
//! it mentions is checked against the tree here, and the one invariant
//! it states about versions — the six `package.json`s move together —
//! is asserted on the tree as well.

use std::fs;

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
const RUNBOOK: &str = include_str!("../../../RELEASING.md");
const ROOT_PACKAGE_JSON: &str = include_str!("../../../package.json");

const SIX: [&str; 6] = [
    "package.json",
    "server/package.json",
    "client/package.json",
    "shared/package.json",
    "e2e/package.json",
    "docs/package.json",
];

/// The first word of `text`, as a command line sees it.
fn token(text: &str) -> &str {
    text.split(|c: char| c.is_whitespace() || c == '`' || c == ')')
        .next()
        .unwrap_or("")
}

/// Every `` `.github/workflows/<file>` `` the runbook mentions.
fn workflow_files(runbook: &str) -> Vec<&str> {
    const PREFIX: &str = "`.github/workflows/";
    runbook
        .match_indices(PREFIX)
        .map(|(at, _)| {
            let from = at + PREFIX.len();
            let to = from
                + runbook[from..]
                    .find('`')
                    .expect("a path opened with a backtick closes with one");
            &runbook[from..to]
        })
        .collect()
}

/// Every `pnpm <script>` or `pnpm run <script>` the runbook calls.
/// `pnpm install` and flags (`pnpm --filter …`, `pnpm -r …`) are not
/// scripts; neither is a word that could not be a script name.
fn pnpm_scripts(runbook: &str) -> Vec<&str> {
    runbook
        .match_indices("pnpm ")
        .filter_map(|(at, _)| {
            let rest = &runbook[at + "pnpm ".len()..];
            let first = token(rest);
            let name = if first == "run" {
                let after = &rest[first.len()..];
                token(after.trim_start())
            } else {
                first
            };
            let is_script_name = name.chars().next().is_some_and(|c| c.is_ascii_lowercase())
                && name.chars().all(|c| {
                    c.is_ascii_lowercase() || c.is_ascii_digit() || c == ':' || c == '-' || c == '_'
                });
            (name != "install" && is_script_name).then_some(name)
        })
        .collect()
}

/// The body of the root `package.json`'s `scripts` block.
fn root_scripts(package_json: &str) -> &str {
    let from = package_json
        .find("\"scripts\": {")
        .expect("the root package.json has a scripts block");
    let to = package_json[from..]
        .find("\n  }")
        .expect("the scripts block closes");
    &package_json[from..from + to]
}

/// The package's own `version` — the first one in the file, which in
/// these manifests precedes every dependency entry.
fn own_version(package_json: &str) -> &str {
    let at = package_json
        .find("\"version\"")
        .expect("a package.json carries a version");
    let rest = &package_json[at + "\"version\"".len()..];
    let open = rest.find('"').expect("the version is a string") + 1;
    let close = rest[open..].find('"').expect("the version closes") + open;
    &rest[open..close]
}

#[test]
fn every_workflow_the_runbook_names_exists() {
    let files = workflow_files(RUNBOOK);
    assert!(
        files.len() >= 2,
        "the runbook names its workflows by full path, found {files:?}"
    );
    for file in files {
        assert!(
            fs::metadata(format!("{ROOT}/.github/workflows/{file}")).is_ok(),
            "RELEASING.md names .github/workflows/{file}, which does not exist"
        );
    }
}

#[test]
fn every_pnpm_script_the_runbook_calls_exists() {
    let scripts = root_scripts(ROOT_PACKAGE_JSON);
    let called = pnpm_scripts(RUNBOOK);
    assert!(!called.is_empty(), "the runbook calls pnpm scripts");
    for script in called {
        assert!(
            scripts.contains(&format!("\"{script}\":")),
            "RELEASING.md calls `pnpm {script}`, which the root package.json does not define"
        );
    }
}

#[test]
fn the_six_package_jsons_carry_one_version() {
    let root = fs::read_to_string(format!("{ROOT}/{}", SIX[0])).expect("readable");
    let first = own_version(&root);
    for path in &SIX[1..] {
        let text = fs::read_to_string(format!("{ROOT}/{path}")).expect("readable");
        assert_eq!(
            own_version(&text),
            first,
            "{path} and {} disagree — the six move together",
            SIX[0]
        );
    }
}
