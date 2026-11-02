//! The listener: one loopback port serving both faces — `/health`
//! for the browser probe (CORS readable only for allowlisted
//! origins) and the WS session endpoint behind the origin gate,
//! subprotocol check, and single-client rule.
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
use tokio::sync::mpsc::unbounded_channel;

use crate::allowlist::Allowlist;
use crate::audio::AudioCore;
use crate::engine::{Engine, EngineEvent};
use crate::pairing::PairingPolicy;
use crate::protocol::{
    DaemonMessage, LAYER_DAEMON_NAME, LAYER_PROTOCOL_VERSION, LayerHealth, layer_subprotocol,
    parse_subprotocol,
};
use crate::session::{Registry, SessionCtx, ToClient, run_session};
use crate::status::{ServerState, StatusSink};

pub struct ServerConfig {
    /// The port from the plan constant, or an override
    /// (`AMPHI_LAYER_PORT` / `--port` — tests use 0 for ephemeral).
    pub port: u16,
    /// What welcome/health report as the daemon version.
    pub daemon_version: String,
    /// Where the allowlist persists; None = in-memory (tests).
    pub allowlist_path: Option<PathBuf>,
    /// How unknown origins get their yes/no (AL3: headless deny;
    /// AL4: the tray's dialog policy).
    pub pairing: Arc<dyn PairingPolicy>,
    /// The capture engine (mock in tests and --engine mock).
    pub engine: Box<dyn Engine + Send>,
    /// Where tray/test-visible state transitions go. The pairing
    /// policy may hold the same sink (it sets [`ServerState::Pending`]).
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
            pairing: Arc::new(crate::pairing::DenyNewOrigins),
            engine: Box::new(crate::engine::mock_engine().0),
            status: StatusSink::channel(),
        }
    }
}

#[derive(Clone)]
struct AppState {
    daemon_version: Arc<String>,
    allowlist: Arc<Allowlist>,
    pairing: Arc<dyn PairingPolicy>,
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
    /// Allows an origin (persisted) — the operator path for headless
    /// pairing (the CLI's --allow-origin); AL4's tray uses the same
    /// method when a pairing dialog says Allow.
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

    /// The tray/tests observe the daemon: Idle → (Pending) →
    /// Connected → Capturing → …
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

/// Binds 127.0.0.1 only (plan §5.2 — never LAN, never a wildcard)
/// and serves until [`ServerHandle::shutdown`].
pub async fn serve(config: ServerConfig) -> Result<ServerHandle, String> {
    let (core, engine_rx) = AudioCore::start(config.engine).map_err(|reason| {
        tracing::error!("audio engine failed to start: {reason}");
        reason
    })?;
    let core = Arc::new(core);

    let state = AppState {
        daemon_version: Arc::new(config.daemon_version),
        allowlist: Arc::new(Allowlist::load(config.allowlist_path.as_deref())),
        pairing: config.pairing,
        registry: Arc::new(Registry::new()),
        core: Arc::clone(&core),
        status: config.status,
    };

    // The dispatcher: engine events → the live session, with the
    // tap gate (frames only while a share is active — enforced, not
    // assumed).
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

    let addr = SocketAddrV4::new(Ipv4Addr::LOCALHOST, config.port);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|err| format!("bind {addr} failed: {err}"))?;

    let bound = listener.local_addr().map_err(|err| err.to_string())?;
    tracing::info!("{} listening on {bound}", LAYER_DAEMON_NAME);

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
                .send(ToClient::Message(crate::protocol::DaemonMessage::Sources {
                    sources,
                }));
        }

        EngineEvent::Data(frame) => {
            if state.core.is_tapping() {
                state.registry.send(ToClient::Frame(frame));
            }
        }

        EngineEvent::Error(message) => {
            tracing::warn!("engine error: {message}");
            state.status.set(ServerState::Faulted {
                reason: message.clone(),
            });
            state
                .registry
                .send(ToClient::Message(crate::protocol::DaemonMessage::error(
                    message,
                )));
        }
    }
}

