//! The listener: one loopback port serving both faces — `/health`
//! for the browser probe (CORS-open: the body is tenant-proof) and
//! the WS session endpoint behind the origin gate (allowlist only —
//! origins are added by hand in the tray, an unknown one is told so
//! on the wire), then the subprotocol/version check and the
//! single-client rule — in that order: the gate answers first.
//!
//! axum owns the HTTP half (hand-rolled HTTP parsing is exactly the
//! kind of code this repo doesn't hand-write); the WS upgrade is
//! tungstenite underneath, per the plan's stack.

use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::extract::ws::{Message, WebSocket};
use axum::extract::{State, WebSocketUpgrade as WsUpgrade};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Json, Response};
use axum::routing::get;
use tokio::sync::mpsc::channel;

use crate::allowlist::Allowlist;
use crate::audio::AudioCore;
use crate::engine::{Engine, EngineEvent};
use crate::protocol::{
    DaemonMessage, LAYER_BUSY_MESSAGE, LAYER_DAEMON_NAME, LAYER_NOT_ALLOWED_MESSAGE,
    LAYER_PROTOCOL_VERSION, LayerHealth, layer_subprotocol, parse_subprotocol,
};
use crate::session::{CONTROL_CAPACITY, FRAME_CAPACITY, Registry, SessionCtx, run_session};
use crate::status::{ServerState, StatusSink};

pub struct ServerConfig {
    /// The port from the plan constant, or an override
    /// (`AMPHI_LAYER_PORT` / `--port` — tests use 0 for ephemeral).
    pub port: u16,
    /// What welcome/health report as the daemon version.
    pub daemon_version: String,
    /// Where the allowlist persists; None = in-memory (tests).
    pub allowlist_path: Option<PathBuf>,
    /// The capture engine (mock in tests and --engine mock).
    pub engine: Box<dyn Engine + Send>,
    /// Where tray/test-visible state transitions go.
    pub status: StatusSink,
}

impl Default for ServerConfig {
    /// A configuration with no persistence and a deny-everything
    /// policy — the pieces tests override piecewise.
    fn default() -> Self {
        Self {
            port: 0,
            daemon_version: String::new(),
            allowlist_path: None,
            engine: Box::new(crate::engine::mock_engine().0),
            status: StatusSink::channel(),
        }
    }
}

#[derive(Clone)]
struct AppState {
    daemon_version: Arc<String>,
    allowlist: Arc<Allowlist>,
    core: Arc<AudioCore>,
    registry: Arc<Registry>,
    status: StatusSink,
}

/// What the operator (tests, later the tray) holds: the bound
/// address, revocation, and a graceful stop.
pub struct ServerHandle {
    pub local_addr: SocketAddr,
    state: AppState,
    shutdown: tokio::sync::watch::Sender<bool>,
    dispatcher: tokio::task::JoinHandle<()>,
    server: tokio::task::JoinHandle<()>,
    core: Arc<AudioCore>,
}

impl ServerHandle {
    /// Allows an origin (persisted) — the tray's Add site… (after
    /// parsing the pasted URL) and the CLI's --allow-origin alike.
    pub async fn allow(&self, origin: &str) -> bool {
        self.state.allowlist.allow(origin).await
    }

    /// Revokes an origin: off the allowlist, live session killed
    /// (which untaps). Returns whether a live session was hit.
    pub async fn revoke(&self, origin: &str) -> bool {
        self.state.allowlist.remove(origin).await;
        self.state.registry.revoke(origin)
    }

    pub async fn is_allowed(&self, origin: &str) -> bool {
        self.state.allowlist.is_allowed(origin).await
    }

    /// The allowlist snapshot (the tray's Allowed-sites menu).
    pub async fn allowed_origins(&self) -> Vec<String> {
        self.state.allowlist.origins().await
    }

    /// The tray/tests observe the daemon: Idle → Connected →
    /// Capturing → …
    pub fn subscribe(&self) -> tokio::sync::watch::Receiver<ServerState> {
        self.state.status.subscribe()
    }

    /// Graceful stop: sessions drain, the engine is torn down and
    /// joined (no callbacks after this returns).
    pub async fn shutdown(self) {
        let _ = self.shutdown.send(true);
        let _ = self.server.await;

        self.dispatcher.abort();
        let _ = self.dispatcher.await;

        self.core.shutdown();
    }
}

/// Why [`serve`] refused to start — typed so the caller can tell the
/// one benign case (the port is taken) from real failures.
///
/// A taken port is almost always an Audio Layer that is already
/// running: started twice, or launched from the browser while the
/// tray is up. That instance should exit quietly; everything else
/// is a `fatal:`.
#[derive(Debug)]
pub enum ServeError {
    /// The capture engine didn't start (the reason is the engine's).
    Engine(String),
    /// The loopback port couldn't be bound.
    Bind {
        addr: SocketAddr,
        source: std::io::Error,
    },
}

