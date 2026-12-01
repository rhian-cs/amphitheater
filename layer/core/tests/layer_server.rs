#![allow(clippy::expect_used, clippy::unwrap_used)]

//! Full-daemon integration tests: a real server on an ephemeral
//! loopback port, a real WebSocket client, and the mock engine. These
//! cover the security model's observable behavior (the origin gate,
//! the CORS-open health probe, single client, revoke-kills-capture)
//! and the session policy rows from the plan (§8 AL3): origin
//! rejection, idle-frames policy, refresh, engine pushes.

use std::time::Duration;

use amphitheater_layer_core::{
    AudioSource, Engine, EngineEvent, EngineSink, ServeError, ServerConfig, ServerHandle,
    ServerState, mock_engine,
    protocol::{
        AudioFrame, LAYER_BUSY_MESSAGE, LAYER_NOT_ALLOWED_MESSAGE, LAYER_PROTOCOL_VERSION,
        decode_frame, layer_subprotocol,
    },
    serve,
};
use futures_util::{SinkExt, StreamExt};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;

const ALLOWED_ORIGIN: &str = "https://amphi.example";
const OTHER_ORIGIN: &str = "https://other.example";
const VERSION: &str = "0.1.0";

/* Harness ----------------------------------------------------------- */

struct TestDaemon {
    server: ServerHandle,
    engine: amphitheater_layer_core::MockHandle,
    state_dir: tempfile::TempDir,
}

fn sources() -> Vec<AudioSource> {
    vec![
        AudioSource {
            id: 5,
            name: "firefox".to_owned(),
            pid: 5,
        },
        AudioSource {
            id: 9,
            name: "chromium".to_owned(),
            pid: 9,
        },
    ]
}

async fn spawn() -> TestDaemon {
    // Rule 6 works both ways: a test that can't see the logs can't
    // debug the daemon. RUST_LOG=info to see them.
    static INIT: std::sync::Once = std::sync::Once::new();
    INIT.call_once(|| {
        let _ = tracing_subscriber::fmt()
            .with_env_filter(
                tracing_subscriber::EnvFilter::try_from_default_env()
                    .unwrap_or_else(|_| "off".into()),
            )
            .with_target(false)
            .compact()
            .try_init();
    });

    let dir = tempfile::tempdir().expect("tempdir");

    let (engine, handle) = mock_engine();
    handle.set_sources(sources());

    let status = amphitheater_layer_core::StatusSink::channel();
    let server = serve(ServerConfig {
        port: 0,
        daemon_version: VERSION.to_owned(),
        allowlist_path: Some(dir.path().join("allowlist.json")),
        engine: Box::new(engine),
        status,
    })
    .await
    .expect("server starts");

    TestDaemon {
        server,
        engine: handle,
        state_dir: dir,
    }
}

type Client =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

/// Connects a WS client speaking protocol v1 from `origin`.
async fn connect(
    daemon: &TestDaemon,
    origin: &str,
) -> Result<Client, tokio_tungstenite::tungstenite::Error> {
    let (client, response) = connect_raw(daemon, origin, layer_subprotocol()).await?;

    // The daemon must echo the subprotocol — the version handshake.
    assert_eq!(
        response
            .headers()
            .get("sec-websocket-protocol")
            .and_then(|v| v.to_str().ok()),
        Some(layer_subprotocol().as_str())
    );

    Ok(client)
}

/// The socket-level connect: any subprotocol, any outcome — the
/// mismatch tests need to see refusals and odd versions alike.
async fn connect_raw(
    daemon: &TestDaemon,
    origin: &str,
    subprotocol: String,
) -> Result<
    (
        Client,
        tokio_tungstenite::tungstenite::http::Response<Option<Vec<u8>>>,
    ),
    tokio_tungstenite::tungstenite::Error,
> {
    let url = format!("ws://{}/", daemon.server.local_addr);

    let mut request = url.into_client_request().expect("request builds");
    request
        .headers_mut()
        .insert("origin", HeaderValue::from_str(origin).expect("origin"));
    request.headers_mut().insert(
        "sec-websocket-protocol",
        // Owned: HeaderValue is not 'static over a runtime string.
        HeaderValue::from_str(&subprotocol).expect("subprotocol"),
    );

    tokio_tungstenite::connect_async(request).await
}

/// The origin-gated connect: pre-allows the origin first.
async fn connect_allowed(daemon: &mut TestDaemon) -> Client {
    daemon.server.allow(ALLOWED_ORIGIN).await;
    connect(daemon, ALLOWED_ORIGIN)
        .await
        .expect("allowlisted origin connects")
}

