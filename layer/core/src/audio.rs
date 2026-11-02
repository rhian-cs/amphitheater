//! The audio core: one engine for the daemon's lifetime, wrapped so
//! sessions can drive it without touching engine threads.
//!
//! Engine events leave here on an unbounded tokio channel — the send
//! side is plain-sync, which is what an engine worker thread needs.
//! The server's dispatcher task consumes them. Selection is
//! normalized here: wire ids are strings, engine ids are u32s, and
//! "all" is resolved against the live source snapshot.

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};

use tokio::sync::mpsc::UnboundedSender;

use crate::engine::{Engine, EngineEvent, EngineSink};
use crate::protocol::SelectionMode;

struct EngineCell {
    engine: Box<dyn Engine + Send>,
}

pub struct AudioCore {
    engine: Arc<Mutex<EngineCell>>,
    event_tx: UnboundedSender<EngineEvent>,
    /// Whether a session currently has taps up. The dispatcher gates
    /// data frames on this — the engines only emit while tapped, but
    /// the daemon doesn't take that on faith (the client doesn't
    /// either; parity).
    tapping: Arc<AtomicBool>,
}

impl AudioCore {
    /// Starts the engine (backend up, sources flowing, no taps) and
    /// returns the core with its event stream. Err carries the
    /// backend's reason — a daemon without an engine is dead on
    /// arrival (mock engines always start).
    pub fn start(
        engine: Box<dyn Engine + Send>,
    ) -> Result<(AudioCore, tokio::sync::mpsc::UnboundedReceiver<EngineEvent>), String> {
        let (event_tx, event_rx) = tokio::sync::mpsc::unbounded_channel();

        let core = AudioCore {
            engine: Arc::new(Mutex::new(EngineCell { engine })),
            event_tx,
            tapping: Arc::new(AtomicBool::new(false)),
        };

        {
            let sink = core.sink();
            let mut cell = lock_engine(&core.engine);
            cell.engine.start(sink).map_err(|reason| {
                tracing::error!("engine start failed: {reason}");
                reason
            })?;
        }

        Ok((core, event_rx))
    }

    fn sink(&self) -> EngineSink {
        let event_tx = self.event_tx.clone();

        Box::new(move |event| {
            // Send failures (dispatcher gone = daemon shutting down)
            // are fine to ignore: nothing is listening anymore.
            let _ = event_tx.send(event);
        })
    }

    pub fn is_tapping(&self) -> bool {
        self.tapping.load(Ordering::Relaxed)
    }

    pub fn tapping_flag(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.tapping)
    }

    /// Snapshot of tappable sources, stringified for the wire.
    pub fn list_sources(&self) -> Vec<crate::protocol::LayerSource> {
        let cell = lock_engine(&self.engine);

        cell.engine
            .list_sources()
            .iter()
            .filter(|source| !is_own_process(source.pid))
            .map(|source| source.into())
            .collect()
    }

    /// The tray tooltip's names for a selection: what a share would
    /// tap, resolved against the visible (own-excluded) snapshot.
    pub fn selection_names(&self, mode: SelectionMode, ids: &[String]) -> Vec<String> {
        let sources = self.list_sources();

        let names: Vec<String> = match mode {
            SelectionMode::None => return vec![],
            SelectionMode::All => sources.into_iter().map(|s| s.name).collect(),
            SelectionMode::Ids => sources
                .into_iter()
                .filter(|s| ids.iter().any(|id| id == &s.id))
                .map(|s| s.name)
                .collect(),
        };

        const MAX_NAMES: usize = 4;
        if names.len() > MAX_NAMES {
            let mut capped = names[..MAX_NAMES].to_vec();
            capped.push("…".to_owned());
            return capped;
        }
        names
    }

    /// Applies a client selection. Err carries a client-facing error
    /// message (bad ids), already logged.
    pub fn select(&self, mode: SelectionMode, ids: &[String]) -> Result<(), String> {
        let selected = match mode {
            SelectionMode::None => vec![],
            SelectionMode::All => {
                let cell = lock_engine(&self.engine);
                cell.engine
                    .list_sources()
                    .iter()
                    .filter(|s| !is_own_process(s.pid))
                    .map(|s| s.id)
                    .collect()
            }
            SelectionMode::Ids => parse_ids(ids)?,
        };

        let tapping = !selected.is_empty();
        self.tapping.store(tapping, Ordering::Relaxed);

        lock_engine(&self.engine).engine.set_selected(selected);

        tracing::info!("selection: mode={mode:?} tapping={tapping}");
        Ok(())
    }

    /// Untap everything (session end, revoke, shutdown). The privacy
    /// invariant: no session, no taps, no frames.
    pub fn stop_capture(&self) {
        if self.is_tapping() {
            tracing::info!("selection: cleared (stop capture)");
        }

        self.tapping.store(false, Ordering::Relaxed);
        lock_engine(&self.engine).engine.set_selected(vec![]);
    }

    /// Engine teardown; call on daemon shutdown. The dispatcher must
    /// be finished first (drop its receiver) — stop() joins the
    /// engine threads, guaranteeing no sink sends after.
    pub fn shutdown(&self) {
        lock_engine(&self.engine).engine.stop();
    }
}

