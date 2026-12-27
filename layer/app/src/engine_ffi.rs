//! The real engine, through the FFI shim
//! (`app/ffi/engine_ffi.h`) — the capture-engine submodule's C++
//! (`vendor/bnuuy-audio-capture/native`, @ventsin/audio-capture, MIT)
//! under our C ABI, compiled by `build.rs` when the `engine` feature
//! is on.
//!
//! Unwinding across "C" aborts the process, so the trampolines do
//! nothing but an [`EngineSink`] call (an infallible channel send).
//! The sink is sync-callable from any thread, which is exactly what
//! an engine worker thread needs — no marshalling thread of our own.
//!
//! Linux resolves app names from `/proc/<pid>/comm` before sources
//! leave the daemon — the same grouping instinct as the Electron
//! shell's wrapper (`desktop/src/relay/appAudio.ts`): stream names
//! are app self-reports, the picker wants real process names.

use std::ffi::{CStr, c_char, c_float, c_void};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use amphitheater_layer_core::{AudioSource, Engine, EngineEvent, EngineSink, protocol::AudioFrame};

/* The C ABI from app/ffi/engine_ffi.h ------------------------------ */

type RelayDataCb = unsafe extern "C" fn(
    source_id: *const c_char,
    samples: *const c_float,
    sample_count: usize,
    channels: u32,
    sample_rate: u32,
    user_data: *mut c_void,
);
type RelaySourcesBeginCb = unsafe extern "C" fn(count: u32, user_data: *mut c_void);
type RelaySourceCb =
    unsafe extern "C" fn(id: u32, name: *const c_char, pid: u32, user_data: *mut c_void);
type RelayErrorCb = unsafe extern "C" fn(message: *const c_char, user_data: *mut c_void);

unsafe extern "C" {
    fn relay_engine_create(backend: *const c_char) -> *mut c_void;
    fn relay_engine_destroy(engine: *mut c_void);
    fn relay_engine_start(
        engine: *mut c_void,
        on_data: RelayDataCb,
        on_sources_begin: RelaySourcesBeginCb,
        on_source: RelaySourceCb,
        on_error: RelayErrorCb,
        user_data: *mut c_void,
    ) -> bool;
    fn relay_engine_stop(engine: *mut c_void);
    fn relay_engine_list_sources(
        engine: *mut c_void,
        cb: RelaySourceCb,
        user_data: *mut c_void,
    ) -> usize;
    fn relay_engine_set_selected(engine: *mut c_void, ids: *const u32, count: usize);
}

/* The engine -------------------------------------------------------- */

/// What the trampolines (and only they) touch: the sink plus the
/// begin/count/sources-burst assembly state.
struct TrampolineCtx {
    sink: EngineSink,
    burst: Mutex<Vec<AudioSource>>,
    expected: AtomicUsize,
}

pub struct RelayEngine {
    raw: *mut c_void,
    ctx: *mut TrampolineCtx,
}

// Safety: the raw engine and its ctx are driven only from the owner;
// engine callbacks reach us through the trampolines, which only call
// the (thread-safe, panic-free) sink.
unsafe impl Send for RelayEngine {}

impl RelayEngine {
    pub fn new() -> RelayEngine {
        let raw = unsafe { relay_engine_create(std::ptr::null()) };
        if raw.is_null() {
            tracing::error!("engine: backend construction failed");
        }

        RelayEngine {
            raw,
            ctx: std::ptr::null_mut(),
        }
    }
}

impl Engine for RelayEngine {
    fn start(&mut self, sink: EngineSink) -> Result<(), String> {
        if self.raw.is_null() {
            return Err("engine backend unavailable".to_owned());
        }
        if !self.ctx.is_null() {
            return Ok(()); // idempotent, upstream contract
        }

        let ctx = Box::into_raw(Box::new(TrampolineCtx {
            sink,
            burst: Mutex::new(Vec::new()),
            expected: AtomicUsize::new(0),
        }));

        let started = unsafe {
            relay_engine_start(
                self.raw,
                trampoline_data,
                trampoline_sources_begin,
                trampoline_source,
                trampoline_error,
                ctx.cast(),
            )
        };

        if !started {
            // Nothing fired yet, so dropping the box here is safe.
            drop(unsafe { Box::from_raw(ctx) });
            return Err("engine backend failed to start".to_owned());
        }

        self.ctx = ctx;
        Ok(())
    }

    fn stop(&mut self) {
        // Joins the engine's worker threads: no trampoline runs
        // after this returns, so the ctx is unreachable from C.
        if !self.raw.is_null() {
            unsafe { relay_engine_stop(self.raw) };
        }
    }

    fn list_sources(&self) -> Vec<AudioSource> {
        if self.raw.is_null() {
            return Vec::new();
        }

        let collected = Mutex::new(Vec::new());
        let expected_len = unsafe {
            relay_engine_list_sources(
                self.raw,
                list_trampoline,
                std::ptr::from_ref(&collected).cast_mut().cast(),
            )
        };

        let sources = collected
            .into_inner()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        debug_assert_eq!(sources.len(), expected_len);

        resolve_comm_names(sources)
    }