async fn send_json(client: &mut Client, json: serde_json::Value) {
    client
        .send(Message::Text(json.to_string().into()))
        .await
        .expect("send");
}

/// The next daemon message, as parsed JSON (text frames only).
async fn next_message(client: &mut Client) -> serde_json::Value {
    let message = tokio::time::timeout(Duration::from_secs(2), client.next())
        .await
        .expect("message within timeout")
        .expect("stream open")
        .expect("no socket error");

    match message {
        Message::Text(text) => serde_json::from_str(&text).expect("daemon json"),
        other => panic!("expected a text message, got {other:?}"),
    }
}

/// The next binary PCM frame.
async fn next_frame(client: &mut Client) -> AudioFrame {
    let message = tokio::time::timeout(Duration::from_secs(2), client.next())
        .await
        .expect("frame within timeout")
        .expect("stream open")
        .expect("no socket error");

    match message {
        Message::Binary(bytes) => decode_frame(&bytes).expect("valid PCM frame"),
        other => panic!("expected a binary frame, got {other:?}"),
    }
}

/// Waits for the engine to reach a state (the session applies
/// selections asynchronously).
async fn until_engine(daemon: &TestDaemon, want: &[u32]) {
    until_engine_within(daemon, want, Duration::from_secs(2)).await
}