/* /health ------------------------------------------------------------- */

async fn health(State(state): State<AppState>, headers: HeaderMap) -> Response {
    // CORS is the gate, not the body: the body is tenant-proof
    // (name + versions only); allowlisted origins may read it from a
    // page, everyone else gets it opaque (plan §6.3).
    let mut response = Json(LayerHealth::body(&state.daemon_version)).into_response();

    let origin = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok());

    let is_allowed = match origin {
        Some(origin) => state.allowlist.is_allowed(origin).await,
        None => false,
    };

    if let Some(origin) = origin.filter(|_| is_allowed) {
        let headers = response.headers_mut();
        if let Ok(value) = origin.parse() {
            headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, value);
            headers.insert(header::VARY, header::ORIGIN.into());
        }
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
    // version the system has). Not ours at all → not our tenant. Ours
    // but a different number → complete the upgrade and say which
    // number we speak, so the client can tell which side is stale.
    let offered = headers
        .get(header::SEC_WEBSOCKET_PROTOCOL)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    let offered_version = parse_subprotocol(offered);
    let Some(client_version) = offered_version else {
        tracing::warn!("session: refused — wrong subprotocol ({offered:?})");
        return error_page(StatusCode::BAD_REQUEST, "wrong subprotocol");
    };
    if client_version != LAYER_PROTOCOL_VERSION {
        tracing::warn!(
            "session: protocol mismatch — client v{client_version}, daemon v{LAYER_PROTOCOL_VERSION}"
        );
        // Echo THEIR subprotocol so the browser opens the socket;
        // the first frame carries our number, then we close.
        let echo = offered.to_owned();
        return upgrade.protocols([echo]).on_upgrade(refuse_protocol);
    }

    // The origin gate: the browser always sends Origin on WS. The
    // allowlist answers; a miss goes to the pairing policy.
    let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_owned())
    else {
        tracing::warn!("session: refused — no Origin header");
        return error_page(StatusCode::FORBIDDEN, "missing origin");
    };

    let allowed =
        state.allowlist.is_allowed(&origin).await || decide_pairing(&state, &origin).await;

    if !allowed {
        tracing::warn!("session: refused — origin {origin} not allowed");
        state.status.set(ServerState::Idle);
        return error_page(StatusCode::FORBIDDEN, "origin not allowed");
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
            let (tx, rx) = unbounded_channel();
            if !state.registry.register(&origin, tx) {
                tracing::warn!("session: refusing second client ({origin})");
                refuse_busy(socket).await;
                return;
            }

            state.status.set(ServerState::Connected {
                origin: origin.clone(),
            });
            run_session(socket, ctx, rx).await;
        })
}

async fn decide_pairing(state: &AppState, origin: &str) -> bool {
    match state.pairing.decide(origin).await {
        crate::pairing::Decision::Allow => {
            let newly = state.allowlist.allow(origin).await;
            tracing::info!(
                "pairing: allowed {origin}{}",
                if newly {
                    " (persisted)"
                } else {
                    " (already listed)"
                }
            );
            true
        }
        crate::pairing::Decision::Deny => {
            tracing::warn!("pairing: denied {origin}");
            state.status.set(ServerState::Idle);
            false
        }
    }
}

fn error_page(status: StatusCode, reason: &str) -> Response {
    (status, reason.to_owned()).into_response()
}

// The version-mismatch client's answer: our protocol number, then
// close. No origin gate first — pairing a client we'll immediately
// drop would only confuse the user with a dialog.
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
            serde_json::to_string(&crate::protocol::DaemonMessage::error(
                "layer busy: another client is connected",
            ))
            .unwrap_or_default()
            .into(),
        ))
        .await;
    let _ = socket.send(Message::Close(None)).await;
}
