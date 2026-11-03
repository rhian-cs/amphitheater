//! One client session: the protocol loop after the WS upgrade and
//! the origin gate have both passed. Everything here assumes a
//! paying, allowlisted caller — the security decisions are the
//! server's, before this runs.

use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::extract::ws::{Message, WebSocket};
use tokio::sync::mpsc::{Receiver, Sender, error::TrySendError};

use crate::audio::AudioCore;
use crate::protocol::{AudioFrame, ClientMessage, DaemonMessage, encode_frame};
use crate::status::{ServerState, StatusSink};

/// Control traffic for the live session: rare, never dropped in
/// anger. A loop too wedged to drain even this lane is torn down by
/// SEND_TIMEOUT — which also un-parks the loop so it can see the
/// stop.
#[derive(Debug)]
pub enum Control {
    Message(DaemonMessage),
    /// Teardown: untap and close (revoke, shutdown, reap).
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
    control: Sender<Control>,
    frames: Sender<AudioFrame>,
    /// When the frame lane was first seen full (a slow reader);
    /// None while sends land. Sustained fullness reaps the session.
    full_since: std::sync::Mutex<Option<Instant>>,
}

impl Registry {
    pub fn new() -> Registry {
        Registry {
            active: std::sync::Mutex::new(None),
        }
    }

    /// True when the slot was free and is now ours (rule 10.6: one
    /// WS client at a time).
    pub fn register(
        &self,
        origin: &str,
        control: Sender<Control>,
        frames: Sender<AudioFrame>,
    ) -> bool {
        let mut active = self.lock();
        if active.is_some() {
            return false;
        }

        *active = Some(Active {
            origin: origin.to_owned(),
            control,
            frames,
            full_since: std::sync::Mutex::new(None),
        });
        true
    }

    pub fn release(&self) {
        *self.lock() = None;
    }

    /// Control traffic (sources pushes, errors): rare. try_send — a
    /// full control lane means the loop is wedged, and SEND_TIMEOUT
    /// owns that teardown.
    pub fn send(&self, message: DaemonMessage) {
        if let Some(active) = self.lock().as_ref() {
            let _ = active.control.try_send(Control::Message(message));
        }
    }

    /// One PCM frame: try_send, lossy by design — live audio
    /// tolerates drops, not queueing. A lane full for REAP_AFTER
    /// means the reader is gone (not slow): the session is reaped —
    /// told so, then stopped — bounding memory to the lane's
    /// capacity no matter how hostile or frozen the client is.
    pub fn send_frame(&self, frame: AudioFrame) {
        if let Some(active) = self.lock().as_ref() {
            match active.frames.try_send(frame) {
                Ok(()) => active.clear_stall(),
                Err(TrySendError::Closed(_)) => {}
                Err(TrySendError::Full(_)) => active.note_stall(),
            }
        }
    }