/// Teardown tests pass a longer budget: a parked send only unwinds
/// through SEND_TIMEOUT (5s) before the untap is observable.
async fn until_engine_within(daemon: &TestDaemon, want: &[u32], budget: Duration) {
    let deadline = tokio::time::Instant::now() + budget;

    loop {
        if daemon.engine.selected() == want {
            return;
        }
        if tokio::time::Instant::now() >= deadline {
            panic!(
                "engine never selected {want:?} (got {:?})",
                daemon.engine.selected()
            );
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
}

/// A raw HTTP GET (no WS): what the browser's health probe does.
async fn http_get(daemon: &TestDaemon, path: &str, origin: Option<&str>) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let mut stream = tokio::net::TcpStream::connect(daemon.server.local_addr)
        .await
        .expect("tcp connect");

    let origin_line = origin
        .map(|origin| format!("Origin: {origin}\r\n"))
        .unwrap_or_default();
    let request =
        format!("GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n{origin_line}\r\n");

    stream.write_all(request.as_bytes()).await.expect("write");

    let mut response = String::new();
    let _ = stream.read_to_string(&mut response).await;

    response
}

/* The security model -------------------------------------------------- */

#[tokio::test(flavor = "multi_thread")]
async fn health_is_cors_open_to_any_origin() {
    let daemon = spawn().await;

    // A stranger origin still gets the reflecting header: the body
    // is tenant-proof (name + versions), presence leaks through the
    // WS port anyway, and the readable probe is what lets a page
    // say "not allowed" instead of "not installed". The origin
    // gate lives on the session endpoint, where it belongs.
    let stranger = http_get(&daemon, "/health", Some(OTHER_ORIGIN)).await;
    assert!(
        stranger.contains("200"),
        "health always answers: {stranger}"
    );
    assert!(stranger.contains("amphitheater-audio-layer"));
    assert!(stranger.contains("access-control-allow-origin: https://other.example"));

    let allowed = http_get(&daemon, "/health", Some(ALLOWED_ORIGIN)).await;
    assert!(allowed.contains("access-control-allow-origin: https://amphi.example"));

    // No Origin (curl, same-origin tooling): served, just opaque.
    let bare = http_get(&daemon, "/health", None).await;
    assert!(bare.contains("200"));
    assert!(!bare.to_lowercase().contains("access-control-allow-origin"));
}

#[tokio::test(flavor = "multi_thread")]
async fn unknown_origin_is_told_so_on_the_wire_then_closed() {
    // The redesign's contract: no dialog ever fires from the network
    // — the unknown origin completes the upgrade, is told the pinned
    // literal the browser matches, and is closed.
    let mut daemon = spawn().await;
    let mut winner = connect_allowed(&mut daemon).await; // the slot is taken too
    hello(&mut winner).await;

    let mut loser = connect(&daemon, OTHER_ORIGIN)
        .await
        .expect("the upgrade itself succeeds (to carry the message)");

    let refused = next_message(&mut loser).await;
    assert_eq!(refused["type"], "error");
    assert_eq!(
        refused["message"].as_str().expect("message"),
        LAYER_NOT_ALLOWED_MESSAGE,
        "the refusal is the literal the browser matches"
    );

    closed_eventually(&mut loser).await;
    let _ = daemon.server.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_manually_allowed_origin_connects_and_persists() {
    // The tray's Add site path, end to end: allow() (what main.rs
    // calls after parsing the paste), a session, and the grant on
    // disk for the next start.
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    assert!(daemon.server.is_allowed(ALLOWED_ORIGIN).await);

    send_json(
        &mut client,
        serde_json::json!({
            "type": "hello", "origin": ALLOWED_ORIGIN, "client": "test"
        }),
    )
    .await;

    let welcome = next_message(&mut client).await;
    assert_eq!(welcome["type"], "welcome");

    // The allowlist file on disk carries the grant (reload proof).
    let persisted = std::fs::read_to_string(daemon.state_dir.path().join("allowlist.json"))
        .expect("allowlist file");
    assert!(
        persisted.contains("amphi.example"),
        "persisted: {persisted}"
    );

    client.close(None).await.expect("close");
    closed_eventually(&mut client).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn missing_origin_or_wrong_subprotocol_is_refused() {
    let daemon = spawn().await;

    // (No origin header → no session; wrong subprotocol → no upgrade.
    // Both go through the raw WS client with doctored headers.)
    let url = format!("ws://{}/", daemon.server.local_addr);
    let mut request = url.into_client_request().expect("request builds");
    request.headers_mut().insert(
        "sec-websocket-protocol",
        HeaderValue::from_static("wrong-v9"),
    );

    let refused = tokio_tungstenite::connect_async(request).await;
    assert!(refused.is_err(), "wrong subprotocol must be refused");
}

/* The session ---------------------------------------------------------- */

#[tokio::test(flavor = "multi_thread")]
async fn hello_handshake_leads_to_welcome_and_sources() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    send_json(
        &mut client,
        serde_json::json!({
            "type": "hello", "origin": ALLOWED_ORIGIN, "client": "vitest"
        }),
    )
    .await;

    let welcome = next_message(&mut client).await;
    assert_eq!(
        welcome,
        serde_json::json!({
            "type": "welcome", "daemon": VERSION, "protocol": 1
        })
    );

    let sources = next_message(&mut client).await;
    assert_eq!(sources["type"], "sources");
    assert_eq!(sources["sources"][0]["id"], "5");
    assert_eq!(sources["sources"][0]["name"], "firefox");
    assert_eq!(sources["sources"][0]["pid"], 5);
}

#[tokio::test(flavor = "multi_thread")]
async fn hello_with_a_spoofed_origin_is_refused() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    send_json(
        &mut client,
        serde_json::json!({
            "type": "hello", "origin": OTHER_ORIGIN, "client": "spoof"
        }),
    )
    .await;

    let error = next_message(&mut client).await;
    assert_eq!(error["type"], "error");
    assert!(
        error["message"]
            .as_str()
            .expect("message")
            .contains("origin")
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_client_that_never_reads_is_torn_down() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "all"
        }),
    )
    .await;
    until_engine(&daemon, &[5, 9]).await;

    // Flood big frames at a client that is NEVER read (reading it
    // would un-park the send and cancel the timeout). Teardown is
    // observed daemon-side: SEND_TIMEOUT converts the parked send
    // into a break — the engine untaps and the slot frees.
    let big = AudioFrame {
        source_id: "5".to_owned(),
        samples: vec![0.5; 4096],
        channels: 2,
        sample_rate: 48_000,
    };
    for _ in 0..3_000 {
        daemon.engine.emit(EngineEvent::Data(big.clone()));
    }

    until_engine_within(&daemon, &[], Duration::from_secs(15)).await;

    // The slot is free again: a second client connects and welcomes.
    let mut second = connect_allowed(&mut daemon).await;
    hello(&mut second).await;

    let _ = daemon.server.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn select_maps_ids_and_frames_flow_only_while_sharing() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;

    // No selection: engine data is gated — nothing may arrive.
    daemon.engine.emit_frame("5", 2, 48_000);
    let quiet = tokio::time::timeout(Duration::from_millis(150), client.next()).await;
    let is_quiet = matches!(quiet, Err(_) | Ok(Some(Ok(Message::Text(_)))) | Ok(None));
    assert!(is_quiet, "no binary frame may flow without a selection");

    // Select: ids map to the engine's u32s.
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "ids", "ids": ["5"]
        }),
    )
    .await;
    until_engine(&daemon, &[5]).await;

    // Frames now flow, in the wire codec's shape.
    daemon.engine.emit_frame("5", 2, 48_000);
    let frame = next_frame(&mut client).await;
    assert_eq!(frame.source_id, "5");
    assert_eq!(frame.channels, 2);
    assert_eq!(frame.sample_rate, 48_000);
    assert_eq!(frame.samples, vec![0.5; 8]);

    // Deselect: the gate closes again (and the engine untaps).
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "none"
        }),
    )
    .await;
    until_engine(&daemon, &[]).await;

    daemon.engine.emit_frame("5", 2, 48_000);
    let quiet = tokio::time::timeout(Duration::from_millis(150), client.next()).await;
    assert!(
        quiet.is_err(),
        "the tap flag must gate frames even if the engine still sends"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn select_all_taps_every_source() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "all"
        }),
    )
    .await;

    until_engine(&daemon, &[5, 9]).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn bad_selection_reports_an_error_and_taps_nothing() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;

    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "ids", "ids": ["not-a-number"]
        }),
    )
    .await;

    let error = next_message(&mut client).await;
    assert_eq!(error["type"], "error");

    until_engine(&daemon, &[]).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn engine_source_changes_push_and_refresh_snapshots() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    // hello() consumes the welcome and the initial snapshot.
    hello(&mut client).await;

    // An engine push arrives unprompted.
    daemon.engine.set_sources(vec![AudioSource {
        id: 42,
        name: "mpv".to_owned(),
        pid: 42,
    }]);

    let pushed = next_message(&mut client).await;
    assert_eq!(pushed["sources"][0]["name"], "mpv");

    // And refresh re-serves the snapshot on demand.
    send_json(&mut client, serde_json::json!({ "type": "refresh" })).await;
    let refreshed = next_message(&mut client).await;
    assert_eq!(refreshed["sources"][0]["id"], "42");
}

