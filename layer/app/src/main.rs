// A tray daemon on Windows, not a console app: GUI subsystem means
// no terminal window appears (double-click, Start-menu shortcut).
// stdout becomes a dead sink there — Tee treats that as fine; the
// log file is the trail.
#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
// Tests may use expect/unwrap; production code may not.
#![cfg_attr(test, allow(clippy::expect_used, clippy::unwrap_used))]

//! The Amphitheater Audio Layer daemon (Task 12). Everything
//! interesting lives in `amphitheater-layer-core` and the sibling
//! modules here: this file is the wiring and the dispatcher —
//! sockets and signals in, one loop of small decisions out.

use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use amphitheater_layer_core::{
    LAYER_LAUNCH_URL, ServerConfig, ServerHandle, StatusSink, is_launch_url, serve,
};
use clap::Parser;

#[cfg(feature = "engine")]
mod engine_ffi;

mod dialogs;
mod icons;
mod scheme;
mod tray;

/// The OS-standard per-user data dir → the daemon's state
/// (allowlist, log): XDG data home on Linux, %APPDATA% (Roaming) on
/// Windows. No root anywhere.
fn default_state_dir() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("amphitheater-audio-layer")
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

    /// Pre-allow an origin (headless/automation — GUI users add
    /// sites from the tray's Add site… instead); repeatable
    #[arg(long = "allow-origin", value_name = "ORIGIN")]
    allow_origins: Vec<String>,

    /// Where the allowlist persists
    /// (default: $XDG_DATA_HOME/amphitheater-audio-layer)
    #[arg(long, value_name = "DIR")]
    state_dir: Option<PathBuf>,

    /// Which engine to run
    #[arg(long, value_enum, default_value_t = EngineArg::Auto)]
    engine: EngineArg,

    /// Run without the tray icon (the pairing dialog still works)
    #[arg(long)]
    no_tray: bool,

    /// Started from the browser: the launch URL the OS handed over
    /// (amphitheater://audio-layer). Recognized, never parsed — a
    /// launch is a plain start.
    #[arg(value_name = "URL")]
    launch_url: Option<String>,
}

fn main() {
    let cli = Cli::parse();

    let state_dir = cli.state_dir.unwrap_or_else(default_state_dir);
    if let Err(err) = std::fs::create_dir_all(&state_dir) {
        eprintln!(
            "fatal: cannot create state dir {}: {err}",
            state_dir.display()
        );
        std::process::exit(1);
    }
    let log_path = state_dir.join("layer.log");

    init_logging(&log_path);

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
            state_dir.display()
        );

        log_launch(cli.launch_url.as_deref());

        let status = StatusSink::channel();
        let config = ServerConfig {
            port: cli.port,
            daemon_version: env!("CARGO_PKG_VERSION").to_owned(),
            allowlist_path: Some(state_dir.join("allowlist.json")),
            engine: pick_engine(cli.engine),
            status: status.clone(),
        };

        let server = match serve(config).await {
            Ok(server) => server,
            Err(err) if err.is_port_in_use() => {
                // The quiet exit (BL1): an Audio Layer is most likely
                // already running — started twice, or launched from
                // the browser while the tray is up. The bind comes
                // before the engine, so nothing was spun up and
                // there is nothing to tear down: exit 0, at warn,
                // with no "shutting down".
                tracing::warn!(
                    "port {} is already in use — an Audio Layer is most likely already \
                     running (started twice, or from the browser); this instance exits",
                    cli.port
                );
                return;
            }
            Err(reason) => {
                tracing::error!("fatal: {reason}");
                std::process::exit(1);
            }
        };

        for origin in &cli.allow_origins {
            server.allow(origin).await;
            tracing::info!("gate: pre-allowed {origin}");
        }

        // Only the instance that won the port gets here (BL1), so a
        // second launch never re-registers (BL2).
        scheme::register_this_exe();

        if cli.no_tray {
            tracing::info!("tray disabled (--no-tray)");
            run_headless(&server).await;
        } else {
            run_with_tray(&server, status.subscribe(), &log_path).await;
        }

        tracing::info!("shutting down");
        server.shutdown().await;
    });
}

/// Why this instance was started — the browser-launch contract
/// (BL1).
///
/// The OS runs the daemon with the page's URL as its only argument,
/// and that argument is web-page-controlled input: it is recognized
/// by [`is_launch_url`] and never logged raw, never parsed. A
/// stranger's argument is ignored; either way the daemon starts
/// normally — the URL adds no behavior.
fn log_launch(launch_url: Option<&str>) {
    match launch_url {
        Some(arg) if is_launch_url(arg) => {
            tracing::info!("launch: started from the browser ({LAYER_LAUNCH_URL})");
        }
        Some(arg) => {
            tracing::warn!(
                "launch: unrecognized argument ignored ({} bytes)",
                arg.len()
            );
        }
        None => {}
    }
}

