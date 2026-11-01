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
//! WASAPI engine needs only the SDK (verified in AL4's cross-build).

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

    #[cfg(target_os = "linux")]
    let (sources, pipewire) = {
        let engine = vendor.join("pipewire_engine.cpp");
        (vec![shim, engine], true)
    };

    #[cfg(target_os = "windows")]
    let (sources, pipewire) = {
        let engine = vendor.join("wasapi_engine.cpp");
        (vec![shim, engine], false)
    };

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        println!("cargo:warning=unsupported target for real engines; use --engine mock");
        return;
    }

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
