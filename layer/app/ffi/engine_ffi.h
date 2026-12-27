// engine_ffi.h — a plain C ABI over bnuuy_audio::AudioEngine.
//
// The Amphitheater Audio Layer (Task 12 AL3) links the capture
// engines of the bnuuy-audio-capture submodule directly
// (layer/vendor/bnuuy-audio-capture/native — @ventsin/audio-capture,
// MIT); this shim is the whole boundary the Rust side sees (rule 5:
// upstream code stays in its own module, core talks to it through
// this narrow interface only).
//
// Sources cross as item callbacks, never serialized — no JSON built
// by hand in C++, nothing parsed in Rust. Data crosses as raw
// interleaved Float32. Callbacks fire on the engine's own worker
// threads; they must not panic (a panic across "C" aborts) and stop
// being called once relay_engine_stop() returns.

#ifndef RELAY_ENGINE_FFI_H_
#define RELAY_ENGINE_FFI_H_

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// One chunk of interleaved PCM from one tapped source. sample_count
// counts floats (frames * channels).
typedef void (*relay_data_cb_t)(const char* source_id, const float* samples,
                                size_t sample_count, uint32_t channels,
                                uint32_t sample_rate, void* user_data);

// One sources-changed burst: begin(count) → source(...)×count.
typedef void (*relay_sources_begin_cb_t)(uint32_t count, void* user_data);
typedef void (*relay_source_cb_t)(uint32_t id, const char* name, uint32_t pid,
                                  void* user_data);

typedef void (*relay_error_cb_t)(const char* message, void* user_data);

// backend: "pipewire", "wasapi", or NULL for the platform default.
// Returns NULL when the backend cannot be constructed.
void* relay_engine_create(const char* backend);
void relay_engine_destroy(void* engine);

// Spin the backend up (sources begin flowing; no taps yet — taps
// follow setSelected). Returns false on a hard failure.
bool relay_engine_start(void* engine, relay_data_cb_t on_data,
                        relay_sources_begin_cb_t on_sources_begin,
                        relay_source_cb_t on_source, relay_error_cb_t on_error,
                        void* user_data);

// Tear down and join the engine's threads. Callbacks guaranteed done
// when this returns.
void relay_engine_stop(void* engine);

// Snapshot the tappable sources into cb, once per source; returns the
// count. Safe to call before start() (may be empty then).
size_t relay_engine_list_sources(void* engine, relay_source_cb_t cb,
                                 void* user_data);

// Reconcile active taps to exactly these ids (PIDs on Windows,
// PipeWire node ids on Linux). An empty set untaps everything.
void relay_engine_set_selected(void* engine, const uint32_t* ids,
                               size_t count);

#ifdef __cplusplus
}  // extern "C"
#endif

#endif  // RELAY_ENGINE_FFI_H_
