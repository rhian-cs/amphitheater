//! The engine boundary: a Rust mirror of upstream `engine.h`
//! (`relay_audio::AudioEngine`), plus the mock that makes the whole
//! daemon testable without PipeWire/WASAPI (the same DI instinct as
//! the TS side's fakeDesktopBridge).
//!
//! Engines emit events from their own worker threads through the
//! sink handed to [`Engine::start`]; [`Engine::stop`] joins the
//! workers, so events are guaranteed done when it returns. Taps —
//! and therefore data — only exist while ids are selected
//! (`setSelected` reconciles; an empty set untaps everything).

use std::sync::mpsc::{Receiver, Sender};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::thread::JoinHandle;
use std::time::Duration;

use crate::protocol::AudioFrame;

/// Engine-level source identity (the FFI shape). The wire shape —
/// stringified id — is [`crate::protocol::LayerSource`].
#[derive(Clone, Debug, PartialEq)]
pub struct AudioSource {
    pub id: u32,
    pub name: String,
    pub pid: u32,
}

impl From<&AudioSource> for crate::protocol::LayerSource {
    fn from(source: &AudioSource) -> Self {
        crate::protocol::LayerSource {
            id: source.id.to_string(),
            name: source.name.clone(),
            pid: source.pid,
        }
    }
}

/// Everything an engine can report, as one stream of events.
#[derive(Clone, Debug, PartialEq)]
pub enum EngineEvent {
    /// The tappable source list changed.
    Sources(Vec<AudioSource>),
    /// One chunk of PCM from a tapped source. Only flows while ids
    /// are selected — engine semantics, not a promise we rely on
    /// (the dispatcher gates on the session's tap too).
    Data(AudioFrame),
    /// Backend trouble (PipeWire died, WASAPI failed…); not fatal to
    /// the daemon, surfaced to the client as an error message.
    Error(String),
}

/// Where engine events land. Called from engine worker threads —
/// cheap and panic-free (a panic across the FFI boundary aborts).
pub type EngineSink = Box<dyn Fn(EngineEvent) + Send>;

pub trait Engine: Send {
    /// Spin the backend up (sources begin flowing; no taps yet).
    /// Err carries a human-readable reason for the log.
    fn start(&mut self, sink: EngineSink) -> Result<(), String>;
    /// Tear everything down; no event fires after this returns.
    fn stop(&mut self);
    /// Snapshot of currently-tappable sources.
    fn list_sources(&self) -> Vec<AudioSource>;
    /// Reconcile active taps to exactly these ids.
    fn set_selected(&mut self, ids: Vec<u32>);
}

/* The mock engine ---------------------------------------------------- */
/*
 * Inert by itself: the test (or the app's --engine mock mode) drives
 * it through MockHandle — sets sources, injects frames, and reads
 * back what setSelected received. state is shared so both halves see
 * the same world.
 */

#[derive(Default)]
struct MockState {
    started: bool,
    sources: Vec<AudioSource>,
    selected: Vec<u32>,
}

pub struct MockEngine {
    state: Arc<Mutex<MockState>>,
    events: Option<Receiver<EngineEvent>>,
    stopping: Arc<AtomicBool>,
    pump: Option<JoinHandle<()>>,
}

pub struct MockHandle {
    state: Arc<Mutex<MockState>>,
    events: Sender<EngineEvent>,
}

/// Creates the pair: hand the engine to the daemon, keep the handle
/// in the test.
pub fn mock_engine() -> (MockEngine, MockHandle) {
    let (tx, rx) = std::sync::mpsc::channel();
    let state = Arc::new(Mutex::new(MockState::default()));

    let engine = MockEngine {
        state: Arc::clone(&state),
        events: Some(rx),
        stopping: Arc::new(AtomicBool::new(false)),
        pump: None,
    };
    let handle = MockHandle { state, events: tx };

    (engine, handle)
}

impl Engine for MockEngine {
    fn start(&mut self, sink: EngineSink) -> Result<(), String> {
        // Idempotent (upstream contract): a second start is a no-op.
        if self.pump.is_some() {
            return Ok(());
        }
        let Some(events) = self.events.take() else {
            return Ok(());
        };

        lock(&self.state).started = true;

        let stopping = Arc::clone(&self.stopping);
        self.pump = Some(std::thread::spawn(move || {
            loop {
                if stopping.load(Ordering::Relaxed) {
                    break;
                }

                match pump_recv(&events, &stopping) {
                    PumpOutcome::Event(event) => sink(event),
                    PumpOutcome::Quiet | PumpOutcome::Stopped => break,
                }
            }
        }));

        Ok(())
    }

    fn stop(&mut self) {
        self.stopping.store(true, Ordering::Relaxed);
        if let Some(pump) = self.pump.take() {
            let _ = pump.join();
        }
        if let Ok(mut state) = self.state.lock() {
            state.started = false;
            state.selected.clear();
        }
    }

    fn list_sources(&self) -> Vec<AudioSource> {
        lock(&self.state).sources.clone()
    }

    fn set_selected(&mut self, ids: Vec<u32>) {
        lock(&self.state).selected = ids;
    }
}

enum PumpOutcome {
    Event(EngineEvent),
    Quiet,
    Stopped,
}

fn pump_recv(rx: &Receiver<EngineEvent>, stopping: &AtomicBool) -> PumpOutcome {
    const TICK: Duration = Duration::from_millis(20);

    loop {
        match rx.recv_timeout(TICK) {
            Ok(event) => return PumpOutcome::Event(event),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                if stopping.load(Ordering::Relaxed) {
                    return PumpOutcome::Stopped;
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return PumpOutcome::Quiet,
        }
    }
}

impl MockHandle {
    /// Replaces the source list and emits a sources-changed event.
    pub fn set_sources(&self, sources: Vec<AudioSource>) {
        lock(&self.state).sources = sources.clone();
        let _ = self.events.send(EngineEvent::Sources(sources));
    }

    /// Pushes a raw event through the pump (engine worker thread
    /// semantics).
    pub fn emit(&self, event: EngineEvent) {
        let _ = self.events.send(event);
    }

    /// Convenience: one PCM chunk from one tapped source.
    pub fn emit_frame(&self, source_id: &str, channels: u32, rate: u32) {
        let count = channels as usize * 4;
        self.emit(EngineEvent::Data(AudioFrame {
            source_id: source_id.to_owned(),
            samples: vec![0.5; count],
            channels,
            sample_rate: rate,
        }));
    }

    /// What the daemon last told the engine to tap.
    pub fn selected(&self) -> Vec<u32> {
        lock(&self.state).selected.clone()
    }

    pub fn is_started(&self) -> bool {
        lock(&self.state).started
    }
}

fn lock(state: &Mutex<MockState>) -> std::sync::MutexGuard<'_, MockState> {
    state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}
