//! One client session: the protocol loop after the WS upgrade and
//! the origin gate have both passed. Everything here assumes a
//! paying, allowlisted caller — the security decisions are the
//! server's, before this runs.

use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender};

use crate::audio::AudioCore;
use crate::protocol::{AudioFrame, ClientMessage, DaemonMessage, encode_frame};
use crate::status::{ServerState, StatusSink};

/// What the dispatcher (engine events) and the server (control) push
/// at the session; the loop turns these into WS frames.
#[derive(Debug)]
pub enum ToClient {
    Message(DaemonMessage),
    Frame(AudioFrame),
    /// Control teardown: untap and close (revoke, shutdown).
    StopAndClose,
}

/// The registry's slot for the one live session. Register/occupy
/// happens in the server before `run_session`; release happens on
/// its way out, always.
#[derive(Default)]
pub struct Registry {
    active: std::sync::Mutex<Option<Active>>,
}

struct Active {
    origin: String,
    tx: UnboundedSender<ToClient>,
}

impl Registry {
    pub fn new() -> Registry {
        Registry {
            active: std::sync::Mutex::new(None),
        }
    }

    /// True when the slot was free and is now ours (rule 10.6: one
    /// WS client at a time).
    pub fn register(&self, origin: &str, tx: UnboundedSender<ToClient>) -> bool {
        let mut active = self.lock();
        if active.is_some() {
            return false;
        }

        *active = Some(Active {
            origin: origin.to_owned(),
            tx,
        });
        true
    }

    pub fn release(&self) {
        *self.lock() = None;
    }

    /// Push to the live session, if any. Send failures are fine —
    /// the session is on its way out.
    pub fn send(&self, item: ToClient) {
        if let Some(active) = self.lock().as_ref() {
            let _ = active.tx.send(item);
        }
    }

