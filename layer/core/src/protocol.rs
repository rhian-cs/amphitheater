//! The Amphitheater Audio Layer protocol (Task 12, AL series) — the
//! Rust half of the wire contract. `shared/src/layer.ts` is the other
//! half and the source of truth: the constants here must match it
//! byte for byte, and `tests/protocol_golden.rs` pins that with
//! fixtures lifted from the client's protocol tests.
//!
//! Text frames are JSON control messages (unknown extra fields are
//! ignored, wrong shapes are rejected — exactly like the TS parsers);
//! binary frames are PCM in the little-endian shape documented on
//! [`encode_frame`].

use serde::{Deserialize, Serialize};

/// The daemon's fixed loopback port (AL0 ruling: drawn from
/// `/dev/urandom`, deliberately not a human-picked number).
pub const LAYER_DEFAULT_PORT: u16 = 58823;

/// Bumped on any breaking wire change; the welcome carries it. This
/// is the ONE version the system has (maintainer ruling, AL5): the
/// subprotocol is derived from it, and a disagreement is reported,
/// not just refused — see [`layer_subprotocol`] and
/// [`parse_subprotocol`].
pub const LAYER_PROTOCOL_VERSION: u32 = 1;

/// The subprotocol string for this daemon's protocol number.
pub fn layer_subprotocol() -> String {
    format!("amphitheater-audio-v{LAYER_PROTOCOL_VERSION}")
}

/// The version inside an `amphitheater-audio-v<N>` offer, or None
/// when the offer isn't ours at all (wrong tenant on the port).
pub fn parse_subprotocol(offered: &str) -> Option<u32> {
    offered.strip_prefix("amphitheater-audio-v")?.parse().ok()
}

/// What `/health` must report as `name` — the port's proof of tenant.
pub const LAYER_DAEMON_NAME: &str = "amphitheater-audio-layer";

/// The single-client refusal (`refuse_busy`) — the browser matches
/// it verbatim to say "another tab" instead of a generic failure.
/// Mirror of `LAYER_BUSY_MESSAGE` in `shared/src/layer.ts` and the
/// protocol golden fixture; changing it is a wire change: bump the
/// protocol number on both sides.
pub const LAYER_BUSY_MESSAGE: &str = "layer busy: another client is connected";

/// The not-allowlisted refusal (`refuse_not_allowed`) — the browser
/// matches it verbatim to say "add this site in the tray" instead
/// of a generic failure. Mirror of `LAYER_NOT_ALLOWED_MESSAGE` in
/// `shared/src/layer.ts` and the protocol golden fixture; changing
/// it is a wire change: bump the protocol number on both sides.
pub const LAYER_NOT_ALLOWED_MESSAGE: &str = "origin not allowed";

/// The URL the web app navigates to when no Audio Layer answers the
/// probe.
///
/// The OS runs whichever daemon registered the `amphitheater://`
/// scheme and hands it this string as its only argument. Inert by
/// ruling (2026-12-01): it names no origin and asks for nothing —
/// the 2026-11-02 pairing ruling stands (sites are added by hand,
/// from the tray) — so the daemon only recognizes it, to log why it
/// started (see [`is_launch_url`]). Mirror of `LAYER_LAUNCH_URL` in
/// `shared/src/layer.ts` and the protocol golden fixture.
pub const LAYER_LAUNCH_URL: &str = "amphitheater://audio-layer";

/// Whether a daemon argument is the launch URL.
///
/// An ASCII case-insensitive equality test and nothing else: the
/// argument is web-page-controlled input, so it is never parsed and
/// nothing is ever extracted from it — a path, a query, the bare
/// scheme are all strangers.
///
/// One spelling is accepted besides the constant itself: with a
/// single trailing slash. That is what Windows hands a handler it
/// launches — browsers, the Run dialog and MSIX activation alike —
/// in the URI's canonical form, where an empty path is written `/`
/// (`amphitheater://audio-layer/`; the VM's log has shown 27-byte
/// launch arguments since 2026-12-01). Linux passes the browser's
/// string verbatim. Still equality — one character is dropped,
/// nothing is read into.
pub fn is_launch_url(arg: &str) -> bool {
    arg.strip_suffix('/')
        .unwrap_or(arg)
        .eq_ignore_ascii_case(LAYER_LAUNCH_URL)
}

