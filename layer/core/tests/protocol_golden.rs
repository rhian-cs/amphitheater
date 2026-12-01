#![allow(clippy::expect_used, clippy::unwrap_used)]

//! Protocol parity goldens: every fixture here is lifted from the
//! shipped TS tests (`client/src/layer/layerProtocol.test.ts`) — the
//! Rust daemon must agree with the browser on every byte of protocol
//! v1, and this file is what keeps the two halves from drifting.

use amphitheater_layer_core::{
    ClientMessage, DaemonMessage, LAYER_BUSY_MESSAGE, LAYER_LAUNCH_URL, LAYER_NOT_ALLOWED_MESSAGE,
    LAYER_PROTOCOL_VERSION, LayerHealth,
};

#[derive(serde::Deserialize)]
struct Fixtures {
    client_accepts: Vec<Entry>,
    client_rejects: Vec<Entry>,
    daemon_accepts: Vec<Entry>,
    daemon_rejects: Vec<Entry>,
    health_body: serde_json::Value,
    busy_message: String,
    not_allowed_message: String,
    launch_url: String,
}

#[derive(serde::Deserialize)]
struct Entry {
    label: String,
    json: serde_json::Value,
}

fn fixtures() -> Fixtures {
    let raw = include_str!("fixtures/protocol-v1.json");
    serde_json::from_str(raw).expect("fixtures parse")
}

#[test]
fn accepts_exactly_what_the_ts_parser_accepts() {
    let all = fixtures();

    for entry in &all.client_accepts {
        let parsed: Result<ClientMessage, _> = serde_json::from_value(entry.json.clone());
        assert!(parsed.is_ok(), "clientAccepts {:?} rejected", entry.label);
    }

    for entry in &all.daemon_accepts {
        let parsed: Result<DaemonMessage, _> = serde_json::from_value(entry.json.clone());
        assert!(parsed.is_ok(), "daemonAccepts {:?} rejected", entry.label);
    }
}

#[test]
fn rejects_exactly_what_the_ts_parser_rejects() {
    let all = fixtures();

    for entry in &all.client_rejects {
        let parsed: Result<ClientMessage, _> = serde_json::from_value(entry.json.clone());
        assert!(parsed.is_err(), "clientRejects {:?} accepted", entry.label);
    }

    for entry in &all.daemon_rejects {
        let parsed: Result<DaemonMessage, _> = serde_json::from_value(entry.json.clone());
        assert!(parsed.is_err(), "daemonRejects {:?} accepted", entry.label);
    }
}

#[test]
fn serializes_into_the_ts_shape() {
    // What the daemon writes must parse as what the client reads:
    // round-trip the welcome and an error through the same JSON the
    // TS parser sees.
    let welcome = DaemonMessage::welcome("0.1.0");
    let json = serde_json::to_value(&welcome).expect("serialize welcome");

    assert_eq!(json["type"], "welcome");
    assert_eq!(json["daemon"], "0.1.0");
    assert_eq!(json["protocol"], LAYER_PROTOCOL_VERSION);

    // select carries ids only when non-empty — the TS client omits
    // the field for all/none and the daemon parses both forms.
    let with_ids: ClientMessage =
        serde_json::from_value(serde_json::json!({"type": "select", "mode": "ids", "ids": ["5"]}))
            .expect("ids form");
    let without_ids: ClientMessage =
        serde_json::from_value(serde_json::json!({"type": "select", "mode": "all"}))
            .expect("bare form");

    let with_ids_json = serde_json::to_value(&with_ids).expect("serialize");
    let without_ids_json = serde_json::to_value(&without_ids).expect("serialize");

    assert_eq!(with_ids_json["ids"], serde_json::json!(["5"]));
    assert!(without_ids_json.get("ids").is_none());
}

#[test]
fn health_body_is_the_tenanted_shape() {
    let all = fixtures();

    let body = LayerHealth::body("0.1.0");
    let json = serde_json::to_value(&body).expect("serialize health");

    assert_eq!(json, all.health_body, "health body must match the fixture");
    assert_eq!(
        serde_json::to_value(LayerHealth::body("9.9.9")).unwrap()["name"],
        "amphitheater-audio-layer",
        "the daemon never reports another tenant name"
    );
}

#[test]
fn the_busy_refusal_is_the_pinned_literal() {
    // The browser matches this string verbatim (shared/src/layer.ts
    // LAYER_BUSY_MESSAGE) — a drifted refusal would read as a generic
    // failure on every second tab. The fixture is the shared truth.
    assert_eq!(
        LAYER_BUSY_MESSAGE,
        fixtures().busy_message,
        "busy message must match the fixture"
    );
}

#[test]
fn the_not_allowed_refusal_is_the_pinned_literal() {
    // Same contract, second refusal (shared/src/layer.ts
    // LAYER_NOT_ALLOWED_MESSAGE): the page names "add this site in
    // the tray" only if the literal survives every edit.
    assert_eq!(
        LAYER_NOT_ALLOWED_MESSAGE,
        fixtures().not_allowed_message,
        "not-allowed message must match the fixture"
    );
}

#[test]
fn the_launch_url_is_the_pinned_literal() {
    // The page navigates to this exact URL (shared/src/layer.ts
    // LAYER_LAUNCH_URL) and the daemon recognizes exactly this URL
    // (protocol.rs `is_launch_url`) — a drifted literal would be a
    // launch the daemon ignores. The fixture is the shared truth.
    assert_eq!(
        LAYER_LAUNCH_URL,
        fixtures().launch_url,
        "launch URL must match the fixture"
    );
}