impl ServeError {
    /// The port was taken (`AddrInUse`).
    pub fn is_port_in_use(&self) -> bool {
        matches!(
            self,
            ServeError::Bind { source, .. } if source.kind() == std::io::ErrorKind::AddrInUse
        )
    }
}

impl std::fmt::Display for ServeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ServeError::Engine(reason) => write!(f, "audio engine failed to start: {reason}"),
            ServeError::Bind { addr, source } => write!(f, "bind {addr} failed: {source}"),
        }
    }
}

/// Binds 127.0.0.1 only (plan §5.2 — never LAN, never a wildcard)
/// and serves until [`ServerHandle::shutdown`].
///
/// The bind comes FIRST, before the engine starts: a second instance
/// fails right there with nothing spun up and nothing to tear down,
/// and the caller can tell that case apart ([`ServeError`]).
pub async fn serve(config: ServerConfig) -> Result<ServerHandle, ServeError> {
    let addr = SocketAddrV4::new(Ipv4Addr::LOCALHOST, config.port);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|source| ServeError::Bind {
            addr: addr.into(),
            source,
        })?;

    // Practically infallible after a successful bind; the same
    // shape keeps the caller's handling single-branched.
    let bound = listener.local_addr().map_err(|source| ServeError::Bind {
        addr: addr.into(),
        source,
    })?;
    tracing::info!("{} listening on {bound}", LAYER_DAEMON_NAME);

    let (core, engine_rx) = AudioCore::start(config.engine).map_err(|reason| {
        tracing::error!("audio engine failed to start: {reason}");
        ServeError::Engine(reason)
    })?;
    let core = Arc::new(core);

    let state = AppState {
        daemon_version: Arc::new(config.daemon_version),
        allowlist: Arc::new(Allowlist::load(config.allowlist_path.as_deref())),
        registry: Arc::new(Registry::new()),
        core: Arc::clone(&core),
        status: config.status,
    };

    // The dispatcher: engine events → the live session, with the
    // tap gate (frames only while a share is active — enforced, not
    // assumed). The engine→dispatcher lane stays unbounded: this
    // task's only work is a try_send, so it never parks and the
    // lane can't accumulate.
    let dispatcher_state = state.clone();
    let dispatcher = tokio::spawn(async move {
        let mut engine_rx = engine_rx;
        while let Some(event) = engine_rx.recv().await {
            dispatch_event(&dispatcher_state, event);
        }
    });

    let app = Router::new()
        .route("/health", get(health))
        .route("/", get(session_endpoint))
        .with_state(state.clone());

    let (shutdown_tx, mut shutdown_rx) = tokio::sync::watch::channel(false);
    let server = tokio::spawn(async move {
        let serve = axum::serve(listener, app).with_graceful_shutdown(async move {
            let _ = shutdown_rx.changed().await;
        });
        if let Err(err) = serve.await {
            tracing::error!("server ended with error: {err}");
        }
    });

    Ok(ServerHandle {
        local_addr: bound,
        state,
        shutdown: shutdown_tx,
        dispatcher,
        server,
        core,
    })
}

fn dispatch_event(state: &AppState, event: EngineEvent) {
    match event {
        EngineEvent::Sources(sources) => {
            let sources: Vec<_> = sources
                .iter()
                .filter(|s| !crate::audio::is_own_process(s.pid))
                .map(|s| s.into())
                .collect();
            state
                .registry
                .send(crate::protocol::DaemonMessage::Sources { sources });
        }

        EngineEvent::Data(frame) => {
            if state.core.is_tapping() {
                state.registry.send_frame(frame);
            }
        }

        EngineEvent::Error(message) => {
            tracing::warn!("engine error: {message}");
            state.status.set(ServerState::Faulted {
                reason: message.clone(),
            });
            state
                .registry
                .send(crate::protocol::DaemonMessage::error(message));
        }
    }
}

/* /health ------------------------------------------------------------- */

async fn health(State(state): State<AppState>, headers: HeaderMap) -> Response {
    // CORS-open by design (revised 2026-11-02): the body is
    // tenant-proof (name + versions only), any page may learn the
    // daemon exists — presence leaks through the WS port anyway —
    // and the readable probe is what lets the page say "not
    // allowed" instead of "not installed". The origin gate lives
    // on the session endpoint, where it belongs.
    let mut response = Json(LayerHealth::body(&state.daemon_version)).into_response();

    if let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .and_then(|origin| origin.parse().ok())
    {
        let headers = response.headers_mut();
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
        headers.insert(header::VARY, header::ORIGIN.into());
    }

    response
}

/* The WS session endpoint -------------------------------------------- */

