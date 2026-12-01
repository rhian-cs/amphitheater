//! The Amphitheater Audio Layer daemon core (Task 12 AL series).
//!
//! Everything testable lives here: the wire protocol (mirroring
//! `shared/src/layer.ts` — pinned by golden fixtures), the engine
//! boundary (with a mock engine), the origin allowlist, the audio
//! core that owns the capture engine, the session loop, and the
//! loopback server that ties it together.
//!
//! Security model (plan §6, revised 2026-11-02): bind 127.0.0.1
//! only; the WS origin must be allowlisted — origins are added BY
//! HAND from the tray (never from the network), and an unknown
//! origin is told so on the wire (`LAYER_NOT_ALLOWED_MESSAGE`);
//! `/health` is CORS-readable by any origin (the body is
//! tenant-proof: name + versions); a session that dies untaps
//! immediately. The daemon exposes playback taps only — no
//! microphone path exists (repo rule 9).

// Tests may use expect/unwrap; production code may not.
#![cfg_attr(test, allow(clippy::expect_used, clippy::unwrap_used))]

pub mod allowlist;
pub mod audio;
pub mod engine;
pub mod protocol;
pub mod server;
pub mod session;
pub mod status;

pub use allowlist::{Allowlist, normalize_origin, origin_from_url};
pub use audio::AudioCore;
pub use engine::{AudioSource, Engine, EngineEvent, EngineSink, MockHandle, mock_engine};
pub use protocol::{
    AudioFrame, ClientMessage, DaemonMessage, LAYER_BUSY_MESSAGE, LAYER_DAEMON_NAME,
    LAYER_DEFAULT_PORT, LAYER_LAUNCH_URL, LAYER_NOT_ALLOWED_MESSAGE, LAYER_PROTOCOL_VERSION,
    LayerHealth, LayerSource, MAX_CHANNELS, SelectionMode, is_launch_url, layer_subprotocol,
};
pub use server::{ServeError, ServerConfig, ServerHandle, serve};
pub use session::{Control, Registry, SessionCtx, run_session};
pub use status::{ServerState, StatusSink};
