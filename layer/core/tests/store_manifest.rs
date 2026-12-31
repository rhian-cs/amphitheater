#![allow(clippy::expect_used, clippy::unwrap_used)]

//! The MSIX manifest must stay in step with the daemon and with the
//! package identity the Store holds. A manifest nobody parses is a
//! manifest nobody notices drifting: a scheme spelled one way in code
//! and another in the package is a browser launch that silently opens
//! nothing. Pure std — the file is ours and small, so a scan beats an
//! XML dependency. The same file holds the packaging scripts and the
//! workflow to the two rules a test can check: Windows PowerShell
//! 5.1 reads a BOM-less script as ANSI, so they stay ASCII; and the
//! workflow runs them under the shell they were tested on.

use amphitheater_layer_core::LAYER_LAUNCH_URL;

const MANIFEST: &str = include_str!("../../store/AppxManifest.xml");
const APP_CARGO_TOML: &str = include_str!("../../app/Cargo.toml");
const STORE_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../store");

/// The first attribute `name` on the first `<element ...>` tag.
fn attr(element: &str, name: &str) -> String {
    let mut from = 0;
    let open = loop {
        let at = MANIFEST[from..]
            .find(&format!("<{element}"))
            .unwrap_or_else(|| panic!("no <{element}> in the manifest"))
            + from;
        // `<Application` must not stop at `<Applications>`.
        let after = MANIFEST[at + element.len() + 1..].chars().next();
        if after.is_some_and(|c| c.is_whitespace() || c == '>' || c == '/') {
            break at;
        }
        from = at + 1;
    };
    let tag_end = open
        + MANIFEST[open..]
            .find('>')
            .unwrap_or_else(|| panic!("<{element}> tag never closes"));
    let tag = &MANIFEST[open..tag_end];

    let needle = format!("{name}=\"");
    let at = tag
        .find(&needle)
        .unwrap_or_else(|| panic!("<{element}> has no {name} attribute: {tag}"));
    let value = &tag[at + needle.len()..];
    value.split('"').next().unwrap_or_default().to_owned()
}

/// The text of the first `<element>text</element>` pair.
fn text(element: &str) -> String {
    let open = MANIFEST
        .find(&format!("<{element}>"))
        .unwrap_or_else(|| panic!("no <{element}> in the manifest"));
    let rest = &MANIFEST[open + element.len() + 2..];
    rest.split(&format!("</{element}>"))
        .next()
        .unwrap_or_default()
        .to_owned()
}

/// The IHDR dimensions of a PNG under `store/`, given the manifest's
/// backslash form of its path.
fn png_size(path: &str) -> (u32, u32) {
    let full = format!("{STORE_DIR}/{}", path.replace('\\', "/"));
    let bytes = std::fs::read(&full).unwrap_or_else(|e| panic!("{full}: {e}"));
    // 8-byte signature, then the IHDR chunk: 4-byte length, "IHDR",
    // then the dimensions.
    assert_eq!(&bytes[12..16], b"IHDR", "{full}: not a PNG");

    let width = u32::from_be_bytes(bytes[16..20].try_into().expect("IHDR is 4 bytes"));
    let height = u32::from_be_bytes(bytes[20..24].try_into().expect("IHDR is 4 bytes"));
    (width, height)
}

/// The scheme `LAYER_LAUNCH_URL` opens with, which is also the name of
/// the registry key the bare `.exe` writes (`scheme::SCHEME`).
fn launch_scheme() -> String {
    LAYER_LAUNCH_URL
        .split("://")
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase()
}

/// `[package] name` from the app's Cargo.toml — the binary's crate
/// name, hence the file the cross-build produces.
fn app_package_name() -> String {
    let line = APP_CARGO_TOML
        .lines()
        .find(|l| l.starts_with("name = "))
        .expect("app/Cargo.toml has a name line");
    line.split('"').nth(1).unwrap_or_default().to_owned()
}

#[test]
fn identity_is_the_store_registration() {
    // The public values Partner Center issued for the reserved name;
    // the Store rejects a package whose Publisher differs.
    assert_eq!(attr("Identity", "Name"), "RhianMoraes.Amphitheater");
    assert_eq!(
        attr("Identity", "Publisher"),
        "CN=890776BD-8F8B-4818-A6EE-7B04896CA83D"
    );
    assert_eq!(text("PublisherDisplayName"), "Rhian Moraes");
    assert_eq!(attr("Identity", "ProcessorArchitecture"), "x64");

    // Four numbers, each a u16: pack.ps1 stamps the real one.
    let parts: Vec<u16> = attr("Identity", "Version")
        .split('.')
        .map(|p| p.parse().expect("version part parses as u16"))
        .collect();
    assert_eq!(parts.len(), 4, "the version is four parts");
}

#[test]
fn protocol_is_the_launch_url_scheme() {
    let scheme = launch_scheme();

    // The manifest hands the daemon the URI as its first argument,
    // exactly as the bare .exe's "<exe>" "%1" command does.
    assert_eq!(attr("uap3:Protocol", "Name"), scheme);
    assert_eq!(attr("uap3:Protocol", "Parameters"), "%1");

    // The registry key the portable .exe writes is its ProgID; naming
    // it tells Windows to hand that association to the package.
    assert_eq!(text("rescap3:MigrationProgId"), scheme);
}