/// The daemon's own tap streams appear as sources the moment a
/// selection goes up (they are pipewire nodes like any other).
/// Feeding them back would offer the layer its own audio as an
/// app — the AL3 real-engine smoke caught exactly that. Own
/// streams (by pid) are invisible everywhere: snapshot, pushes,
/// select-all.
pub fn is_own_process(pid: u32) -> bool {
    pid == std::process::id()
}

fn parse_ids(ids: &[String]) -> Result<Vec<u32>, String> {
    let mut parsed = Vec::with_capacity(ids.len());

    for id in ids {
        let Some(value) = id.parse::<u32>().ok() else {
            let reason = format!("unrecognized source id {id:?}");
            tracing::warn!("selection: {reason}");
            return Err(reason);
        };
        parsed.push(value);
    }

    Ok(parsed)
}

fn lock_engine(engine: &Mutex<EngineCell>) -> std::sync::MutexGuard<'_, EngineCell> {
    engine
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::{AudioSource, mock_engine};

    fn core_with_mock() -> (AudioCore, crate::engine::MockHandle) {
        let (engine, handle) = mock_engine();
        handle.set_sources(vec![
            AudioSource {
                id: 5,
                name: "firefox".into(),
                pid: 5,
            },
            AudioSource {
                id: 9,
                name: "chromium".into(),
                pid: 9,
            },
        ]);

        let (core, _rx) = AudioCore::start(Box::new(engine)).expect("mock starts");
        (core, handle)
    }

    #[tokio::test]
    async fn select_ids_maps_wire_strings_to_engine_u32s() {
        let (core, handle) = core_with_mock();

        core.select(SelectionMode::Ids, &["5".into(), "9".into()])
            .expect("valid ids");

        assert_eq!(handle.selected(), vec![5, 9]);
        assert!(core.is_tapping());

        core.select(SelectionMode::None, &[]).expect("none");
        assert_eq!(handle.selected(), Vec::<u32>::new());
        assert!(!core.is_tapping());
    }

    #[tokio::test]
    async fn select_all_resolves_against_the_live_snapshot() {
        let (core, handle) = core_with_mock();

        core.select(SelectionMode::All, &[]).expect("all");

        assert_eq!(handle.selected(), vec![5, 9]);
    }

    #[tokio::test]
    async fn bad_ids_error_without_touching_the_engine() {
        let (core, handle) = core_with_mock();

        let err = core
            .select(SelectionMode::Ids, &["5".into(), "x".into()])
            .expect_err("x is not a u32");

        assert!(err.contains("x"));
        assert_eq!(handle.selected(), Vec::<u32>::new());
        assert!(!core.is_tapping());
    }

    #[tokio::test]
    async fn stop_capture_untaps_even_mid_selection() {
        let (core, handle) = core_with_mock();

        core.select(SelectionMode::All, &[]).expect("all");
        core.stop_capture();

        assert_eq!(handle.selected(), Vec::<u32>::new());
        assert!(!core.is_tapping());
    }

    #[tokio::test]
    async fn list_sources_stringifies_for_the_wire() {
        let (core, _handle) = core_with_mock();

        let sources = core.list_sources();
        assert_eq!(sources.len(), 2);
        assert_eq!(sources[0].id, "5");
        assert_eq!(sources[0].pid, 5);
    }
}