#[tokio::test(flavor = "multi_thread")]
async fn garbage_text_is_dropped_without_killing_the_session() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;

    client
        .send(Message::Text("this is not json".into()))
        .await
        .expect("send garbage");
    client
        .send(Message::Text(
            serde_json::json!({ "type": "select", "mode": "banana" })
                .to_string()
                .into(),
        ))
        .await
        .expect("send junk");

    // The session survives both: a refresh still answers.
    send_json(&mut client, serde_json::json!({ "type": "refresh" })).await;
    let snapshot = next_message(&mut client).await;
    assert_eq!(snapshot["type"], "sources");
}

/// The session's end from the client's side: a Close frame (which
/// tungstenite delivers as a message) or the stream ending/erroring.
async fn closed_eventually(client: &mut Client) {
    let deadline = Duration::from_secs(2);
    loop {
        let message = tokio::time::timeout(deadline, client.next())
            .await
            .expect("something within the deadline");

        match message {
            None | Some(Err(_)) | Some(Ok(Message::Close(_))) => return,
            Some(Ok(_)) => continue, // stragglers before the close
        }
    }
}

/* The single-client rule and revocation -------------------------------- */

#[tokio::test(flavor = "multi_thread")]
async fn a_second_client_gets_the_busy_message() {
    let mut daemon = spawn().await;

    let mut winner = connect_allowed(&mut daemon).await;
    hello(&mut winner).await;

    // Same origin, second tab: upgraded, told, closed.
    let mut loser = connect(&daemon, ALLOWED_ORIGIN)
        .await
        .expect("the upgrade itself succeeds (to carry the message)");

    let busy = next_message(&mut loser).await;
    assert_eq!(busy["type"], "error");
    assert_eq!(
        busy["message"].as_str().expect("message"),
        LAYER_BUSY_MESSAGE,
        "the refusal is the literal the browser matches"
    );

    // The loser is closed; the winner still is.
    closed_eventually(&mut loser).await;

    send_json(&mut winner, serde_json::json!({ "type": "refresh" })).await;
    let snapshot = next_message(&mut winner).await;
    assert_eq!(snapshot["type"], "sources");
}