    /// Kill the live session if it belongs to `origin` (a revoke).
    /// Returns whether a session was hit.
    pub fn revoke(&self, origin: &str) -> bool {
        let active = self.lock();
        match active.as_ref() {
            Some(session) if session.origin == origin => {
                let _ = session.control.try_send(Control::StopAndClose);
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

impl Active {
    fn clear_stall(&self) {
        *lock_stall(&self.full_since) = None;
    }

    /// The lane is full. First sight starts the clock; sustained
    /// past REAP_AFTER reaps: one explanation to the client, then
    /// the stop. The clock resets so the reap fires once — the
    /// slot's actual release happens when the loop observes the
    /// stop and CaptureGuard drops.
    fn note_stall(&self) {
        let mut full_since = lock_stall(&self.full_since);

        let Some(since) = *full_since else {
            *full_since = Some(Instant::now());
            return;
        };

        if since.elapsed() < REAP_AFTER {
            return;
        }

        tracing::warn!(
            "session: frame lane full for {REAP_AFTER:?} — reaping {} (reader stalled)",
            self.origin
        );
        *full_since = None;
        let _ = self.control.try_send(Control::Message(DaemonMessage::error(
            CLIENT_STALLED_MESSAGE,
        )));
        let _ = self.control.try_send(Control::StopAndClose);
    }
}

fn lock_stall(
    mutex: &std::sync::Mutex<Option<Instant>>,
) -> std::sync::MutexGuard<'_, Option<Instant>> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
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

/// The frame lane's capacity, in frames — a time budget, not a byte
/// count: at the PipeWire quantum (~21ms per source) 256 frames is
/// roughly a second of headroom for a handful of sources. Live audio
/// further behind than this is worthless; the reader is gone.
pub(crate) const FRAME_CAPACITY: usize = 256;

/// The control lane: rare messages (sources pushes, errors, stops).
/// Overflowing this means the loop is wedged — SEND_TIMEOUT's
/// territory, not a reason to grow the lane.
pub(crate) const CONTROL_CAPACITY: usize = 16;

/// A frame lane full this long means the reader is gone, not slow:
/// untap and close — the privacy invariant's extension (no reader,
/// no taps).
const REAP_AFTER: Duration = Duration::from_secs(1);

/// What the reaped client is told (delivered only if its loop still
/// drains). Deliberately NOT one of the refusal literals the
/// webapp matches verbatim — a resumed tab reads "failed" with
/// retry, which is the truth.
const CLIENT_STALLED_MESSAGE: &str = "client stalled: reading too slowly, connection closed";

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
    control: Receiver<Control>,
    frames: Receiver<AudioFrame>,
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

    // The loop: engine frames and control flow out (separate lanes —
    // control first, so a stop is never stuck behind a frame flood),
    // client messages come in, control (revoke, reap) can stop
    // everything.
    let mut control = control;
    let mut frames = frames;
    loop {
        tokio::select! {
            biased;

            item = control.recv() => {
                match item {
                    Some(Control::Message(message)) => {
                        if !send_text(&mut socket, message).await {
                            tracing::warn!("session: message send failed");
                            break;
                        }
                    }
                    Some(Control::StopAndClose) | None => {
                        tracing::info!("session: stopped by control");
                        let _ = send_ws(&mut socket, Message::Close(None)).await;
                        break;
                    }
                }
            }

            frame = frames.recv() => {
                // None = the lane closed with the session itself
                // (release drops both senders); control owns teardown.
                if let Some(frame) = frame {
                    let bytes = encode_frame(&frame);
                    if !send_ws(&mut socket, Message::Binary(bytes.into())).await {
                        tracing::warn!("session: frame send failed");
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

#[cfg(test)]
mod tests {
    use super::*;

    /// A registry with a registered session and a tiny frame lane
    /// (capacity 2), so fullness is one send away.
    fn registry_with_session() -> (Registry, Receiver<Control>, Receiver<AudioFrame>) {
        let registry = Registry::new();
        let (control_tx, control_rx) = tokio::sync::mpsc::channel(CONTROL_CAPACITY);
        let (frame_tx, frame_rx) = tokio::sync::mpsc::channel(2);
        assert!(registry.register("https://a.example", control_tx, frame_tx));

        (registry, control_rx, frame_rx)
    }

    fn frame() -> AudioFrame {
        AudioFrame {
            source_id: "5".to_owned(),
            samples: vec![0.0; 8],
            channels: 2,
            sample_rate: 48_000,
        }
    }

    #[tokio::test]
    async fn frames_flow_while_the_lane_has_room() {
        let (registry, _control, mut frames) = registry_with_session();

        registry.send_frame(frame());
        assert_eq!(
            frames.recv().await.map(|f| f.source_id),
            Some("5".to_owned())
        );
    }

    #[tokio::test]
    async fn a_brief_fullness_drops_frames_without_reaping() {
        let (registry, mut control, mut frames) = registry_with_session();

        // Fill (2), overflow (3): the drops are silent, no stop.
        for _ in 0..3 {
            registry.send_frame(frame());
        }

        assert!(control.try_recv().is_err());
        assert!(matches!(frames.try_recv(), Ok(frame) if frame.source_id == "5"));
    }

    #[tokio::test]
    async fn a_sustained_stall_reaps_exactly_once() {
        let (registry, mut control, _frames) = registry_with_session();

        for _ in 0..3 {
            registry.send_frame(frame());
        }
        std::thread::sleep(REAP_AFTER + Duration::from_millis(50));

        // Still full, past REAP_AFTER: the explanation, then the stop.
        registry.send_frame(frame());

        assert!(matches!(
            control.try_recv(),
            Ok(Control::Message(DaemonMessage::Error { message }))
                if message == CLIENT_STALLED_MESSAGE
        ));
        assert!(matches!(control.try_recv(), Ok(Control::StopAndClose)));

        // The clock reset: a further stalled send starts a new window,
        // not a second reap.
        registry.send_frame(frame());
        assert!(control.try_recv().is_err());
    }

    #[tokio::test]
    async fn a_reader_that_recovers_resets_the_clock() {
        let (registry, mut control, mut frames) = registry_with_session();

        // Stamp a stall, then recover by draining the lane.
        for _ in 0..3 {
            registry.send_frame(frame());
        }
        while frames.try_recv().is_ok() {}

        // Past REAP_AFTER since the stamp: a NEW brief fullness must
        // reap nothing — the clock restarted on recovery.
        std::thread::sleep(REAP_AFTER + Duration::from_millis(50));
        for _ in 0..3 {
            registry.send_frame(frame());
        }
        assert!(
            control.try_recv().is_err(),
            "a recovered reader starts a fresh clock"
        );
    }
}