#[test]
fn application_is_the_release_binary_at_full_trust() {
    // Same binary as the GitHub release, under its build name.
    assert_eq!(
        attr("Application", "Executable"),
        format!("{}.exe", app_package_name())
    );
    assert_eq!(
        attr("Application", "EntryPoint"),
        "Windows.FullTrustApplication"
    );
    assert_eq!(
        attr("Application", "uap10:RuntimeBehavior"),
        "packagedClassicApp"
    );
    assert_eq!(attr("Application", "uap10:TrustLevel"), "mediumIL");
    assert!(
        MANIFEST.contains("<rescap:Capability Name=\"runFullTrust\"/>"),
        "a full-trust app needs runFullTrust"
    );

    // The Id is half of the AUMID Windows launches the app by: ASCII,
    // no spaces, and it must not be empty.
    let id = attr("Application", "Id");
    assert!(!id.is_empty() && id.is_ascii() && !id.contains(' '));
}

#[test]
fn icons_exist_at_their_declared_sizes() {
    // What Windows reads for Start, the Apps list and the picker.
    assert_eq!(
        png_size(&attr("uap:VisualElements", "Square44x44Logo")),
        (44, 44)
    );
    assert_eq!(
        png_size(&attr("uap:VisualElements", "Square150x150Logo")),
        (150, 150)
    );
    assert_eq!(png_size(&text("Logo")), (50, 50));
}

/// A file's bytes, relative to `store/`.
fn bytes_at(path: &str) -> Vec<u8> {
    let full = format!("{STORE_DIR}/{path}");
    std::fs::read(&full).unwrap_or_else(|err| panic!("read {full}: {err}"))
}

#[test]
fn windows_powershell_files_stay_ascii() {
    // Windows PowerShell 5.1 reads a script without a BOM as the
    // machine's ANSI code page, and a workflow `run` block becomes a
    // script of that kind: one em dash in a message and the shell sees
    // bytes nobody wrote. pack.ps1 was written under this rule;
    // smoke.ps1 and the workflow are held to it.
    for file in [
        "pack.ps1",
        "smoke.ps1",
        "../../.github/workflows/store-msix.yml",
    ] {
        let bytes = bytes_at(file);
        let offender = bytes.iter().position(|byte| !byte.is_ascii());
        assert!(
            offender.is_none(),
            "{file} must stay ASCII-only for Windows PowerShell 5.1; first non-ASCII byte at {offender:?}"
        );
    }
}

#[test]
fn the_workflow_runs_the_shell_the_scripts_were_tested_on() {
    // Both scripts were written and run under Windows PowerShell 5.1 —
    // the Appx cmdlets' own shell; under pwsh 7 they would be
    // unvalidated. And an MSIX job only makes sense on Windows.
    let workflow = String::from_utf8(bytes_at("../../.github/workflows/store-msix.yml"))
        .expect("ASCII: the test above holds it to that");
    assert!(
        workflow.contains("shell: powershell"),
        "the job's default shell must be Windows PowerShell 5.1"
    );
    assert!(
        !workflow.contains("shell: pwsh"),
        "no step may switch to pwsh"
    );
    assert!(workflow.contains("runs-on: windows-"));

    // Audit L5: a mutable tag (v4, ...) can be repointed upstream; a
    // commit SHA makes that a visible diff. The other workflows hold
    // to the same rule by hand.
    let mut pinned = 0;
    for line in workflow.lines() {
        let Some(at) = line.find("uses:") else {
            continue;
        };
        let action = line[at + "uses:".len()..].trim_start();
        let Some((_, pin)) = action.split_once('@') else {
            panic!("{action} is not pinned to a commit");
        };
        let pin = pin.split_whitespace().next().unwrap_or_default();
        assert!(
            pin.len() == 40 && pin.bytes().all(|byte| byte.is_ascii_hexdigit()),
            "{action} pins to {pin}, not a full commit SHA"
        );
        pinned += 1;
    }
    assert!(
        pinned >= 2,
        "the checkout and the upload, at least: {pinned} pinned uses"
    );
}

#[test]
fn the_artifact_carries_the_msix_checksum() {
    // The release's .exe has a .sha256 beside it; so does the Store
    // package, in the same shape (hash, two spaces, name, LF) so that
    // scripts/store-fetch.mjs can check the download before the
    // maintainer uploads it. Written with WriteAllText in ASCII: PS 5.1's
    // Out-File would emit UTF-16, which no checksum reader expects.
    let workflow = String::from_utf8(bytes_at("../../.github/workflows/store-msix.yml"))
        .expect("ASCII: the test above holds it to that");
    assert!(
        workflow.contains("+ '.sha256'"),
        "a sidecar is written beside the .msix"
    );
    assert!(
        workflow.contains("$hash + '  ' + $msix.Name + [char]10"),
        "the sidecar is sha256sum's shape with an LF"
    );
    assert!(
        workflow.contains("System.Text.Encoding]::ASCII"),
        "the sidecar is written as plain ASCII, not UTF-16"
    );
    let upload = workflow
        .split("uses: actions/upload-artifact@")
        .nth(1)
        .expect("the artifact upload step");
    assert!(
        upload.contains("layer/store/out/*.sha256"),
        "the sidecar ships in the artifact"
    );
}
