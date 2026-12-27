//! Compiles the capture-engine submodule + our FFI shim when the
//! `engine` feature is on (plan §5.1). Without the feature nothing
//! native is built — `cargo build` works on a bare machine and the
//! binary runs `--engine mock`.
//!
//! Paths must be manifest-relative: build.rs runs with its CWD at
//! the crate root (`layer/app`), while the engines live in the
//! capture-engine submodule at the workspace root
//! (`layer/vendor/bnuuy-audio-capture/native`) and our shim in `app/ffi/`.
//!
//! Linux: PipeWire via pkg-config (libpipewire-0.3 — Fedora package
//! `pipewire-devel`, Debian `libpipewire-0.3-dev`). Windows: the
//! WASAPI engine needs only the SDK headers (cargo-xwin provides
//! them; the C++ side needs clang-cl — Fedora `dnf install clang`).
//!
//! NOTE: cfg attributes here describe the HOST, not the target —
//! engine selection must read CARGO_CFG_TARGET_OS.

use std::path::{Path, PathBuf};

fn main() {
    let manifest =
        PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".to_owned()));
    let engines = manifest.join("../vendor/bnuuy-audio-capture/native");
    let shim_dir = manifest.join("ffi");

    println!("cargo:rerun-if-changed={}", engines.display());
    println!("cargo:rerun-if-changed={}", shim_dir.display());

    if env_feature("engine") {
        // A fresh clone, a new worktree or a CI checkout without
        // submodules leaves the submodule dir empty — say the fix
        // instead of dying on a missing #include.
        if !engines.join("engine.h").exists() {
            panic!(
                "bnuuy-audio-capture is not checked out at {} — run: \
                 git submodule update --init",
                engines.display()
            );
        }

        build_engines(&engines, &shim_dir);
    }

    if target_os() == "windows" {
        embed_windows_resources();
    }
}

fn target_os() -> String {
    // The target, not the host — cfg attributes in build.rs describe
    // this machine, cross-compile or not.
    std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default()
}

// Version info + icon + manifest so the unsigned Windows exe isn't a
// blank slate for SmartScreen/AV heuristics (which key on missing
// CompanyName/ProductDescription in unsigned, cross-compiled Rust
// binaries) and so file Properties / Task Manager say what it is.
// Signing (the actual reputation fix) is a separate, pending decision.
fn embed_windows_resources() {
    println!("cargo:rerun-if-changed=icons/app.ico");
    println!("cargo:rerun-if-changed=app.manifest");

    let mut resource = winresource::WindowsResource::new();
    resource.set("CompanyName", "rhian-cs");
    resource.set("FileDescription", "Amphitheater Audio Layer");
    resource.set("ProductName", "Amphitheater Audio Layer");
    resource.set("LegalCopyright", "© 2026 Rhian Moraes");
    // FileVersion/ProductVersion default to CARGO_PKG_VERSION — the
    // layer's own version (Cargo.toml); the protocol number is the
    // only compatibility signal; this is display metadata.
    resource.set_icon("icons/app.ico");
    resource.set_manifest_file("app.manifest");

    if let Err(err) = resource.compile() {
        panic!("windows resource compile failed: {err}");
    }
}

fn env_feature(name: &str) -> bool {
    std::env::vars().any(|(key, _)| key == format!("CARGO_FEATURE_{}", name.to_uppercase()))
}

fn build_engines(engines: &Path, shim_dir: &Path) {
    let shim = shim_dir.join("engine_ffi.cpp");

    let target_os = target_os();

    let (sources, pipewire) = match target_os.as_str() {
        "linux" => (vec![shim, engines.join("pipewire_engine.cpp")], true),
        "windows" => (vec![shim, engines.join("wasapi_engine.cpp")], false),
        other => {
            println!(
                "cargo:warning=unsupported target {other} for real engines; use --engine mock"
            );
            return;
        }
    };

    // cfg!() here describes the HOST (build.rs compiles for the
    // host); CARGO_CFG_TARGET_OS names the target. Both needed.
    let is_cross = target_os == "windows" && !cfg!(target_os = "windows");

    let mut build = cc::Build::new();
    build
        .cpp(true)
        .std("c++17")
        .include(engines)
        // The submodule's upstream code (rule 5): we don't warning-check
        // it, same as its own build. Catches real errors, skips the
        // missing-field-initializers noise of designated initializers.
        .warnings(false)
        .files(&sources);

    // Cross-compiling the engine from Linux: clang-cl speaks MSVC
    // C++ and finds cargo-xwin's CRT/SDK headers; llvm-lib makes the
    // COFF archive (Fedora: `dnf install clang llvm`). Native Windows
    // builds keep cc's defaults (cl.exe / lib.exe).
    if is_cross {
        build.compiler("clang-cl");
        build.archiver("llvm-lib");
    }

    // Static CRT on Windows (.cargo/config.toml sets +crt-static for
    // Rust; this sets /MT for the C++) — a self-contained .exe, no
    // VC++ redistributable needed on the machine.
    if target_os == "windows" {
        build.static_crt(true);
    }

    if pipewire {
        // The engines are the pkg-config-using kind; probe the same
        // way cmake-js upstream does, through the .pc file.
        let output = match std::process::Command::new("pkg-config")
            .args(["--cflags", "--libs", "libpipewire-0.3"])
            .output()
        {
            Ok(output) => output,
            Err(err) => panic!("pkg-config probe failed: {err}"),
        };

        if !output.status.success() {
            panic!(
                "pkg-config found no libpipewire-0.3 — install the PipeWire \
                 dev headers (Fedora: pipewire-devel, Debian/Ubuntu: \
                 libpipewire-0.3-dev) or build without --features engine"
            );
        }

        let flags = String::from_utf8_lossy(&output.stdout);
        for flag in flags.split_whitespace() {
            if let Some(path) = flag.strip_prefix("-I") {
                build.include(path);
            } else if let Some(path) = flag.strip_prefix("-L") {
                println!("cargo:rustc-link-search=native={path}");
            } else if let Some(lib) = flag.strip_prefix("-l") {
                println!("cargo:rustc-link-lib=dylib={lib}");
            }
        }
    }

    build.compile("bnuuy_engine_ffi");
}