/// The tray loop: main as a dumb dispatcher (rule 10) — signals,
/// state changes, and menu commands in; one small handler each.
async fn run_with_tray(
    server: &ServerHandle,
    mut status: tokio::sync::watch::Receiver<amphitheater_layer_core::ServerState>,
    log_path: &std::path::Path,
) {
    let (tray, mut commands) = tray::spawn(env!("CARGO_PKG_VERSION")).await;

    let mut snapshot = tray::Snapshot::idle();
    let mut capturing_since: Option<Instant> = None;
    let mut ticker = tokio::time::interval(Duration::from_secs(30));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    refresh_snapshot(server, &status, &tray, &mut snapshot, &mut capturing_since).await;

    loop {
        tokio::select! {
            signal = wait_for_shutdown_signal() => {
                if signal {
                    break;
                }
            }

            Some(command) = commands.recv() => {
                match command {
                    tray::TrayCommand::Quit => {
                        tracing::info!("quit: tray menu");
                        break;
                    }
                    tray::TrayCommand::AddSite => {
                        // The dialog is native and blocking — off the
                        // async runtime.
                        let entered = tokio::task::spawn_blocking(dialogs::ask_site)
                            .await
                            .unwrap_or(None);

                        match entered
                            .as_deref()
                            .map(amphitheater_layer_core::origin_from_url)
                        {
                            Some(Some(origin)) => {
                                let newly = server.allow(&origin).await;
                                tracing::info!(
                                    "gate: {} {origin} (tray Add site)",
                                    if newly { "allowed" } else { "already listed" }
                                );
                            }
                            Some(None) => {
                                dialogs::bad_site(&entered.unwrap_or_default());
                            }
                            None => {} // cancelled — nothing to do
                        }
                    }
                    tray::TrayCommand::Revoke { origin } => {
                        tracing::info!("gate: revoked {origin} (tray menu)");
                        server.revoke(&origin).await;
                    }
                    tray::TrayCommand::OpenLogs => dialogs::open_logs(log_path),
                    tray::TrayCommand::About => dialogs::about(env!("CARGO_PKG_VERSION")),
                }
            }

            _ = status.changed() => {}

            _ = ticker.tick() => {
                // Only the live row's duration changes between real
                // transitions; skip the churn otherwise.
                if !matches!(
                    *status.borrow(),
                    amphitheater_layer_core::ServerState::Capturing { .. }
                ) {
                    continue;
                }
            }
        }

        refresh_snapshot(server, &status, &tray, &mut snapshot, &mut capturing_since).await;
    }
}

async fn refresh_snapshot(
    server: &ServerHandle,
    status: &tokio::sync::watch::Receiver<amphitheater_layer_core::ServerState>,
    tray: &tray::TrayHandle,
    snapshot: &mut tray::Snapshot,
    capturing_since: &mut Option<Instant>,
) {
    let state = status.borrow().clone();

    if matches!(
        state,
        amphitheater_layer_core::ServerState::Capturing { .. }
    ) && capturing_since.is_none()
    {
        *capturing_since = Some(Instant::now());
    }
    if !matches!(
        state,
        amphitheater_layer_core::ServerState::Capturing { .. }
    ) {
        *capturing_since = None;
    }

    let connected_origin = state.origin().map(str::to_owned);
    let allowed = server
        .allowed_origins()
        .await
        .into_iter()
        .map(|origin| tray::AllowedSite {
            connected: Some(origin.clone()) == connected_origin,
            origin,
        })
        .collect();

    *snapshot = tray::Snapshot {
        state,
        allowed,
        capturing_since: *capturing_since,
    };

    tray.refresh(snapshot.clone()).await;
}

async fn run_headless(server: &ServerHandle) {
    let mut status = server.subscribe();

    loop {
        tokio::select! {
            signal = wait_for_shutdown_signal() => {
                if signal {
                    break;
                }
            }
            // Watched even headless: transitions still hit the log
            // (rule 6).
            _ = status.changed() => {
                tracing::info!("state: {:?}", status.borrow());
            }
        }
    }
}

/// Logging: stdout always (rule 6), plus the state dir's layer.log
/// so "Open logs…" has something to open and a GUI-subsystem daemon
/// (no terminal) still leaves a trail.
fn init_logging(log_path: &std::path::Path) {
    let file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path)
        .map(|file| Arc::new(Mutex::new(file)))
        .map_err(|err| {
            eprintln!(
                "warning: cannot open {} for logging: {err}",
                log_path.display()
            );
            err
        })
        .ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with_target(false)
        .compact()
        .with_writer(move || Tee {
            stdout: std::io::stdout(),
            file: file.clone(),
        })
        .init();
}

struct Tee {
    stdout: std::io::Stdout,
    file: Option<Arc<Mutex<std::fs::File>>>,
}

impl Write for Tee {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        // Stdout failures (no terminal) must not kill logging.
        let _ = self.stdout.write_all(buf);
        if let Some(file) = &self.file
            && let Ok(mut file) = file.lock()
        {
            let _ = file.write_all(buf);
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        // A dead stdout (Windows GUI subsystem, no console) must not
        // mask the file flush — same contract as write.
        let _ = self.stdout.flush();
        if let Some(file) = &self.file
            && let Ok(mut file) = file.lock()
        {
            let _ = file.flush();
        }
        Ok(())
    }
}

fn pick_engine(engine: EngineArg) -> Box<dyn amphitheater_layer_core::Engine + Send> {
    #[cfg(feature = "engine")]
    if engine == EngineArg::Auto {
        return Box::new(engine_ffi::BnuuyEngine::new());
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

/// Ctrl-C everywhere; SIGTERM too on unix (systemd stop, tray quit
/// already arrives as a command).
async fn wait_for_shutdown_signal() -> bool {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};

        let mut term = match signal(SignalKind::terminate()) {
            Ok(term) => term,
            Err(err) => {
                tracing::error!("SIGTERM handler failed: {err}");
                return false;
            }
        };
        tokio::select! {
            _ = tokio::signal::ctrl_c() => true,
            _ = term.recv() => true,
        }
    }

    #[cfg(not(unix))]
    {
        tokio::signal::ctrl_c().await.is_ok()
    }
}
