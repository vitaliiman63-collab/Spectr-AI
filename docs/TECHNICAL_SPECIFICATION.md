# SpectrAI — Multifunctional Audio Analysis & Signal Generation Platform

## Technical Design Document v1.0

---

## Executive Summary

**SpectrAI** is a cross-platform mobile application at the intersection of professional audio editing (WavePad), paranormal audio research tools (Ghost Radio, EVP Finder 2.0), and on-device AI classification. The app enables users to generate configurable audio signals, capture and process audio in real time, apply AI-driven anomaly detection, and edit/export results — all within a single, scientifically-grounded interface.

**Core value proposition:** Replace a fragmented toolchain (noise generator + recorder + editor + analysis software) with a unified, AI-augmented workflow that runs entirely on-device.

---

## 1. User Main Scenarios

### Scenario 1: Novice Explorer — "One-Tap Ghost Hunt"

**User profile:** Curious beginner, no audio engineering background.

**Flow:**
1. Opens app → taps "Quick Start" → selects "Ghost Hunt" preset.
2. The app auto-configures: white noise generator at -20 dB, microphone recording enabled, AI anomaly detection active.
3. User sees a live spectrogram with color-coded regions. Green = normal noise floor. Orange = statistical deviation. Red = potential EVP-like pattern.
4. After 5 minutes, stops recording. AI presents a timeline with 3 flagged moments.
5. Taps a flagged fragment → listens with auto-applied noise reduction → exports as MP3 with metadata tag "AI confidence: 72%".

---

### Scenario 2: Intermediate Researcher — "Custom Session with Radio Scan"

**User profile:** Amateur paranormal researcher with basic audio knowledge.

**Flow:**
1. Opens Signal Generator → configures: FM radio scan sweep (88–108 MHz simulation, 200 ms dwell time), pink noise underlay at -30 dB.
2. Enables simultaneous microphone recording (ambient capture).
3. Starts session. Dual-panel view: generator waveform (left), combined input spectrogram (right).
4. AI module runs in parallel: speech probability scoring, spectral anomaly isolation, temporal pattern matching.
5. At 12:34 into the session, AI flags a 1.2-second fragment with speech probability 0.84 and spectral signature inconsistent with noise floor.
6. User pauses, switches to Editor → isolates the fragment → applies band-pass filter (300–3000 Hz) → amplifies +12 dB → applies AI speech enhancement.
7. Listens to result, adds text note: "Session 14, location: basement, possible syllable pattern". Exports as WAV (lossless) with full metadata.

---

### Scenario 3: Advanced Analyst — "Batch Processing & Comparative Study"

**User profile:** Experienced researcher conducting systematic investigations.

**Flow:**
1. Imports 12 pre-recorded WAV files from field sessions.
2. Opens Batch Analysis → selects AI profile: "EVP Pattern Scanner v2" (optimized for speech-in-noise detection, 200–4000 Hz focus).
3. AI processes all files sequentially, generates a report: total flagged segments, confidence distribution, spectral fingerprints.
4. User opens comparative view: aligns 3 flagged segments from different sessions on a synchronized timeline.
5. Applies identical filter chain to all three, exports a compilation with chapter markers and JSON metadata for external analysis tools.

---

### Scenario 4: Audio Engineer — "Professional Noise Reduction & Editing"

**User profile:** Podcast editor or forensic audio analyst using the app as a portable editor.

**Flow:**
1. Imports a field recording with heavy background noise.
2. Uses AI noise profiling: selects a "silence" segment, AI learns the noise signature.
3. Applies adaptive noise reduction across the full track.
4. Uses the editor: cuts dead air, normalizes levels, applies de-essing and compression.
5. Exports as 320 kbps MP3 with ID3 tags.

---

### Scenario 5: Skeptical Scientist — "Controlled Experiment Design"

**User profile:** Acoustic researcher testing EVP claims systematically.

**Flow:**
1. Creates a controlled session: Faraday-mode (disables all wireless radios via system prompt), sealed microphone input only.
2. Generates calibrated test signals (1 kHz tone bursts at known intervals) as ground truth.
3. Overlays environmental recording. AI processes combined stream.
4. Compares AI detections against known injected signals → calculates precision/recall.
5. Exports full session log with AI decision metadata for peer review.

---

## 2. Key Features

### 2.1 Signal Generation Engine

| Feature | Description | Parameters |
|---------|-------------|------------|
| **White Noise** | Gaussian distribution, flat spectral density | Amplitude (-60 to 0 dB), bandwidth (full / custom Hz range) |
| **Pink Noise** | 1/f spectral roll-off, perceptually uniform | Amplitude, slope coefficient (0.5–1.5) |
| **Brown Noise** | 1/f² roll-off, deep rumble | Amplitude, low-cut filter (Hz) |
| **Radio Scan Simulation** | Swept frequency synthesis mimicking FM band scanning | Sweep range (MHz simulation), dwell time (50–2000 ms), static intensity, occasional "station" fragments from built-in audio bank |
| **AM Modulation** | Carrier + modulating signal | Carrier freq (100–20000 Hz), modulation depth (0–100%), modulation freq (0.1–100 Hz) |
| **FM Modulation** | Frequency deviation synthesis | Carrier freq, deviation (±Hz), modulation source (sine/noise/external) |
| **Tone Generator** | Pure sine, square, triangle, sawtooth | Frequency (20–20000 Hz), waveform type, amplitude |
| **Binaural Beats** | Stereo frequency offset for entrainment | Base freq (100–500 Hz), beat freq (1–40 Hz) |
| **Custom Layering** | Stack up to 4 generators simultaneously | Individual volume, pan, on/off per layer |

**Implementation notes:**
- All generation happens in a real-time audio thread (< 5 ms buffer)
- Outputs routed to both speakers AND recording bus (configurable)
- Seeded PRNG option for reproducible noise sessions

---

### 2.2 Recording & Streaming Processing

| Feature | Description |
|---------|-------------|
| **Microphone Capture** | Mono/stereo, 16/24-bit, 44.1/48/96 kHz sample rates |
| **Multi-source Mixing** | Generator output + microphone input → combined recording bus |
| **Real-time Monitoring** | Live audio playback with adjustable monitoring level |
| **Oscillogram** | Time-domain waveform, 60 fps rendering, adjustable time window (10 ms – 10 s) |
| **Spectrogram** | STFT-based, configurable FFT size (256–8192), Hann/Hamming/Blackman windows, linear/mel/log frequency scale, color maps (viridis, magma, inferno, grayscale) |
| **Level Meters** | Peak + RMS, per-channel, with hold indicators |
| **Pre-buffer** | Rolling 30-second pre-record buffer (never miss the start of an event) |
| **Session Markers** | Manual tap-to-mark during recording, auto-markers from AI |

---

### 2.3 AI Module

#### 2.3.1 On-Device Models