    fn set_selected(&mut self, ids: Vec<u32>) {
        if self.raw.is_null() {
            return;
        }

        unsafe { relay_engine_set_selected(self.raw, ids.as_ptr(), ids.len()) };
    }
}

impl Drop for RelayEngine {
    fn drop(&mut self) {
        self.stop();

        if !self.raw.is_null() {
            unsafe { relay_engine_destroy(self.raw) };
        }

        if !self.ctx.is_null() {
            drop(unsafe { Box::from_raw(self.ctx) });
        }
    }
}

/* The trampolines ---------------------------------------------------- */
/* C→Rust edge functions; only sink calls (infallible), never a panic
 * (a panic across "C" aborts the process). */

unsafe extern "C" fn trampoline_data(
    source_id: *const c_char,
    samples: *const c_float,
    sample_count: usize,
    channels: u32,
    sample_rate: u32,
    user_data: *mut c_void,
) {
    // Edition 2024: an `unsafe extern "C" fn` body still marks its
    // unsafe operations explicitly — these blocks are the whole
    // trampoline discipline. Nothing here may panic (that would
    // abort the daemon across the C boundary): bad pointers degrade
    // to a dropped event, and the wiring bug shows in the missing
    // stream instead of a dead daemon.
    let Some(ctx) = (unsafe { user_data.cast::<TrampolineCtx>().as_ref() }) else {
        return;
    };
    let Some(source_id) = (unsafe { CStr::from_ptr(source_id) }).to_str().ok() else {
        return;
    };

    let samples = unsafe { std::slice::from_raw_parts(samples, sample_count) }.to_vec();

    (ctx.sink)(EngineEvent::Data(AudioFrame {
        source_id: source_id.to_owned(),
        samples,
        channels,
        sample_rate,
    }));
}

unsafe extern "C" fn trampoline_sources_begin(count: u32, user_data: *mut c_void) {
    let Some(ctx) = (unsafe { user_data.cast::<TrampolineCtx>().as_ref() }) else {
        return;
    };

    ctx.burst
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clear();
    ctx.expected.store(count as usize, Ordering::Relaxed);
}

unsafe extern "C" fn trampoline_source(
    id: u32,
    name: *const c_char,
    pid: u32,
    user_data: *mut c_void,
) {
    let Some(ctx) = (unsafe { user_data.cast::<TrampolineCtx>().as_ref() }) else {
        return;
    };
    let Some(name) = (unsafe { CStr::from_ptr(name) }).to_str().ok() else {
        return;
    };

    let mut burst = ctx
        .burst
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    burst.push(AudioSource {
        id,
        name: name.to_owned(),
        pid,
    });

    // The C side calls begin(count) then exactly count sources, in
    // one synchronous burst from one thread.
    if burst.len() >= ctx.expected.load(Ordering::Relaxed) && !burst.is_empty() {
        let sources = resolve_comm_names(std::mem::take(&mut *burst));
        (ctx.sink)(EngineEvent::Sources(sources));
    }
}

unsafe extern "C" fn trampoline_error(message: *const c_char, user_data: *mut c_void) {
    let Some(ctx) = (unsafe { user_data.cast::<TrampolineCtx>().as_ref() }) else {
        return;
    };
    let message = (unsafe { CStr::from_ptr(message) })
        .to_string_lossy()
        .into_owned();

    (ctx.sink)(EngineEvent::Error(message));
}

unsafe extern "C" fn list_trampoline(
    id: u32,
    name: *const c_char,
    pid: u32,
    user_data: *mut c_void,
) {
    let Some(collected) = (unsafe { user_data.cast::<Mutex<Vec<AudioSource>>>().as_ref() }) else {
        return;
    };
    let Some(name) = (unsafe { CStr::from_ptr(name) }).to_str().ok() else {
        return;
    };

    collected
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .push(AudioSource {
            id,
            name: name.to_owned(),
            pid,
        });
}

/* Linux name resolution --------------------------------------------- */

/// PipeWire stream names are app self-reports ("WebRTC …" for
/// anything Chromium); the picker wants process names. Same policy
/// as the Electron shell's wrapper: `/proc/<pid>/comm`, truncated to
/// 15 chars by the kernel, is fine for a picker label. pid 0 (the
/// daemon couldn't tell) keeps the engine's name.
#[cfg(target_os = "linux")]
fn resolve_comm_names(sources: Vec<AudioSource>) -> Vec<AudioSource> {
    sources
        .into_iter()
        .map(|mut source| {
            if source.pid != 0
                && let Ok(comm) = std::fs::read_to_string(format!("/proc/{}/comm", source.pid))
                && !comm.trim().is_empty()
            {
                source.name = comm.trim().to_owned();
            }
            source
        })
        .collect()
}

#[cfg(not(target_os = "linux"))]
fn resolve_comm_names(sources: Vec<AudioSource>) -> Vec<AudioSource> {
    sources
}