    /// Kill the live session if it belongs to `origin` (a revoke).
    /// Returns whether a session was hit.
    pub fn revoke(&self, origin: &str) -> bool {
        let active = self.lock();
        match active.as_ref() {
            Some(session) if session.origin == origin => {
                let _ = session.tx.send(ToClient::StopAndClose);
                true
            }
            _ => false,
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Active>> {
        self.active
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// The daemon-side counterpart of the client's connect timeout: a
/// socket that upgrades but never says hello is debris, not a
/// client. After the handshake the session may idle forever.
const HELLO_TIMEOUT: Duration = Duration::from_secs(4);

/// A daemon→client WS send parked this long means the peer stopped
/// reading (frozen tab, wedged TCP) — and while parked, the loop can
/// neither drain frames nor observe control. The timeout converts
/// the park into a failure the loop already knows how to treat:
/// teardown, untap, slot freed.
const SEND_TIMEOUT: Duration = Duration::from_secs(5);

pub struct SessionCtx {
    /// The origin that passed the gate (from the WS Origin header).
    pub origin: String,
    pub daemon_version: String,
    pub core: Arc<AudioCore>,
    pub registry: Arc<Registry>,
    /// Tray/tests observe Idle/Connected/Capturing transitions.
    pub status: StatusSink,
}

/// Runs one session to completion. Guarantees on the way out: the
/// capture is stopped and the registry slot released — a session that
/// dies must not leave taps up (privacy invariant, plan §6.5).
pub async fn run_session(
    mut socket: WebSocket,
    ctx: SessionCtx,
    to_client: UnboundedReceiver<ToClient>,
) {
    let _capture_on_exit = CaptureGuard {
        core: Arc::clone(&ctx.core),
        registry: Arc::clone(&ctx.registry),
        status: ctx.status.clone(),
    };

    tracing::info!("session: hello expected from {}", ctx.origin);

    // The handshake: hello (cross-checked against the gated origin),
    // then welcome + the current source snapshot.
    let hello = tokio::select! {
        message = socket.recv() => message,
        _ = tokio::time::sleep(HELLO_TIMEOUT) => {
            tracing::warn!("session: hello timeout, closing");
            return;
        }
    };

    let Some(ClientMessage::Hello { origin, client }) = match_hello(hello) else {
        tracing::warn!("session: first message was not a hello, closing");
        return;
    };

    if origin != ctx.origin {
        tracing::warn!(
            "session: hello origin {origin:?} != gated origin {:?}, closing",
            ctx.origin
        );
        let _ = send_text(&mut socket, DaemonMessage::error("origin mismatch")).await;
        return;
    }

    let client_version = client;
    tracing::info!("session: connected origin={origin:?} client={client_version:?}");

    if !send_text(&mut socket, DaemonMessage::welcome(&ctx.daemon_version)).await {
        tracing::warn!("session: welcome send failed");
        return;
    }
    let snapshot = ctx.core.list_sources();
    if !send_text(&mut socket, DaemonMessage::Sources { sources: snapshot }).await {
        tracing::warn!("session: snapshot send failed");
        return;
    }

    // The loop: dispatcher/engine items flow out, client messages
    // come in, control (revoke) can stop everything.
    let mut to_client = to_client;
    loop {
        tokio::select! {
            item = to_client.recv() => {
                match item {
                    Some(ToClient::Message(message)) => {
                        if !send_text(&mut socket, message).await {
                            tracing::warn!("session: message send failed");
                            break;
                        }
                    }
                    Some(ToClient::Frame(frame)) => {
                        let bytes = encode_frame(&frame);
                        if !send_ws(&mut socket, Message::Binary(bytes.into())).await {
                            tracing::warn!("session: frame send failed");
                            break;
                        }
                    }
                    Some(ToClient::StopAndClose) | None => {
                        tracing::info!("session: stopped by control");
                        let _ = send_ws(&mut socket, Message::Close(None)).await;
                        break;
                    }
                }
            }

            message = socket.recv() => {
                match message {
                    Some(Ok(Message::Text(text))) => {
                        handle_client_text(&mut socket, &ctx, &text).await;
                    }
                    Some(Ok(Message::Binary(bytes))) => {
                        // The protocol has no client→daemon binary.
                        tracing::warn!(
                            "session: ignoring unexpected binary frame ({} bytes)",
                            bytes.len()
                        );
                    }
                    Some(Ok(_)) => {} // ping/pong handled by the WS layer
                    Some(Err(err)) => {
                        tracing::warn!("session: socket error: {err}");
                        break;
                    }
                    None => {
                        tracing::info!("session: client closed");
                        break;
                    }
                }
            }
        }
    }
}

async fn handle_client_text(socket: &mut WebSocket, ctx: &SessionCtx, text: &str) {
    let message = match serde_json::from_str::<ClientMessage>(text) {
        Ok(message) => message,
        Err(err) => {
            // Mirror of the client's strictness: unknown/malformed
            // frames are dropped with a log, never fatal.
            tracing::warn!("session: dropping malformed message ({err})");
            return;
        }
    };

    match message {
        ClientMessage::Hello { origin, client } => {
            tracing::warn!("session: repeat hello ignored (origin={origin:?} client={client:?})");
        }

        ClientMessage::Select { mode, ids } => {
            match ctx.core.select(mode, &ids) {
                Ok(()) => {
                    // The tray's capturing affordance rides the
                    // selection: taps up → Capturing, cleared →
                    // still connected.
                    let state = if ctx.core.is_tapping() {
                        ServerState::Capturing {
                            origin: ctx.origin.clone(),
                            apps: ctx.core.selection_names(mode, &ids),
                        }
                    } else {
                        ServerState::Connected {
                            origin: ctx.origin.clone(),
                        }
                    };
                    ctx.status.set(state);
                }
                Err(reason) => {
                    tracing::warn!("session: select failed: {reason}");
                    let _ = send_text(socket, DaemonMessage::error(reason)).await;
                }
            }
        }

        ClientMessage::Refresh => {
            let sources = ctx.core.list_sources();
            let _ = send_text(socket, DaemonMessage::Sources { sources }).await;
        }
    }
}

fn match_hello(message: Option<Result<Message, axum::Error>>) -> Option<ClientMessage> {
    let text = message?.ok()?.into_text().ok()?;
    let hello @ ClientMessage::Hello { .. } = serde_json::from_str(&text).ok()? else {
        return None;
    };

    Some(hello)
}

/// One WS message, delivered — or false on error OR timeout. The
/// timeout is the point: axum's send parks silently on a peer that
/// stopped reading, and nothing else was watching.
async fn send_ws(socket: &mut WebSocket, message: Message) -> bool {
    let sent = tokio::time::timeout(SEND_TIMEOUT, socket.send(message)).await;

    match sent {
        Ok(Ok(())) => true,
        Ok(Err(_)) => false,
        Err(_) => {
            tracing::warn!("session: send parked for {SEND_TIMEOUT:?} — client wedged");
            false
        }
    }
}

async fn send_text(socket: &mut WebSocket, message: DaemonMessage) -> bool {
    let text = serde_json::to_string(&message).unwrap_or_default();
    send_ws(socket, Message::Text(text.into())).await
}

/// Drop = untap + free the registry slot, whichever way the session
/// ends (panic, error, clean close). The safety net under the
/// guarantee above.
struct CaptureGuard {
    core: Arc<AudioCore>,
    registry: Arc<Registry>,
    status: StatusSink,
}

impl Drop for CaptureGuard {
    fn drop(&mut self) {
        self.core.stop_capture();
        self.registry.release();
        self.status.set(ServerState::Idle);
    }
}