| Model | Purpose | Architecture | Size | Latency |
|-------|---------|--------------|------|---------|
| **AnomalyNet-Lite** | Detect spectral anomalies in noise floor | 1D CNN + attention, 4 layers | ~2.5 MB (quantized INT8) | < 15 ms per 500 ms frame |
| **SpeechProbe** | Speech probability scoring | Modified SileroVAD architecture | ~1.8 MB | < 10 ms per 100 ms frame |
| **NoiseProfiler** | Learn and subtract noise signatures | Autoencoder (spectral domain) | ~4 MB | < 20 ms per frame |
| **FragmentClassifier** | Categorize: voice / tonal / transient / noise | MobileNet-v3-small (audio spectrogram input) | ~5 MB | < 30 ms per 1 s segment |

#### 2.3.2 AI Capabilities

| Capability | Description |
|------------|-------------|
| **Anomaly Highlighting** | Continuous spectral analysis; flags regions where energy distribution deviates >2.5σ from learned noise floor profile |
| **Speech Enhancement** | Wiener filter + neural post-filter for isolating potential speech-like content |
| **Adaptive Noise Reduction** | Real-time noise gate + spectral subtraction with AI-learned noise profile |
| **Fragment Classification** | Each flagged segment tagged: `voice_like`, `tonal_artifact`, `transient_impulse`, `broadband_anomaly`, `unclassified` |
| **Confidence Scoring** | Every detection includes a 0.0–1.0 confidence value + explanation vector |
| **Pattern Tagging** | Auto-generates searchable tags: "possible syllable", "rhythmic pattern", "frequency sweep", etc. |
| **Session Learning** | Adapts noise floor model over first 30 seconds of each session (calibration phase) |

#### 2.3.3 AI Transparency

- All AI outputs include: confidence score, classification type, spectral region, temporal bounds
- User can adjust sensitivity threshold (conservative / balanced / sensitive)
- "Why flagged?" button shows spectral comparison: flagged region vs. baseline noise floor
- No claims of paranormal detection — language: "statistically unusual pattern detected"

---

### 2.4 Audio Editor

| Feature | Category | Description |
|---------|----------|-------------|
| **Cut / Trim** | Basic | Selection-based with snap-to-zero-crossing |
| **Copy / Paste** | Basic | Clipboard with multiple slots |
| **Amplify / Normalize** | Level | dB adjustment, peak/RMS normalization |
| **Fade In/Out** | Level | Linear, logarithmic, S-curve |
| **Band-pass Filter** | Filter | Configurable low/high cutoff, order (2–8) |
| **High-pass / Low-pass** | Filter | Butterworth, Chebyshev options |
| **Notch Filter** | Filter | Remove specific frequencies (hum, interference) |
| **Reverb** | Effect | Room size, decay, wet/dry mix |
| **Echo / Delay** | Effect | Delay time, feedback, stereo spread |
| **Time Stretch** | Manipulation | 25%–400% without pitch change |
| **Pitch Shift** | Manipulation | ±24 semitones, formant preservation option |
| **Reverse** | Manipulation | Full or selection-based |
| **Spectral Repair** | AI-assisted | Remove clicks, pops, and isolated interference |
| **Voice Isolation** | AI-assisted | Separate speech from background using neural source separation |

**Editor UX features:**
- Non-destructive editing (undo stack, 100 levels)
- Real-time preview of effects before applying
- A/B comparison toggle
- Multi-track timeline (up to 4 tracks)

---

### 2.5 Preset Library

#### Signal Generation Presets

| Preset Name | Configuration |
|-------------|---------------|
| **Classic Ghost Box** | FM sweep (88–108 MHz sim), 150 ms dwell, white noise -35 dB underlay |
| **Deep Scan** | Brown noise + slow AM modulation (0.5 Hz), speech enhancement active |
| **Radio Sweep Fast** | FM sweep 50 ms dwell, high static, no underlay |
| **Pink Ambient** | Pink noise -20 dB, binaural 7 Hz theta overlay |
| **Estes Method** | White noise through reverb, pitch-shifted -3 semitones, real-time speech isolation |
| **Custom** | User-saved configurations (unlimited slots) |

#### AI Analysis Presets

| Preset Name | Configuration |
|-------------|---------------|
| **EVP Scanner** | Sensitivity: high, focus band: 200–4000 Hz, speech probability threshold: 0.6 |
| **Anomaly Finder** | Sensitivity: balanced, full spectrum, σ threshold: 2.5 |
| **Voice Isolator** | Speech enhancement max, noise reduction aggressive, highlight speech > 0.7 confidence |
| **Scientific Control** | Sensitivity: conservative, σ threshold: 3.5, full logging, no auto-enhancement |

#### Editing Presets

| Preset Name | Configuration |
|-------------|---------------|
| **Clean EVP** | Noise reduction → Band-pass (300–3000 Hz) → Normalize → Amplify +6 dB |
| **Enhance Whisper** | High-pass 200 Hz → Speech enhancement → Amplify +12 dB → Light reverb |
| **Forensic Clarity** | Noise profile subtraction → De-click → Normalize → No coloration |

---

### 2.6 Export System

| Format | Options |
|--------|---------|
| **WAV** | 16/24/32-bit, 44.1/48/96 kHz |
| **MP3** | 128/192/256/320 kbps, CBR/VBR |
| **FLAC** | Lossless compression, levels 0–8 |
| **OGG** | Quality 0–10 |

**Metadata & Annotations:**
- Session timestamp, duration, location (optional GPS)
- AI detection log: all flagged moments with confidence, classification, spectral data
- User notes per fragment (text + voice memo)
- Equipment profile (device model, microphone type)
- JSON sidecar file option (for external tool import)
- Chapter markers (for podcast-style exports)

---

## 3. Architecture & Technologies

### 3.1 System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         UI LAYER (Dart/Flutter)                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐   │
│  │Generator │ │ Monitor  │ │  Editor  │ │ Presets/Settings  │   │
│  │  Panel   │ │  Panel   │ │  Screen  │ │     Screen        │   │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────────┬─────────┘   │
│       │             │            │                 │              │
│  ┌────┴─────────────┴────────────┴─────────────────┴──────────┐  │
│  │              Platform Channel Bridge (FFI / MethodChannel)  │  │
│  └────────────────────────────────┬────────────────────────────┘  │
└───────────────────────────────────┼──────────────────────────────┘
                                    │
┌───────────────────────────────────┼──────────────────────────────┐
│                    NATIVE DSP LAYER (C++ / Rust)                  │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │   Signal     │  │   Audio      │  │    Audio Processing    │ │
│  │  Generator   │  │   Capture    │  │    Pipeline (DSP)      │ │
│  │  Engine      │  │   Engine     │  │    Filters/Effects     │ │
│  └──────┬───────┘  └──────┬───────┘  └───────────┬────────────┘ │
│         │                  │                      │              │
│  ┌──────┴──────────────────┴──────────────────────┴────────────┐ │
│  │                  Audio Bus / Ring Buffer                      │ │
│  │          (Lock-free, real-time safe, 256-sample blocks)      │ │
│  └──────────────────────────────┬──────────────────────────────┘ │
└─────────────────────────────────┼────────────────────────────────┘
                                  │