async fn session_endpoint(
    State(state): State<AppState>,
    headers: HeaderMap,
    upgrade: WsUpgrade,
) -> Response {
    // The subprotocol names the client's protocol number (the one
    // version the system has). Not ours at all → not our tenant.
    let offered = headers
        .get(header::SEC_WEBSOCKET_PROTOCOL)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    let Some(client_version) = parse_subprotocol(offered) else {
        tracing::warn!("session: refused — wrong subprotocol ({offered:?})");
        return error_page(StatusCode::BAD_REQUEST, "wrong subprotocol");
    };

    // The origin gate answers FIRST — before any talking refusal.
    // The browser always sends Origin on WS; the allowlist is the
    // whole answer (hand-added, never prompted). Everything a
    // stranger can hear from this endpoint ends at this gate — the
    // only pre-gate structured answer the daemon gives anyone is
    // /health's deliberately tenant-proof body.
    let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_owned())
    else {
        tracing::warn!("session: refused — no Origin header");
        return error_page(StatusCode::FORBIDDEN, "missing origin");
    };

    // An unknown origin is told so on the wire, busy-style, so the
    // page can name the state and point at the tray — but only when
    // the offer speaks our number (that frame rides the subprotocol
    // echo). A mismatched offer from a stranger is a plain 403: the
    // mismatch frame is undeliverable anyway (the browser fails
    // subprotocol negotiation before reading it), and a structured
    // answer to an ungated caller is exactly what the gate exists
    // to prevent.
    if !state.allowlist.is_allowed(&origin).await {
        tracing::warn!("session: refused — {origin} not allowed (add it from the tray)");
        if client_version != LAYER_PROTOCOL_VERSION {
            return error_page(StatusCode::FORBIDDEN, "origin not allowed");
        }
        return upgrade
            .protocols([layer_subprotocol()])
            .on_upgrade(refuse_not_allowed);
    }

    // A gated caller with a stale number still gets the talking
    // refusal: complete the upgrade and say which number we speak,
    // so the client can tell which side is stale. Echo THEIR
    // subprotocol so the browser opens the socket; the first frame
    // carries our number, then we close.
    if client_version != LAYER_PROTOCOL_VERSION {
        tracing::warn!(
            "session: protocol mismatch — client v{client_version}, daemon v{LAYER_PROTOCOL_VERSION}"
        );
        let echo = offered.to_owned();
        return upgrade.protocols([echo]).on_upgrade(refuse_protocol);
    }

    let ctx = SessionCtx {
        origin: origin.clone(),
        daemon_version: (*state.daemon_version).clone(),
        core: Arc::clone(&state.core),
        registry: Arc::clone(&state.registry),
        status: state.status.clone(),
    };

    upgrade
        .protocols([layer_subprotocol()])
        .on_upgrade(move |socket| async move {
            // The single-client rule (plan §10.6): the upgrade costs
            // nothing; the slot is taken here, first come first held.
            // A second tab completes the handshake only to be told
            // it's the loser — the message needs the socket.
            let (control_tx, control_rx) = channel(CONTROL_CAPACITY);
            let (frame_tx, frame_rx) = channel(FRAME_CAPACITY);
            if !state.registry.register(&origin, control_tx, frame_tx) {
                tracing::warn!("session: refusing second client ({origin})");
                refuse_busy(socket).await;
                return;
            }

            state.status.set(ServerState::Connected {
                origin: origin.clone(),
            });
            run_session(socket, ctx, control_rx, frame_rx).await;
        })
}

fn error_page(status: StatusCode, reason: &str) -> Response {
    (status, reason.to_owned()).into_response()
}

// The version-mismatch client's answer (gated callers only — the
// allowlist has already passed): our protocol number, then close.
async fn refuse_protocol(mut socket: WebSocket) {
    let _ = socket
        .send(Message::Text(
            serde_json::to_string(&DaemonMessage::unsupported_protocol())
                .unwrap_or_default()
                .into(),
        ))
        .await;
    let _ = socket.send(Message::Close(None)).await;
}

// The loser's message: sent on its own socket, then closed. The
// winner keeps the slot.
async fn refuse_busy(mut socket: WebSocket) {
    let _ = socket
        .send(Message::Text(
            serde_json::to_string(&DaemonMessage::error(LAYER_BUSY_MESSAGE))
                .unwrap_or_default()
                .into(),
        ))
        .await;
    let _ = socket.send(Message::Close(None)).await;
}

// The not-allowlisted origin's answer: said, then closed. No dialog
// ever fires from the network — sites are added by hand, in the tray.
async fn refuse_not_allowed(mut socket: WebSocket) {
    let _ = socket
        .send(Message::Text(
            serde_json::to_string(&DaemonMessage::error(LAYER_NOT_ALLOWED_MESSAGE))
                .unwrap_or_default()
                .into(),
        ))
        .await;
    let _ = socket.send(Message::Close(None)).await;
}