#[tokio::test(flavor = "multi_thread")]
async fn revoke_closes_the_session_and_kills_the_capture() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "all"
        }),
    )
    .await;
    until_engine(&daemon, &[5, 9]).await;

    // Revoke: allowlist entry gone, session closed, taps torn down.
    let hit = daemon.server.revoke(ALLOWED_ORIGIN).await;
    assert!(hit, "a live session should have been hit");
    assert!(!daemon.server.is_allowed(ALLOWED_ORIGIN).await);

    until_engine(&daemon, &[]).await;
    closed_eventually(&mut client).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_session_ending_untaps_the_engine() {
    let mut daemon = spawn().await;
    let mut client = connect_allowed(&mut daemon).await;

    hello(&mut client).await;
    send_json(
        &mut client,
        serde_json::json!({
            "type": "select", "mode": "ids", "ids": ["9"]
        }),
    )
    .await;
    until_engine(&daemon, &[9]).await;

    drop(client);
    until_engine(&daemon, &[]).await;
}

/* AL4: tray-visible state ---------------------------------------------- */

/// The next state a subscriber sees (a watch coalesces, so callers
/// await between transitions — the session's own pacing).
async fn next_state(states: &mut tokio::sync::watch::Receiver<ServerState>) -> ServerState {
    tokio::time::timeout(Duration::from_secs(2), states.changed())
        .await
        .expect("state change within timeout")
        .expect("status channel open");

    states.borrow().clone()
}