┌─────────────────────────────────┼────────────────────────────────┐
│                       AI INFERENCE LAYER                          │
│  ┌─────────────────┐  ┌──────────────────┐  ┌────────────────┐  │
│  │  ONNX Runtime   │  │  TensorFlow Lite │  │  Custom DSP    │  │
│  │  (AnomalyNet)   │  │  (SpeechProbe)   │  │  (NoiseProfiler│  │
│  └─────────────────┘  └──────────────────┘  └────────────────┘  │
│                                                                   │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │  Inference Scheduler (async, non-blocking, priority queue) │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
                                  │
┌─────────────────────────────────┼────────────────────────────────┐
│                       STORAGE LAYER                               │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────────────────┐   │
│  │  SQLite  │  │  File System │  │  Shared Preferences      │   │
│  │  (meta)  │  │  (audio/WAV) │  │  (settings/presets)      │   │
│  └──────────┘  └──────────────┘  └──────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

---

### 3.2 Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **UI Framework** | Flutter 3.x (Dart) | Cross-platform, 60fps rendering, custom canvas for visualizations, single codebase for iOS/Android |
| **DSP Engine** | Rust (via `flutter_rust_bridge`) | Memory safety, zero-cost abstractions, real-time audio safe (no GC), compiles to ARM/x86 |
| **Audio I/O** | Oboe (Android) / Core Audio (iOS) via Rust FFI | Lowest latency platform audio APIs |
| **AI Inference** | ONNX Runtime Mobile (primary) + TFLite (fallback) | Hardware acceleration (NNAPI/CoreML/GPU delegates), small model support |
| **Visualization** | Flutter Custom Painter + Impeller engine | GPU-accelerated spectrogram rendering at 60fps |
| **Storage** | SQLite (drift) + raw file I/O | Structured metadata + efficient binary audio storage |
| **Audio Encoding** | LAME (MP3), FLAC reference encoder, libvorbis (OGG) — compiled via Rust | Standard, well-tested codecs |
| **Testing** | Rust unit tests (DSP) + Flutter widget tests + integration tests | Full-stack coverage |

**Alternative consideration:** React Native with C++ TurboModules via JSI is viable but Flutter's custom rendering pipeline offers superior spectrogram performance without bridge overhead.

---

### 3.3 On-Device AI Integration

#### Model Training & Deployment Pipeline

```
Training (Cloud)                    Deployment (On-Device)
┌─────────────────┐                ┌─────────────────────┐
│ PyTorch/TF      │   Convert      │  ONNX Runtime       │
│ Full Model      │ ──────────►    │  Quantized INT8     │
│ (FP32, 50MB)    │   ONNX +       │  (2-5 MB each)      │
│                 │   Quantize     │                     │
└─────────────────┘                └─────────────────────┘
         │                                    │
         ▼                                    ▼
┌─────────────────┐                ┌─────────────────────┐
│ Training Data:  │                │  Inference:         │
│ • LibriSpeech   │                │  • 500ms frames     │
│ • ESC-50        │                │  • Overlap 50%      │
│ • Custom EVP    │                │  • Priority queue   │
│   recordings    │                │  • Background thread│
│ • Synthesized   │                │  • < 30ms latency   │
│   anomalies     │                └─────────────────────┘
└─────────────────┘
```

#### Key Design Decisions for On-Device AI

1. **No internet required for core AI features** — all models ship with the app binary (total ~15 MB for all models)
2. **Streaming inference** — models process 500ms overlapping frames in real-time, not whole-file batch
3. **Hardware acceleration** — NNAPI delegate on Android (Qualcomm Hexagon DSP, Mali GPU), CoreML delegate on iOS (Neural Engine)
4. **Graceful degradation** — if hardware acceleration unavailable, falls back to CPU with larger frame size (1000ms) to maintain real-time
5. **Model updates** — optional OTA model updates (user-initiated, not automatic) for improved accuracy

#### Anomaly Detection Approach

```
Audio Frame (500ms, 48kHz = 24000 samples)
    │
    ▼
┌────────────────────────────────┐
│  STFT (1024-point, 50% hop)   │
│  → 513 frequency bins × 47 frames │
└───────────────┬────────────────┘
                │
    ┌───────────┴───────────┐
    ▼                       ▼
┌──────────────┐    ┌──────────────┐
│ Noise Floor  │    │ AnomalyNet   │
│ Estimator    │    │ (1D CNN)     │
│ (running avg)│    │              │
└──────┬───────┘    └──────┬───────┘
       │                   │
       ▼                   ▼
┌──────────────────────────────────┐
│  Deviation Score = CNN_output ×  │
│  (frame_energy - noise_floor)    │
│  / noise_floor_std               │
└───────────────┬──────────────────┘
                │
                ▼
        score > threshold?
        ├── YES → Flag + Classify
        └── NO  → Continue
```

---

### 3.4 Libraries & SDKs

| Category | Library | Platform | Purpose |
|----------|---------|----------|---------|
| Audio I/O | Oboe | Android | Low-latency audio streams |
| Audio I/O | Core Audio / AVAudioEngine | iOS | System audio capture/playback |
| DSP | `dasp` (Rust crate) | Cross-platform | Signal generation, filters, FFT |
| DSP | `rustfft` | Cross-platform | High-performance FFT |
| DSP | `rubato` | Cross-platform | Sample rate conversion |
| AI | ONNX Runtime Mobile | Cross-platform | Primary inference engine |
| AI | TensorFlow Lite | Cross-platform | Fallback inference |
| AI | `tract` (Rust) | Cross-platform | Pure-Rust ONNX alternative (no C++ deps) |
| Encoding | `lame-sys` | Cross-platform | MP3 encoding |
| Encoding | `flac-sys` | Cross-platform | FLAC encoding |
| Visualization | Flutter CustomPainter | Cross-platform | Oscillogram, spectrogram |
| Visualization | `fl_chart` | Flutter | Supplementary charts |
| Storage | `drift` (SQLite) | Flutter | Metadata database |
| Bridge | `flutter_rust_bridge` | Cross-platform | Dart ↔ Rust FFI |
| Permissions | `permission_handler` | Flutter | Mic, storage access |
| Files | `path_provider` + `share_plus` | Flutter | File management, export sharing |

---

## 4. UI/UX Design

### 4.1 Design Language

**Theme:** Scientific instrument aesthetic — dark backgrounds (#0D1117), high-contrast data visualizations, monospace numerics, accent colors for functional meaning (not decoration).

**Color System:**

| Role | Color | Usage |
|------|-------|-------|
| Background | `#0D1117` | Primary surfaces |
| Surface | `#161B22` | Cards, panels |
| Surface Elevated | `#21262D` | Modals, active elements |
| Text Primary | `#E6EDF3` | Body text, labels |
| Text Secondary | `#7D8590` | Captions, inactive |
| Accent Primary | `#58A6FF` | Active controls, links |
| Signal Active | `#3FB950` | Recording, generation active |
| AI Detection | `#D29922` | AI-flagged regions |
| AI High Confidence | `#F85149` | High-confidence anomalies |
| Noise Floor | `#1F6FEB33` | Spectrogram baseline (translucent) |

---

### 4.2 Main Screen: "Generation + Recording" Mode

```
┌──────────────────────────────────────────────────────────┐
│  ≡  SpectrAI          ⏱ 00:03:42        ● REC    ⚙️     │  ← Status Bar
├──────────────────────────────────────────────────────────┤
│                                                          │
│  ┌─── SIGNAL GENERATOR ───────────────────────────────┐  │
│  │  [White ▼] [Pink ▼] [Sweep ▼] [Tone ▼]           │  │  ← Source tabs
│  │                                                    │  │
│  │  ████████████░░░░░░░░  Level: -22 dB              │  │  ← Output meter
│  │                                                    │  │
│  │  Amplitude ───●──────────────── -22 dB            │  │  ← Sliders
│  │  Bandwidth ──────────●──────── Full               │  │
│  │  [Layer +]                     [▶ START]          │  │  ← Controls
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌─── LIVE MONITOR ──────────────────────────────────┐  │
│  │  [Oscillogram] [Spectrogram] [Split]              │  │  ← View tabs
│  │                                                    │  │
│  │  ┌────────────────────────────────────────────┐   │  │
│  │  │ ░░░▓▓▓░░░░░▓▓▓▓▓▓░░░░░░░▓▓▓░░░░░░░░░░░░ │   │  │  ← Spectrogram
│  │  │ ░░▓▓▓▓░░░░▓▓▓▓▓▓▓▓░░░░░▓▓▓▓░░░░░░░░░░░░ │   │  │
│  │  │ ░▓▓▓▓▓░░░▓▓███████▓░░░░▓▓▓▓▓░░░░░░░░░░░ │   │  │
│  │  │ ▓▓▓▓▓▓░░▓▓█████████▓░░▓▓▓▓▓▓░░░░░░░░░░░ │   │  │
│  │  │ ▓▓▓▓▓▓▓▓▓██[AI: 0.84]██▓▓▓▓▓▓▓░░░░░░░░░ │   │  │  ← AI overlay
│  │  │           ▲ FLAGGED                         │   │  │
│  │  └────────────────────────────────────────────┘   │  │
│  │                                                    │  │
│  │  AI: 3 detections | Sensitivity: ●●●○○            │  │  ← AI status
│  └────────────────────────────────────────────────────┘  │
│                                                          │
├──────────────────────────────────────────────────────────┤
│  [⏺ Record] [⏸ Pause] [📋 Markers: 3] [🔍 AI Log]     │  ← Action Bar
└──────────────────────────────────────────────────────────┘
```

**Interaction details:**
- Generator and Monitor panels are resizable (drag divider)
- Landscape mode: side-by-side layout (generator left, monitor right)
- Portrait mode: stacked layout (generator top, monitor bottom)
- Pinch-to-zoom on spectrogram (time and frequency axes)
- Tap AI-flagged region → pop-up with classification, confidence, "Open in Editor" button

---

### 4.3 Spectrogram & Oscillogram Visualization

**Spectrogram rendering:**
- Real-time scrolling (newest data on right)
- FFT size: user-selectable (512 / 1024 / 2048 / 4096)
- Color maps: Viridis (default), Magma, Inferno, Plasma, Grayscale
- AI overlay layer: semi-transparent colored rectangles over flagged time-frequency regions
  - Orange border + fill (20% opacity) for moderate confidence (0.5–0.75)
  - Red border + fill (30% opacity) for high confidence (>0.75)
- Frequency axis labels (Hz/kHz)
- Time axis labels (relative to session start)

**Oscillogram rendering:**
- Waveform with fill (top half: accent blue, bottom half: mirrored)
- RMS envelope overlay (thicker line)
- Zero-crossing markers (optional)
- AI event markers: vertical dashed lines with classification icon

---

### 4.4 Presets & Quick Actions Panel

```
┌──────────────────────────────────────────┐
│  QUICK START                    [Edit ✏️] │
├──────────────────────────────────────────┤
│                                          │
│  ┌────────┐  ┌────────┐  ┌────────┐    │
│  │ 👻     │  │  📡   │  │  🔬   │    │
│  │ Ghost  │  │ Radio  │  │ Sci.   │    │
│  │ Hunt   │  │ Scan   │  │Control │    │
│  │        │  │        │  │        │    │
│  │ 1-tap  │  │ 1-tap  │  │ 1-tap  │    │
│  └────────┘  └────────┘  └────────┘    │
│                                          │
│  ┌────────┐  ┌────────┐  ┌────────┐    │
│  │  🎤   │  │  🎵   │  │  ➕   │    │
│  │ Voice  │  │ Music  │  │ New    │    │
│  │ Clean  │  │ Edit   │  │Preset  │    │
│  └────────┘  └────────┘  └────────┘    │
│                                          │
└──────────────────────────────────────────┘
```

**One-tap behavior:** Selecting a quick-start preset:
1. Configures signal generator (type, levels, modulations)
2. Sets AI sensitivity profile
3. Enables recording
4. Starts generation + capture in one action
5. User sees immediate transition to Live Monitor with active spectrogram

---

### 4.5 Editor Screen

```
┌──────────────────────────────────────────────────────────┐
│  ← Back    Editor: Session_2024-01-15_03    [Export ↗]   │
├──────────────────────────────────────────────────────────┤
│                                                          │
│  ┌─── TIMELINE ──────────────────────────────────────┐  │
│  │  0:00    0:30    1:00    1:30    2:00    2:30     │  │
│  │  ├────────┼───▲───┼───▲───┼────────┼───▲──┤      │  │
│  │  │████████│███│███│███│███│████████│███│███│      │  │  ← Waveform
│  │  │████████│███│███│███│███│████████│███│███│      │  │
│  │  ├────────┼───┼───┼───┼───┼────────┼───┼───┤      │  │
│  │           △       △                    △          │  │  ← AI markers
│  │         [0.72]  [0.84]              [0.91]        │  │  ← Confidence
│  │                                                    │  │
│  │  ◄ ──────────[████████]────────────── ►           │  │  ← Selection
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌─── DETAIL VIEW ───────────────────────────────────┐  │
│  │  Selected: 1:02.340 → 1:03.540 (1.2s)            │  │
│  │  Class: voice_like | Confidence: 0.84             │  │
│  │  ┌──────────────────────────────────────────┐     │  │
│  │  │ [Zoomed spectrogram of selection]         │     │  │
│  │  └──────────────────────────────────────────┘     │  │
│  │  [▶ Play] [▶ Play Enhanced] [📝 Add Note]        │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌─── EFFECTS ───────────────────────────────────────┐  │
│  │  [Cut] [Amp] [Filter] [Noise⬇] [Enhance] [More▼] │  │
│  │                                                    │  │
│  │  Band-Pass Filter                                 │  │
│  │  Low:  300 Hz  ───●───────────────                │  │
│  │  High: 3000 Hz ─────────────●─────                │  │
│  │  Order: [2] [4●] [6] [8]                         │  │
│  │                                                    │  │
│  │  [Preview] [Apply to Selection] [Apply to All]    │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
├──────────────────────────────────────────────────────────┤
│  [Undo ↩] [Redo ↪]          [A/B Compare]    [Save 💾] │
└──────────────────────────────────────────────────────────┘
```

**Key interactions:**
- Tap AI marker → auto-selects flagged region + shows detail view
- Drag on timeline → manual selection
- Pinch horizontally → zoom timeline
- Double-tap → zoom to fit selection
- Effects apply only to selection (non-destructive until "Apply")
- "Play Enhanced" applies current effect chain temporarily for preview

---

### 4.6 Navigation Architecture

```
┌─────────────────────────────────────────────┐
│              Bottom Navigation               │
├─────────┬─────────┬─────────┬──────────────┤
│  🎛️    │  📂    │  🔬    │     ⚙️       │
│ Studio  │ Library │ Analyze │   Settings   │
└─────────┴─────────┴─────────┴──────────────┘
```

| Tab | Content |
|-----|---------|
| **Studio** | Generator + Monitor + Record (main screen) |
| **Library** | All recordings, sorted by date, searchable, filterable by AI flags |
| **Analyze** | Batch AI processing, comparative view, statistics |
| **Settings** | Audio config, AI sensitivity, presets management, export defaults, privacy |

---

## 5. Security & Privacy

### 5.1 Core Privacy Architecture

| Principle | Implementation |
|-----------|---------------|
| **Local-first processing** | All AI inference, DSP, and editing runs on-device. No audio data leaves the device by default. |
| **No telemetry on audio content** | Usage analytics (crash reports, feature usage counts) never include audio data or AI detection results. |
| **Explicit consent for cloud** | "Cloud Analysis" (future feature) requires: opt-in toggle + per-session confirmation + visual indicator during upload. |
| **Data sovereignty** | All recordings stored in app-private sandbox. No third-party SDK has access to audio files. |
| **Transparent permissions** | Each permission request includes a plain-language explanation of why and what. |

### 5.2 Permission Model

| Permission | When Requested | Explanation Shown |
|------------|---------------|-------------------|
| Microphone | First time user taps "Record" or selects a preset with mic | "SpectrAI needs microphone access to capture audio for analysis. Audio is processed and stored only on your device." |
| Storage (legacy Android) | First export or import | "Storage access is needed to save your exported audio files where you can access them." |
| Location (optional) | User enables "Attach location to session" in settings | "Location is saved in session metadata only. It is never transmitted. Disable anytime in Settings." |
| Notifications | After first completed session | "Get notified when batch AI analysis completes in the background." |

### 5.3 Data Handling

```
┌─────────────────────────────────────────┐
│          DATA FLOW GUARANTEE            │
│                                         │
│  Microphone → App Sandbox → Local Only  │
│       │                                 │
│       ▼                                 │
│  [Processing: on-device DSP + AI]       │
│       │                                 │
│       ▼                                 │
│  [Storage: app-private directory]       │
│       │                                 │
│       ▼                                 │
│  [Export: user-initiated only]          │
│  → User's chosen directory              │
│  → Share sheet (user picks destination) │
│                                         │
│  ╳ No server upload                     │
│  ╳ No cloud sync                        │
│  ╳ No third-party audio SDK access      │
└─────────────────────────────────────────┘
```

### 5.4 Security Measures

- Audio files encrypted at rest (AES-256, key in device Keystore/Keychain)
- No audio data in crash reports or logs
- Session metadata sanitized before any analytics
- "Wipe All Data" option in settings (irreversible, with confirmation)
- No social features, no account system in MVP (no attack surface)

---

## 6. Metrics & Testing

### 6.1 Key Quality Metrics

| Metric | Target | Measurement Method |
|--------|--------|-------------------|
| **Audio I/O latency** | < 20 ms (round-trip) | Automated loopback test with impulse detection |
| **AI inference latency** | < 30 ms per 500 ms frame | Profiled on target devices (P95) |
| **End-to-end detection latency** | < 100 ms from audio event to UI highlight | Instrumented test with known signal injection |
| **Spectrogram render FPS** | ≥ 55 fps sustained | GPU profiler, 5-minute stress test |
| **Speech detection recall** | > 85% on LibriSpeech test set (SNR -5 to +5 dB) | Automated test suite with ground truth |
| **Speech detection precision** | > 80% (false positive rate < 20%) | Same test suite |
| **Anomaly detection** | > 80% recall on synthetic anomaly dataset | Custom test set: known signals embedded in noise |
| **Battery consumption** | < 8% per hour (active recording + AI) | Device lab measurement, screen brightness controlled |
| **Crash-free rate** | > 99.5% | Firebase Crashlytics |
| **Long session stability** | No degradation over 4-hour session | Automated soak test: memory, CPU, file size |
| **Cold start time** | < 2 seconds to interactive | Automated measurement on target devices |

### 6.2 Testing Strategy

| Level | Scope | Tools |
|-------|-------|-------|
| **Unit (DSP)** | Signal generation accuracy, filter responses, FFT correctness | Rust `#[test]`, property-based testing (`proptest`) |
| **Unit (AI)** | Model output validation, quantization accuracy | Python test suite, ONNX Runtime validation |
| **Integration** | Audio pipeline end-to-end (generate → capture → process → detect) | Custom test harness with synthetic audio |
| **UI** | Widget rendering, navigation, state management | Flutter widget tests, golden tests |
| **E2E** | Full user scenarios (preset → record → detect → edit → export) | Flutter integration tests on device farm |
| **Performance** | Latency, FPS, battery, memory | Automated profiling on Firebase Test Lab |
| **Stress** | Long recordings (4h+), rapid preset switching, edge cases | Automated soak tests |

### 6.3 A/B Test Plan

| Test | Hypothesis | Variants | Success Metric |
|------|-----------|----------|----------------|
| **Preset card layout** | Grid (current) vs. horizontal carousel — carousel increases preset engagement | A: 2×3 grid, B: horizontal scroll | Preset activation rate (+15%) |
| **AI sensitivity default** | "Balanced" vs. "Sensitive" as default — sensitive creates more engagement but may frustrate | A: balanced (σ=2.5), B: sensitive (σ=2.0) | Session duration, AI log views, user override rate |
| **Spectrogram color map** | Viridis vs. Magma — which leads to more user interactions with flagged regions | A: viridis, B: magma | Tap-on-flag rate |
| **Onboarding flow** | Skip tutorial vs. guided first session | A: skip option prominent, B: guided flow default | 7-day retention |
| **Editor entry point** | Tap flag → full editor vs. tap flag → mini player with "Edit" button | A: direct to editor, B: mini preview first | Edit completion rate |

---

## 7. Risks & Limitations

### 7.1 AI False Positives

| Risk | Impact | Mitigation |
|------|--------|------------|
| **High false positive rate** | User frustration, loss of trust in AI | 1. Confidence threshold tunable (default: balanced). 2. "Why flagged?" explanation for every detection. 3. Onboarding clearly states: "AI finds statistical patterns, not paranormal evidence." 4. User can rate detections (thumbs up/down) for future model improvement. |
| **User misinterpretation** | Treating AI flags as "proof" of paranormal | 1. Neutral language throughout ("unusual pattern" not "voice detected"). 2. Confidence percentages always visible. 3. In-app FAQ: "What does an AI detection mean?" 4. Comparison feature shows similar patterns from known mundane sources. |
| **Pareidolia amplification** | Users hear "words" in enhanced noise | 1. Always provide unprocessed original alongside enhanced version. 2. A/B toggle between raw and processed. 3. Note: "Audio pattern recognition is subjective. Enhanced audio may contain artifacts of the enhancement process itself." |

### 7.2 Performance on Low-End Devices

| Constraint | Detection | Adaptation |
|------------|-----------|------------|
| **Slow CPU (no NNAPI/CoreML)** | Benchmark on first launch | Increase AI frame size (1000ms), reduce spectrogram FPS (30fps), disable real-time AI (post-session only) |
| **Low RAM (< 3 GB)** | System memory monitoring | Limit recording buffer (5 min pre-buffer → 30 sec), reduce FFT size, compress cached spectrograms |
| **Slow storage** | Write speed benchmark | Buffer more aggressively in RAM, write in larger chunks, offer lower sample rate (22.05 kHz) |
| **Old GPU** | Impeller fallback detection | Simplified spectrogram (lower resolution), disable AI overlay animations |

**Adaptive quality tiers:**

| Tier | Devices | Spectrogram | AI Mode | Max Session |
|------|---------|-------------|---------|-------------|
| **High** | Flagship (2022+) | 4096 FFT, 60fps, full overlay | Real-time, all models | Unlimited |
| **Medium** | Mid-range (2020+) | 2048 FFT, 45fps, simplified overlay | Real-time, SpeechProbe only, others post-session | 2 hours |
| **Low** | Budget / older | 1024 FFT, 30fps, no overlay | Post-session analysis only | 1 hour |

### 7.3 Other Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| **App store rejection (paranormal claims)** | Medium | High | Scientific framing, no paranormal claims in listing, emphasis on audio analysis tool |
| **Microphone conflict with other apps** | Low | Medium | Graceful handling, clear error messages, detect and warn |
| **Large file sizes (long sessions)** | High | Medium | Streaming write (no full-file buffer), compression options, storage usage indicator |
| **Model accuracy drift across devices** | Low | Low | Quantization-aware training, validation across chipsets in CI |
| **Legal concerns (recording laws)** | Medium | High | Disclaimer on first use, no stealth recording features, visible recording indicator always |

---

## 8. Minimum Viable Product (MVP)

### 8.1 MVP Scope Definition

```
┌─────────────────────────────────────────────────────────┐
│                    MVP FEATURE SET                        │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ✅ INCLUDED                    ❌ POST-MVP             │
│                                                         │
│  Signal Generator:              Multi-track editor      │
│  • White noise                  Batch analysis          │
│  • Pink noise                   Cloud analysis          │
│  • Radio scan simulation        Binaural beats          │
│  • Basic tone generator         Custom modulations      │
│                                 Comparative view        │
│  Recording:                     A/B testing framework   │
│  • Microphone capture           Social/sharing          │
│  • Combined gen+mic recording   Advanced export (FLAC)  │
│  • Session markers (manual)     Model OTA updates       │
│                                 Landscape mode          │
│  Visualization:                 Multi-device sync       │
│  • Spectrogram (real-time)                             │
│  • Oscillogram                                         │
│  • Level meters                                        │
│                                                         │
│  AI (on-device):                                       │
│  • Speech probability scoring                          │
│  • Basic anomaly detection                             │
│  • Confidence display                                  │
│  • AI markers on timeline                              │
│                                                         │
│  Editor (basic):                                       │
│  • Cut / Trim                                          │
│  • Amplify / Normalize                                 │
│  • Band-pass filter                                    │
│  • AI noise reduction                                  │
│  • Undo (10 levels)                                    │
│                                                         │
│  Export:                                               │
│  • MP3 (320 kbps)                                     │
│  • WAV (16-bit 44.1kHz)                               │
│  • Session metadata (JSON)                             │
│                                                         │
│  Presets:                                              │
│  • 3 built-in (Ghost Hunt,                            │
│    Radio Scan, Clean Record)                           │
│  • 1 custom slot                                      │
│                                                         │
│  Platforms:                                            │
│  • Android (API 26+)                                  │
│  • iOS (15.0+)                                        │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

### 8.2 MVP Development Timeline (Estimated)

| Sprint | Duration | Deliverables |
|--------|----------|-------------|
| 1 | 2 weeks | Project setup, audio I/O (Rust+Oboe/CoreAudio), basic signal generator (white/pink noise), microphone capture |
| 2 | 2 weeks | Real-time spectrogram rendering, oscillogram, level meters, recording to file |
| 3 | 2 weeks | Radio scan simulation, combined recording (gen+mic), session management |
| 4 | 2 weeks | AI model integration (ONNX), speech probability scoring, anomaly detection, visual markers |
| 5 | 2 weeks | Basic editor (cut, amplify, band-pass, noise reduction), timeline with AI markers |
| 6 | 2 weeks | Export (MP3/WAV), presets, settings, permission flows, polish |
| 7 | 1 week | Testing, performance optimization, bug fixes, store preparation |

**Total estimated MVP:** ~13 weeks (3.25 months) with a team of 3-4 engineers.

### 8.3 MVP Success Criteria

| Metric | Target |
|--------|--------|
| Cold start to recording | < 5 seconds (including preset selection) |
| Session recording stability | 30+ minutes without crash |
| AI detection on known test signals | > 75% recall |
| Export success rate | > 99% |
| User completes full flow (record → detect → edit → export) | > 60% of sessions |

---

## 9. Tone & Style Guidelines

### 9.1 Interface Language

| Context | ✅ Use | ❌ Avoid |
|---------|--------|----------|
| AI detection notification | "Unusual audio pattern detected (confidence: 0.82)" | "Ghost voice found!" |
| Session start | "Recording session active. AI analysis running." | "Scanning for spirits..." |
| No detections | "No statistically significant patterns found in this segment." | "No ghosts detected." |
| High-confidence flag | "High-confidence anomaly: possible speech-like pattern at 1:23.4" | "EVP captured at 1:23!" |
| Sensitivity setting | "Detection sensitivity: Higher values flag more patterns (including potential false positives)" | "Spirit sensitivity: How hard should we listen for ghosts?" |
| Export note | "Session analysis: 4 flagged patterns (2 high confidence, 2 moderate)" | "4 paranormal events recorded" |

### 9.2 Visual Style

- **Dark theme** (OLED-optimized #0D1117 base) — reduces eye strain in low-light environments (common use case)
- **Monospace numerics** (for timers, frequencies, confidence scores) — precision aesthetic
- **Minimal iconography** — functional, not decorative; icons serve as labels not illustration
- **Data-dense but organized** — every pixel conveys information; no empty decorative space
- **Color = meaning** — green (active/safe), amber (AI flag), red (high priority/recording), blue (interactive element)
- **No mystical imagery** — no ghosts, skulls, or paranormal iconography in the UI (save for preset icons which use subtle, abstract representations)
- **Subtle animations** — spectrogram scroll, detection highlight pulse (1s fade-in/out), recording indicator blink

### 9.3 Onboarding Tone

**First launch message:**
> "SpectrAI is an advanced audio analysis tool. It generates configurable signals, captures audio, and uses machine learning to identify statistically unusual patterns in real time.
>
> The AI highlights patterns that deviate from the expected noise floor. These may be interesting artifacts worth investigating — or normal audio phenomena. The tool helps you find, isolate, and analyze them. Interpretation is yours."

---

## 10. Detailed User Scenario Walkthroughs

### Scenario A: "Evening Investigation Session"

**User:** Intermediate researcher, familiar with EVP concepts, moderate technical skill.

**Step-by-step:**

| Step | User Action | System Processing | Screen State |
|------|-------------|-------------------|--------------|
| 1 | Opens app, taps "Ghost Hunt" preset on home screen | Loads preset config: white noise -25 dB + FM sweep (100ms dwell) + AI sensitivity "high" + mic recording enabled | Quick transition animation, status shows "Preset: Ghost Hunt loaded" |
| 2 | Taps green "▶ START" button | Simultaneously: starts noise generation → opens audio input stream → begins AI analysis pipeline → starts writing to temp WAV file | Screen transitions to Live Monitor. Spectrogram begins scrolling. Green "REC" indicator pulses. Generator meters show active output. Timer starts counting. |
| 3 | Places phone in room, waits | AI processes 500ms frames continuously. NoiseProfiler calibrates during first 30s (calibration indicator shown). After calibration, AnomalyNet and SpeechProbe activate. | Spectrogram shows noise floor in blue-green. "AI Calibrating..." label for 30s, then "AI Active ✓". Detection counter: 0. |
| 4 | At 2:47, AI flags a segment | Frame at 2:45-2:48 shows energy spike in 400-2000 Hz band. SpeechProbe scores 0.71. AnomalyNet deviation: 3.1σ. Combined score exceeds threshold. | Amber rectangle appears on spectrogram at 2:45-2:48. Subtle pulse animation. Detection counter: 1. Haptic buzz (if enabled). Small toast: "Pattern detected (0.71)" |
| 5 | User notices flag, continues recording | Subsequent frames return to baseline. Two more flags at 5:12 (0.63 confidence) and 8:41 (0.88 confidence). | Three amber markers on scrolling timeline. Counter: 3. |
| 6 | At 10:00, taps "⏹ STOP" | Recording stops. File finalized. AI runs final pass on last buffer. Session saved to library. | "Session saved. Duration: 10:00. AI detections: 3." Prompt: "Open in Editor?" |
| 7 | Taps "Open in Editor" | Loads full waveform. AI markers positioned on timeline. | Editor screen with full 10-minute waveform, three triangle markers visible (amber at 2:47, 5:12; red at 8:41 for high confidence). |
| 8 | Taps red marker at 8:41 | Auto-selects 8:39–8:43 (flagged region ±2s context). Loads detail view. | Zoomed spectrogram of selection. Classification: "voice_like". Confidence: 0.88. Play buttons visible. |
| 9 | Taps "▶ Play" then "▶ Play Enhanced" | Raw playback first. Enhanced: applies noise reduction + band-pass (300-3000 Hz) + amplify +6 dB in real-time preview. | Audio plays through speakers. "Enhanced" version noticeably clearer. Waveform highlights currently-playing position. |
| 10 | Taps "Apply Enhancement" → "Export Selection" | Applies filter chain to selection. Opens export dialog. | Export options: MP3/WAV, quality selector, metadata fields (pre-filled with session info + AI data). |
| 11 | Selects WAV, adds note: "8:41 mark, possible syllable, high confidence", taps Export | Writes WAV + JSON sidecar with full metadata. | "Exported: Session_2024-01-15_8m41s.wav" + share sheet option. |

---

### Scenario B: "Controlled Baseline Test"

**User:** Skeptical researcher establishing false-positive baselines.

**Step-by-step:**

| Step | User Action | System Processing | Screen State |
|------|-------------|-------------------|--------------|
| 1 | Goes to Settings → enables "Scientific Mode" | Enables: full logging, no auto-enhancement, conservative threshold (σ=3.5), detailed JSON export with raw AI scores. Disables: haptic on detection, toast notifications (to avoid observer bias). | Settings confirmed. Badge on Studio tab: "🔬 Scientific Mode" |
| 2 | Returns to Studio, manually configures: White noise only, -20 dB, NO microphone (generator output only) | Pure synthetic signal — no environmental input. Any AI detection = false positive by definition. | Generator panel: White noise active. Monitor: spectrogram shows uniform noise floor. Mic indicator: OFF. |
| 3 | Starts 30-minute recording session | AI processes pure white noise. Logs every frame's scores (even sub-threshold). | Timer runs. Spectrogram uniform. Occasionally, random noise concentration may approach threshold. |
| 4 | After 30 minutes, stops recording | Session saved. Full frame-by-frame AI score log saved to JSON. | "Session complete. Detections: 2 (both < 0.55 confidence)." |
| 5 | Opens Analyze tab → "False Positive Report" | Generates statistics: detection rate per minute, confidence distribution histogram, frequency band distribution of flags. | Report view: "2 detections in 30 minutes = 0.067/min. Max confidence: 0.54. Distribution: normal (p=0.82)." |
| 6 | Exports full JSON log for external analysis | Writes comprehensive file with every frame's AI scores. | File exported: "baseline_whitenoise_30min_2024-01-15.json" (contains 3600 frame records). |

**Purpose:** This establishes the false-positive rate for the current AI model + sensitivity setting, enabling the user to set expectations for real sessions.

---

### Scenario C: "Quick Field Capture with Post-Session Analysis"

**User:** Novice user at a reportedly haunted location, limited time.

**Step-by-step:**

| Step | User Action | System Processing | Screen State |
|------|-------------|-------------------|--------------|
| 1 | Opens app → taps "Quick Record" (mic only, no generator, AI active) | Minimal config: 48kHz mic recording, AI analysis, no signal generation. | Simplified view: just spectrogram + record button + timer. No generator panel. |
| 2 | Taps record, holds phone at arm's length, slowly walks through location for 15 minutes | Continuous capture. AI processes ambient audio. Environmental sounds (footsteps, HVAC, distant traffic) characterized and baselined. | Spectrogram scrolls with typical ambient signatures. AI learns environment in first 30s. Occasional low-confidence flags from transient sounds (door creaks, etc.). |
| 3 | Stops recording. | Session saved. AI has flagged 7 moments. | "Session saved. 7 potential patterns detected. Tap to review." |
| 4 | Opens session → views AI summary | Summary generated: 7 flags, sorted by confidence. Top 3 highlighted. Classifications shown. | List view: "1. 0:34 (0.91, voice_like) 2. 7:12 (0.78, tonal_artifact) 3. 11:45 (0.73, voice_like) ... 4-7: < 0.65 confidence" |
| 5 | Taps #1 (0:34, highest confidence) | Loads fragment with context. Auto-applies light noise reduction for preview. | Spectrogram zoomed to 0:32-0:36. Clear energy concentration in 500-2500 Hz. Play button available. "Note: This fragment shows energy in typical speech frequency range." |
| 6 | Listens, decides it's interesting, taps "Quick Export" | Exports the 4-second fragment as MP3 with AI metadata. | "Exported. Fragment_0m34s_voice_like_0.91.mp3" |
| 7 | Reviews remaining flags, dismisses 4-7 as environmental (footsteps, door), marks #2 and #3 for later editing | User feedback stored. In future versions, this improves personalized model. | Flags #4-7 marked "dismissed". #2, #3 marked "review later" with star icon. |

---

## 11. First Sprint Technical Tasks

### Sprint 1: Foundation (2 weeks)

| # | Task | Priority | Estimated Effort | Acceptance Criteria |
|---|------|----------|-----------------|---------------------|
| 1 | **Set up cross-platform project architecture** — Flutter project with Rust FFI bridge (`flutter_rust_bridge`), CI/CD pipeline (GitHub Actions), target Android API 26+ and iOS 15+ | P0 | 3 days | `flutter run` succeeds on both platforms with Rust library loaded. CI builds green. |
| 2 | **Implement real-time audio output (signal generator core)** — Rust DSP module: white noise + pink noise generators with amplitude control, output to platform audio (Oboe/CoreAudio), lock-free ring buffer architecture | P0 | 4 days | White and pink noise play through speakers at configurable amplitude. Latency < 20ms. No glitches in 10-minute stress test. |
| 3 | **Implement microphone capture pipeline** — Platform audio input → Rust ring buffer → WAV file writer. 48kHz/16-bit mono. Permission flow with explanation dialogs. | P0 | 3 days | Microphone records to WAV file. Playback confirms quality. Works with/without generator simultaneously. |
| 4 | **Build real-time spectrogram renderer** — Flutter CustomPainter consuming FFT data from Rust (via shared memory or stream). STFT with 1024-point FFT, Hann window. Scrolling display at 30+ fps. | P0 | 4 days | Live spectrogram displays during recording. Known test tone (1kHz) shows clear horizontal line at correct frequency. FPS > 30 on mid-range device. |
| 5 | **Integrate ONNX Runtime and deploy SpeechProbe model** — ONNX Runtime Mobile setup for both platforms. Load pre-trained speech probability model. Process audio frames in background isolate/thread. Return scores to UI. | P1 | 3 days | Model loads in < 500ms. Processes 500ms frames in < 30ms. Returns valid probability scores (verified with test audio containing known speech). |
| 6 | **Design and implement main screen UI shell** — Studio tab with generator panel (noise type selector, amplitude slider, start/stop) and monitor panel (spectrogram view, level meters, record button, timer). Dark theme. | P1 | 3 days | UI renders correctly on both platforms. All controls wired to Rust backend. Responsive layout (portrait). |
| 7 | **Implement session management and file storage** — SQLite database for session metadata (start time, duration, settings, AI detection count). File system management for WAV recordings. Library list view with basic sorting. | P1 | 2 days | Sessions persist across app restarts. Library shows all recordings with metadata. Delete works. Storage usage displayed. |

**Sprint 1 Definition of Done:**
- User can open app → select white/pink noise → start generation → see live spectrogram → record microphone + generator → stop → see session in library → play back recording
- AI model loaded and producing scores (not yet visualized as markers — that's Sprint 2)
- All on real devices (not just simulator)

---

## Appendix: Technology Decision Records

### TDR-001: Flutter over React Native

**Decision:** Flutter for UI layer.
**Rationale:** CustomPainter + Impeller engine provides GPU-accelerated canvas rendering critical for 60fps spectrogram. React Native's bridge architecture adds latency for high-frequency data updates (FFT frames at 60Hz). Flutter's Dart isolates handle background processing without JS thread contention.

### TDR-002: Rust over C++ for DSP

**Decision:** Rust for native DSP layer.
**Rationale:** Memory safety without GC (critical for real-time audio). `flutter_rust_bridge` provides ergonomic FFI. Cargo ecosystem includes battle-tested audio crates (`dasp`, `rustfft`). Cross-compilation to ARM/x86 well-supported. Developer productivity higher than C++ with equivalent performance.

### TDR-003: ONNX Runtime over TFLite (primary)

**Decision:** ONNX Runtime Mobile as primary inference engine.
**Rationale:** Supports CoreML and NNAPI delegates (same hardware acceleration as TFLite). Model conversion from PyTorch is direct (no intermediate step). Quantization tooling is mature. Runtime size (~5MB) acceptable for audio app. TFLite retained as fallback for edge cases where ONNX delegate fails.

### TDR-004: On-device over cloud AI

**Decision:** All AI processing on-device for MVP.
**Rationale:** Privacy-first architecture (audio is sensitive data). Eliminates latency (real-time detection impossible with network round-trip). No ongoing server costs. Works offline (field locations often have poor connectivity). Model sizes (2-5MB each, ~15MB total) are acceptable for mobile download.

---

*Document version: 1.0*
*Last updated: 2025*
*Status: Draft for review*
