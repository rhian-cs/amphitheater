//! The headless Amphitheater Audio Layer binary (Task 12 AL3).
//!
//! Everything interesting lives in `amphitheater-layer-core`; this
//! file only decides the wiring: where state lives, which engine to
//! use, and how to stop. The tray, pairing dialog, and install
//! polish are AL4.

use std::path::PathBuf;
use std::sync::Arc;

#[cfg(feature = "engine")]
mod engine_ffi;

use amphitheater_layer_core::{DenyNewOrigins, Engine, ServerConfig, serve};
use clap::Parser;

/// XDG data home → the daemon's state (the allowlist). Per-user, no
/// root anywhere.
fn default_state_dir() -> PathBuf {
    let data_home = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share")))
        .unwrap_or_else(|| PathBuf::from("."));

    data_home.join("amphitheater-audio-layer")
}

#[derive(Clone, Copy, PartialEq, Eq, clap::ValueEnum)]
enum EngineArg {
    /// The real capture engine (built only with the `engine` feature)
    Auto,
    /// Inert engine, for wiring tests
    Mock,
}

#[derive(Parser)]
#[command(
    name = "amphitheater-audio-layer",
    about = "Per-app audio for browser sessions — the Amphitheater Audio Layer daemon",
    version
)]
struct Cli {
    /// Loopback port to bind (0 = ephemeral, for tests)
    #[arg(long, env = "AMPHI_LAYER_PORT", default_value_t = amphitheater_layer_core::LAYER_DEFAULT_PORT)]
    port: u16,

    /// Pre-allow an origin — the headless stand-in for AL4's pairing
    /// dialog; repeatable
    #[arg(long = "allow-origin", value_name = "ORIGIN")]
    allow_origins: Vec<String>,

    /// Where the allowlist persists
    /// (default: $XDG_DATA_HOME/amphitheater-audio-layer)
    #[arg(long, value_name = "DIR")]
    state_dir: Option<PathBuf>,

    /// Which engine to run
    #[arg(long, value_enum, default_value_t = EngineArg::Auto)]
    engine: EngineArg,
}

fn main() {
    // Rule 6: everything logs to stdout; a state change that isn't
    // logged didn't happen.
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with_target(false)
        .compact()
        .init();

    let cli = Cli::parse();

    let state_dir = cli.state_dir.unwrap_or_else(default_state_dir);
    let allowlist_path = state_dir.join("allowlist.json");

    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(err) => {
            eprintln!("fatal: tokio runtime failed to build: {err}");
            std::process::exit(1);
        }
    };

    runtime.block_on(async move {
        tracing::info!(
            "amphitheater-audio-layer {} starting (port {}, state {})",
            env!("CARGO_PKG_VERSION"),
            cli.port,
            allowlist_path.display()
        );

        let config = ServerConfig {
            port: cli.port,
            daemon_version: env!("CARGO_PKG_VERSION").to_owned(),
            allowlist_path: Some(allowlist_path),
            pairing: Arc::new(DenyNewOrigins),
            engine: pick_engine(cli.engine),
        };

        let server = match serve(config).await {
            Ok(server) => server,
            Err(reason) => {
                tracing::error!("fatal: {reason}");
                std::process::exit(1);
            }
        };

        for origin in &cli.allow_origins {
            server.allow(origin).await;
            tracing::info!("pairing: pre-allowed {origin}");
        }

        wait_for_shutdown().await;
        tracing::info!("shutting down");
        server.shutdown().await;
    });
}

fn pick_engine(engine: EngineArg) -> Box<dyn Engine + Send> {
    #[cfg(feature = "engine")]
    if engine == EngineArg::Auto {
        return Box::new(engine_ffi::RelayEngine::new());
    }

    #[cfg(not(feature = "engine"))]
    if engine == EngineArg::Auto {
        tracing::warn!(
            "built without the `engine` feature — using the mock engine \
             (rebuild with --features engine for real capture)"
        );
    }

    let (engine, _handle) = amphitheater_layer_core::mock_engine();
    Box::new(engine)
}

async fn wait_for_shutdown() {
    // SIGTERM on unix (systemd stop), Ctrl-C everywhere else.
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};

        let mut term = match signal(SignalKind::terminate()) {
            Ok(term) => term,
            Err(err) => {
                tracing::error!("SIGTERM handler failed: {err}");
                return;
            }
        };
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = term.recv() => {}
        }
    }

    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