/// The frame codec's sanity ceiling for channels; anything above is
/// junk and gets dropped.
pub const MAX_CHANNELS: u32 = 16;

/// One capturable audio source. `id` is a PID on Windows, a PipeWire
/// node id on Linux — always stringified on the wire.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LayerSource {
    pub id: String,
    pub name: String,
    /// Owning process id, 0 when the daemon could not tell.
    pub pid: u32,
}

/// The selection modes, mirroring DesktopAudioSelection.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SelectionMode {
    None,
    All,
    Ids,
}

/* Client → daemon (text frames) ----------------------------------- */

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ClientMessage {
    Hello {
        origin: String,
        client: String,
    },
    Select {
        mode: SelectionMode,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        ids: Vec<String>,
    },
    Refresh,
}

/* Daemon → client (text frames) ----------------------------------- */

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum DaemonMessage {
    Welcome {
        daemon: String,
        protocol: u32,
    },
    /// Sent instead of a welcome when the client speaks another
    /// protocol number: this names OURS so the client can tell
    /// which side is stale, then we close.
    #[serde(rename = "unsupported-protocol")]
    UnsupportedProtocol {
        protocol: u32,
    },
    Sources {
        sources: Vec<LayerSource>,
    },
    Error {
        message: String,
    },
}

impl DaemonMessage {
    pub fn welcome(daemon: &str) -> Self {
        DaemonMessage::Welcome {
            daemon: daemon.to_owned(),
            protocol: LAYER_PROTOCOL_VERSION,
        }
    }

    pub fn unsupported_protocol() -> Self {
        DaemonMessage::UnsupportedProtocol {
            protocol: LAYER_PROTOCOL_VERSION,
        }
    }

    pub fn error(message: impl Into<String>) -> Self {
        DaemonMessage::Error {
            message: message.into(),
        }
    }
}

/// The `/health` response body (JSON, CORS-readable only for
/// allowlisted origins).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LayerHealth {
    pub name: String,
    pub version: String,
    pub protocol: u32,
}

impl LayerHealth {
    /// The health body for this daemon; None-shaped (never built with
    /// another name) — the client rejects other tenants by name.
    pub fn body(version: &str) -> Self {
        LayerHealth {
            name: LAYER_DAEMON_NAME.to_owned(),
            version: version.to_owned(),
            protocol: LAYER_PROTOCOL_VERSION,
        }
    }
}

/* Binary PCM frames ------------------------------------------------ */
/*
 * [u32 channels][u32 sampleRate][u16 idLen][idLen bytes UTF-8 sourceId,
 * NUL-padded so the payload starts 4-ALIGNED in the absolute buffer]
 * [f32 LE interleaved samples…]. Little-endian throughout. The daemon
 * allocates, the client decodes (`decodeLayerFrame` in shared).
 */

/// One chunk of PCM the daemon ships to the page.
#[derive(Clone, Debug, PartialEq)]
pub struct AudioFrame {
    pub source_id: String,
    pub samples: Vec<f32>,
    pub channels: u32,
    pub sample_rate: u32,
}

/// Absolute byte offset of the PCM payload for an id of `id_len`
/// bytes — identical arithmetic to the TS `headerBytesFor`.
const fn header_bytes_for(id_len: usize) -> usize {
    let id_end = 10 + id_len;
    id_end + ((4 - (id_end % 4)) % 4)
}

pub fn encode_frame(frame: &AudioFrame) -> Vec<u8> {
    let id_bytes = frame.source_id.as_bytes();
    let header = header_bytes_for(id_bytes.len());

    let mut buffer = vec![0u8; header + frame.samples.len() * 4];
    buffer[0..4].copy_from_slice(&frame.channels.to_le_bytes());
    buffer[4..8].copy_from_slice(&frame.sample_rate.to_le_bytes());
    buffer[8..10].copy_from_slice(&(id_bytes.len() as u16).to_le_bytes());
    buffer[10..10 + id_bytes.len()].copy_from_slice(id_bytes);
    // bytes 10+len..header stay NUL — the padding.

    for (i, sample) in frame.samples.iter().enumerate() {
        let at = header + i * 4;
        buffer[at..at + 4].copy_from_slice(&sample.to_le_bytes());
    }

    buffer
}

