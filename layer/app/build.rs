//! Compiles the vendored upstream engines + our FFI shim when the
//! `engine` feature is on (plan §5.1). Without the feature nothing
//! native is built — `cargo build` works on a bare machine and the
//! binary runs `--engine mock`.
//!
//! Paths must be manifest-relative: build.rs runs with its CWD at
//! the crate root (`layer/app`), while the vendored engines live at
//! the workspace root (`layer/vendor/relay-engines`).
//!
//! Linux: PipeWire via pkg-config (libpipewire-0.3 — Fedora package
//! `pipewire-devel`, Debian `libpipewire-0.3-dev`). Windows: the
//! WASAPI engine needs only the SDK headers (cargo-xwin provides
//! them; the C++ side needs clang-cl — Fedora `dnf install clang`).
//!
//! NOTE: cfg attributes here describe the HOST, not the target —
//! engine selection must read CARGO_CFG_TARGET_OS.

use std::path::PathBuf;

fn main() {
    let manifest =
        PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".to_owned()));
    let vendor = manifest.join("../vendor/relay-engines");

    println!("cargo:rerun-if-changed={}", vendor.display());

    if env_feature("engine") {
        build_engines(&vendor);
    }
}

fn env_feature(name: &str) -> bool {
    std::env::vars().any(|(key, _)| key == format!("CARGO_FEATURE_{}", name.to_uppercase()))
}

fn build_engines(vendor: &PathBuf) {
    let shim = vendor.join("engine_ffi.cpp");

    // The target, not the host: build.rs cfgs would pick this
    // machine's engines, cross-compile or not.
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();

    let (sources, pipewire) = match target_os.as_str() {
        "linux" => (vec![shim, vendor.join("pipewire_engine.cpp")], true),
        "windows" => (vec![shim, vendor.join("wasapi_engine.cpp")], false),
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
        .include(vendor)
        // Vendored upstream code (rule 5): we don't lint-warning-check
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

    build.compile("relay_engine_ffi");
}