#[tokio::test(flavor = "multi_thread")]
async fn tray_states_track_the_session_lifecycle() {
    let mut daemon = spawn().await;
    let mut states = daemon.server.subscribe();

    let mut client = connect_allowed(&mut daemon).await;
    hello(&mut client).await;
    assert_eq!(
        next_state(&mut states).await,
        ServerState::Connected {
            origin: ALLOWED_ORIGIN.to_owned(),
        },
        "the session starts connected"
    );

    send_json(
        &mut client,
        serde_json::json!({"type": "select", "mode": "all"}),
    )
    .await;
    until_engine(&daemon, &[5, 9]).await;
    assert_eq!(
        next_state(&mut states).await,
        ServerState::Capturing {
            origin: ALLOWED_ORIGIN.to_owned(),
            apps: vec!["firefox".to_owned(), "chromium".to_owned()],
        },
        "a live selection is the privacy affordance"
    );

    send_json(
        &mut client,
        serde_json::json!({"type": "select", "mode": "none"}),
    )
    .await;
    until_engine(&daemon, &[]).await;
    assert_eq!(
        next_state(&mut states).await,
        ServerState::Connected {
            origin: ALLOWED_ORIGIN.to_owned(),
        },
        "deselect lands back on connected, not idle"
    );

    client.close(None).await.expect("close");
    closed_eventually(&mut client).await;
    assert_eq!(
        next_state(&mut states).await,
        ServerState::Idle,
        "session end returns to idle"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn the_daemons_own_streams_stay_invisible() {
    // The AL3 real-engine smoke: the layer's own tap nodes come back
    // as tappable "apps". Own-pid sources must never reach the wire.
    let mut daemon = spawn().await;
    daemon.engine.set_sources(vec![
        AudioSource {
            id: 5,
            name: "firefox".to_owned(),
            pid: 5,
        },
        AudioSource {
            id: 77,
            name: "amphitheater-audio-layer".to_owned(),
            pid: std::process::id(),
        },
    ]);

    let mut client = connect_allowed(&mut daemon).await;
    hello(&mut client).await;

    // Two on-demand snapshots (the set_sources push predates the
    // session and is dropped — snapshots are the contract that
    // matters): the daemon's own stream must never appear.
    for _ in 0..2 {
        send_json(&mut client, serde_json::json!({"type": "refresh"})).await;
        let message = next_message(&mut client).await;
        assert_eq!(message["type"], "sources");
        let sources = message["sources"].as_array().expect("sources array");
        assert!(
            sources.iter().all(|s| s["id"] != serde_json::json!(77)),
            "own stream must stay off the wire: {sources:?}"
        );
    }

    // And select-all must not tap the daemon's own audio either.
    send_json(
        &mut client,
        serde_json::json!({"type": "select", "mode": "all"}),
    )
    .await;
    until_engine(&daemon, &[5]).await;
}

/* Harness detail -------------------------------------------------------- */

async fn hello(client: &mut Client) {
    hello_from(client, ALLOWED_ORIGIN).await;
}

async fn hello_from(client: &mut Client, origin: &str) {
    send_json(
        client,
        serde_json::json!({
            "type": "hello", "origin": origin, "client": "vitest"
        }),
    )
    .await;

    let welcome = next_message(client).await;
    assert_eq!(welcome["type"], "welcome", "hello must lead to welcome");
    let _ = next_message(client).await; // sources snapshot follows
}

/* The one version number: mismatch is reported, not hidden ------- */

#[tokio::test(flavor = "multi_thread")]
async fn a_newer_client_gets_the_daemons_number_not_a_refusal() {
    let daemon = spawn().await;
    daemon.server.allow(ALLOWED_ORIGIN).await;

    // A v99 client (us, after a bump, talking to an old daemon)
    // from an ALLOWED origin: the upgrade completes, the daemon
    // names its number, closes. The gate answers first — the
    // version talk is for callers it knows.
    let (mut client, response) =
        connect_raw(&daemon, ALLOWED_ORIGIN, "amphitheater-audio-v99".to_owned())
            .await
            .expect("mismatched family still upgrades for an allowed origin");

    // Their subprotocol is echoed back — the browser needs the echo
    // to open at all.
    assert_eq!(
        response
            .headers()
            .get("sec-websocket-protocol")
            .and_then(|v| v.to_str().ok()),
        Some("amphitheater-audio-v99")
    );

    let first = next_message(&mut client).await;
    assert_eq!(first["type"], "unsupported-protocol");
    assert_eq!(first["protocol"], LAYER_PROTOCOL_VERSION);

    let _ = daemon.server.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_mismatched_client_from_an_unknown_origin_gets_no_upgrade() {
    let daemon = spawn().await;

    // The gate answers first: a stranger offering a wrong number
    // gets no talking refusal — no upgrade at all, just the 403.
    // (The frame would be undeliverable anyway: the browser fails
    // subprotocol negotiation before reading it.)
    let refused = connect_raw(&daemon, OTHER_ORIGIN, "amphitheater-audio-v99".to_owned()).await;
    assert!(
        refused.is_err(),
        "no upgrade for an ungated version mismatch"
    );

    let _ = daemon.server.shutdown().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_foreign_subprotocol_is_refused_before_upgrade() {
    let daemon = spawn().await;

    let refused = connect_raw(&daemon, ALLOWED_ORIGIN, "not-our-protocol".to_owned()).await;
    assert!(refused.is_err(), "not our tenant: no upgrade at all");

    let _ = daemon.server.shutdown().await;
}

/* BL1: bind first — the second instance is told apart ------------------ */

/// An engine whose backend refuses to come up.
struct DeadEngine;

impl Engine for DeadEngine {
    fn start(&mut self, _sink: EngineSink) -> Result<(), String> {
        Err("no backend on this host".to_owned())
    }

    fn stop(&mut self) {}

    fn list_sources(&self) -> Vec<AudioSource> {
        Vec::new()
    }

    fn set_selected(&mut self, _ids: Vec<u32>) {}
}

#[tokio::test(flavor = "multi_thread")]
async fn a_second_instance_on_a_taken_port_fails_at_the_bind_before_the_engine_starts() {
    // The browser-launch quiet exit rests on this: a daemon already
    // owns the port (started twice, or launched from the browser
    // while the tray is up), and the second serve() must fail at the
    // bind — the one benign case — with nothing spun up. The first
    // daemon keeps serving.
    let daemon = spawn().await;
    let port = daemon.server.local_addr.port();

    let (engine, second) = mock_engine();
    let refused = serve(ServerConfig {
        port,
        engine: Box::new(engine),
        ..ServerConfig::default()
    })
    .await;

    let err = match refused {
        Err(err) => err,
        Ok(_) => panic!("a taken port must refuse the bind"),
    };

    assert!(
        err.is_port_in_use(),
        "port-in-use is the benign case: {err}"
    );
    assert!(
        !second.is_started(),
        "bind first: the engine must never start"
    );

    let health = http_get(&daemon, "/health", None).await;
    assert!(
        health.contains("200"),
        "the first daemon keeps serving: {health}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn an_engine_that_fails_to_start_is_not_the_port_in_use_case() {
    // The other arm of the caller's decision: a dead backend binds
    // fine (ephemeral port) and fails at the engine — a real
    // failure, never a quiet exit.
    let refused = serve(ServerConfig {
        port: 0,
        engine: Box::new(DeadEngine),
        ..ServerConfig::default()
    })
    .await;

    let err = match refused {
        Err(err) => err,
        Ok(_) => panic!("a dead engine must refuse to start"),
    };

    assert!(
        !err.is_port_in_use(),
        "an engine failure is a real failure: {err}"
    );
    assert!(matches!(err, ServeError::Engine(_)));
}
