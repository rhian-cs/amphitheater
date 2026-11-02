#![allow(clippy::expect_used, clippy::unwrap_used)]

//! Full-daemon integration tests: a real server on an ephemeral
//! loopback port, a real WebSocket client, and the mock engine. These
//! cover the security model's observable behavior (origin gate,
//! pairing, CORS gate, single client, revoke-kills-capture) and the
//! session policy rows from the plan (§8 AL3): pairing decisions,
//! origin rejection, idle-frames policy, refresh, engine pushes.

use std::sync::Arc;
use std::time::Duration;

use amphitheater_layer_core::{
    AudioSource, Decision, PairingPolicy, ServerConfig, ServerHandle, ServerState, StatusSink,
    mock_engine,
    protocol::{AudioFrame, LAYER_PROTOCOL_VERSION, decode_frame, layer_subprotocol},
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

async fn spawn(pairing: Arc<dyn PairingPolicy>) -> TestDaemon {
    spawn_with(|_| pairing).await
}

/// Like [`spawn`], but the policy builder sees the server's status
/// sink — how the AL4 dialog policy sets `Pending` from inside
/// `decide`.
async fn spawn_with(
    policy_for: impl FnOnce(amphitheater_layer_core::StatusSink) -> Arc<dyn PairingPolicy>,
) -> TestDaemon {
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

    let status = StatusSink::channel();
    let server = serve(ServerConfig {
        port: 0,
        daemon_version: VERSION.to_owned(),
        allowlist_path: Some(dir.path().join("allowlist.json")),
        pairing: policy_for(status.clone()),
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

/// Pairing that always says Allow — the AL4 dialog's optimistic twin.
struct AllowAll;

impl PairingPolicy for AllowAll {
    fn decide(
        &self,
        _origin: &str,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Decision> + Send>> {
        Box::pin(std::future::ready(Decision::Allow))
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
    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);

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
async fn health_serves_the_tenant_body_with_cors_only_for_allowlisted_origins() {
    let daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;

    let allowed = http_get(&daemon, "/health", Some(ALLOWED_ORIGIN)).await;
    assert!(allowed.contains("200"), "health always answers: {allowed}");
    assert!(allowed.contains("amphitheater-audio-layer"));

    // Not allowlisted: body still served (loopback), but no CORS
    // header — a random site's fetch can't read it.
    let stranger = http_get(&daemon, "/health", Some(OTHER_ORIGIN)).await;
    assert!(stranger.contains("200"));
    assert!(
        !stranger
            .to_lowercase()
            .contains("access-control-allow-origin")
    );

    // Now allow the stranger and the header appears, reflected.
    daemon.server.allow(OTHER_ORIGIN).await;
    let now_allowed = http_get(&daemon, "/health", Some(OTHER_ORIGIN)).await;
    assert!(now_allowed.contains("access-control-allow-origin: https://other.example"));
}

#[tokio::test(flavor = "multi_thread")]
async fn unknown_origin_is_refused_by_the_headless_policy() {
    let daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;

    let refused = connect(&daemon, ALLOWED_ORIGIN).await;
    assert!(refused.is_err(), "unknown origin must not get a session");
}

#[tokio::test(flavor = "multi_thread")]
async fn pairing_policy_allow_persists_the_origin() {
    let daemon = spawn(Arc::new(AllowAll)).await;

    let mut client = connect(&daemon, ALLOWED_ORIGIN)
        .await
        .expect("pairing allows");

    // The grant persisted: a second connect skips pairing entirely.
    assert!(daemon.server.is_allowed(ALLOWED_ORIGIN).await);

    // ...and the session still has to behave from here.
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
}

#[tokio::test(flavor = "multi_thread")]
async fn missing_origin_or_wrong_subprotocol_is_refused() {
    let daemon = spawn(Arc::new(AllowAll)).await;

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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
async fn select_maps_ids_and_frames_flow_only_while_sharing() {
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;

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
        amphitheater_layer_core::LAYER_BUSY_MESSAGE,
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
async fn a_pending_knock_is_visible_then_connected() {
    // The AL4 dialog policy's shape: Pending from inside decide(),
    // then Allow. The handshake is held while the human reads.
    struct KnockPolicy {
        status: StatusSink,
    }

    impl PairingPolicy for KnockPolicy {
        fn decide(
            &self,
            origin: &str,
        ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Decision> + Send>> {
            let status = self.status.clone();
            let origin = origin.to_owned();

            Box::pin(async move {
                status.set(ServerState::Pending {
                    origin: origin.clone(),
                });

                tokio::time::sleep(Duration::from_millis(100)).await;
                Decision::Allow
            })
        }
    }

    let daemon = spawn_with(|status| Arc::new(KnockPolicy { status })).await;
    let mut states = daemon.server.subscribe();

    // The knock's connect runs concurrently with the assertion —
    // the whole point is the daemon is visible mid-handshake.
    let (client, pending) = tokio::join!(connect(&daemon, OTHER_ORIGIN), async {
        next_state(&mut states).await
    },);

    assert_eq!(
        pending,
        ServerState::Pending {
            origin: OTHER_ORIGIN.to_owned(),
        },
        "the knock is visible while the policy decides"
    );
    assert!(client.is_ok(), "the held handshake completes on allow");

    let mut client = client.expect("client");
    hello_from(&mut client, OTHER_ORIGIN).await;
    assert_eq!(
        next_state(&mut states).await,
        ServerState::Connected {
            origin: OTHER_ORIGIN.to_owned(),
        }
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn the_daemons_own_streams_stay_invisible() {
    // The AL3 real-engine smoke: the layer's own tap nodes come back
    // as tappable "apps". Own-pid sources must never reach the wire.
    let mut daemon = spawn(Arc::new(amphitheater_layer_core::DenyNewOrigins)).await;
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
    let daemon = spawn(Arc::new(AllowAll)).await;

    // A v99 client (us, after a bump, talking to an old daemon):
    // the upgrade completes, the daemon names its number, closes.
    let (mut client, response) =
        connect_raw(&daemon, ALLOWED_ORIGIN, "amphitheater-audio-v99".to_owned())
            .await
            .expect("mismatched family still upgrades");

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
async fn a_foreign_subprotocol_is_refused_before_upgrade() {
    let daemon = spawn(Arc::new(AllowAll)).await;

    let refused = connect_raw(&daemon, ALLOWED_ORIGIN, "not-our-protocol".to_owned()).await;
    assert!(refused.is_err(), "not our tenant: no upgrade at all");

    let _ = daemon.server.shutdown().await;
}
