// engine_ffi.cpp — implements the C ABI of engine_ffi.h over the
// capture engines of the bnuuy-audio-capture submodule
// (layer/vendor/bnuuy-audio-capture/native — @ventsin/audio-capture,
// MIT, Copyright (c) 2026 ventsin). Amphitheater code (Task 12 AL3).

#include "engine_ffi.h"

#include <cstring>
#include <new>
#include <string>
#include <vector>

#include "engine.h"
#if defined(_WIN32)
#include "wasapi_engine.h"
#else
#include "pipewire_engine.h"
#endif

using bnuuy_audio::AudioEngine;
using bnuuy_audio::AudioSourceInfo;
using bnuuy_audio::FloatFrame;

namespace {

struct SourceSink {
  relay_sources_begin_cb_t begin;
  relay_source_cb_t source;
  void* user_data;
};

void emit_source(const AudioSourceInfo& s, relay_source_cb_t cb,
                 void* user_data) {
  cb(s.id, s.name.c_str(), s.pid, user_data);
}

}  // namespace

void* relay_engine_create(const char* backend) {
#if defined(_WIN32)
  (void)backend;  // one backend per platform; the name is advisory
  return new (std::nothrow) bnuuy_audio::WasapiEngine();
#else
  (void)backend;
  return new (std::nothrow) bnuuy_audio::PipewireEngine();
#endif
}

void relay_engine_destroy(void* engine) {
  delete static_cast<AudioEngine*>(engine);
}

bool relay_engine_start(void* engine, relay_data_cb_t on_data,
                        relay_sources_begin_cb_t on_sources_begin,
                        relay_source_cb_t on_source, relay_error_cb_t on_error,
                        void* user_data) {
  auto* e = static_cast<AudioEngine*>(engine);
  if (e == nullptr) return false;

  return e->start(
      [on_data, user_data](const FloatFrame& frame) {
        if (frame.samples.empty()) return;
        on_data(frame.sourceId.c_str(), frame.samples.data(),
                frame.samples.size(), frame.channels, frame.sampleRate,
                user_data);
      },
      [on_sources_begin, on_source, user_data](
          const std::vector<AudioSourceInfo>& sources) {
        on_sources_begin(static_cast<uint32_t>(sources.size()), user_data);
        for (const auto& s : sources) emit_source(s, on_source, user_data);
      },
      [on_error, user_data](const std::string& message) {
        on_error(message.c_str(), user_data);
      });
}

void relay_engine_stop(void* engine) {
  auto* e = static_cast<AudioEngine*>(engine);
  if (e != nullptr) e->stop();
}

size_t relay_engine_list_sources(void* engine, relay_source_cb_t cb,
                                 void* user_data) {
  auto* e = static_cast<AudioEngine*>(engine);
  if (e == nullptr) return 0;

  const std::vector<AudioSourceInfo> sources = e->listSources();
  for (const auto& s : sources) emit_source(s, cb, user_data);
  return sources.size();
}

void relay_engine_set_selected(void* engine, const uint32_t* ids,
                               size_t count) {
  auto* e = static_cast<AudioEngine*>(engine);
  if (e == nullptr) return;

  e->setSelected(std::vector<uint32_t>(ids, ids + count));
}