/// Decodes a binary frame; `None` when the buffer is malformed.
/// The daemon is the encoder and never decodes in anger, but the
/// decoder ships next to the encoder (in production builds too) so
/// the pair — and the tests — cannot drift from the TS codec.
pub fn decode_frame(buffer: &[u8]) -> Option<AudioFrame> {
    if buffer.len() < 12 {
        return None;
    }

    let channels = u32::from_le_bytes(buffer[0..4].try_into().ok()?);
    let sample_rate = u32::from_le_bytes(buffer[4..8].try_into().ok()?);
    let id_len = u16::from_le_bytes(buffer[8..10].try_into().ok()?) as usize;

    if !(1..=MAX_CHANNELS).contains(&channels) {
        return None;
    }
    if sample_rate < 1 {
        return None;
    }
    if id_len == 0 || id_len > 256 {
        return None;
    }

    let header = header_bytes_for(id_len);
    if buffer.len() < header {
        return None;
    }
    let payload = &buffer[header..];
    if payload.len() < 4 || !payload.len().is_multiple_of(4 * channels as usize) {
        return None;
    }

    let source_id = std::str::from_utf8(&buffer[10..10 + id_len]).ok()?;
    if source_id.is_empty() {
        return None;
    }

    let mut samples = Vec::with_capacity(payload.len() / 4);
    for chunk in payload.as_chunks::<4>().0 {
        samples.push(f32::from_le_bytes(*chunk));
    }

    Some(AudioFrame {
        source_id: source_id.to_owned(),
        samples,
        channels,
        sample_rate,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_round_trip_through_the_wire_shape() {
        let frame = AudioFrame {
            source_id: "42".to_owned(),
            samples: vec![0.0, 1.0, -1.0, 0.5],
            channels: 2,
            sample_rate: 48_000,
        };

        let encoded = encode_frame(&frame);
        let decoded = decode_frame(&encoded)
            .unwrap_or_else(|| panic!("valid frame failed to decode: {encoded:02x?}"));

        assert_eq!(decoded, frame);
    }

    #[test]
    fn pads_ids_so_the_payload_starts_4_aligned() {
        for id_len in 1..=8 {
            let frame = AudioFrame {
                source_id: "x".repeat(id_len),
                samples: vec![0.25; 2],
                channels: 2,
                sample_rate: 48_000,
            };

            let encoded = encode_frame(&frame);
            let header = header_bytes_for(id_len);

            assert_eq!(header % 4, 0, "payload must be 4-aligned (id {id_len})");
            assert_eq!(encoded.len(), header + 8);

            // The padding bytes are NUL, inside the header.
            assert!(encoded[10 + id_len..header].iter().all(|b| *b == 0));
        }
    }

    #[test]
    fn the_launch_url_is_recognized_by_equality_only() {
        // The page sends exactly the constant; scheme and host are
        // case-insensitive by definition (RFC 3986 §3.1), so the
        // comparison ignores ASCII case.
        assert!(is_launch_url(LAYER_LAUNCH_URL));
        assert!(is_launch_url("AMPHITHEATER://Audio-Layer"));

        // What Windows hands any handler it launches: the URI's
        // canonical form, an empty path written as a single slash.
        assert!(is_launch_url("amphitheater://audio-layer/"));
        assert!(is_launch_url("AMPHITHEATER://Audio-Layer/"));

        // Everything else is a stranger's argument — matched by
        // equality, never parsed, so none of these can carry
        // anything in.
        for stranger in [
            "amphitheater://audio-layer//",
            "amphitheater://audio-layer/x",
            "amphitheater://audio-layer/x/",
            "amphitheater://audio-layer?origin=https://amphi.example",
            "amphitheater://",
            "https://amphi.example/",
            "",
        ] {
            assert!(
                !is_launch_url(stranger),
                "{stranger:?} must not count as a launch"
            );
        }
    }
}
