# Architecture

The high-level blueprint for **pianoman**. Update it **in the same change** whenever you alter the system's shape: a new component, audio/AI pipeline, data source, API endpoint, or architectural decision. Implementation detail belongs in code and `README.md`.

## Vision

A personal guitar tab registry, interactive practice lab, and recording studio built with a Python audio/AI/MIDI backend (`FastAPI` + `NumPy` + `SciPy` + `mido` + `yt-dlp` + `google-genai`, managed by `uv`) and a reactive `React` + `TypeScript` + `Vite` frontend styled in **Tempus — Neon Notebook** (light) and **Catppuccin Macchiato** (dark).

## Components

| Component | Status | Lives in | Role |
|---|---|---|---|
| Music theory & voicings | ✅ built | `backend/app/registry/music_theory.py` | Tuning presets (`Standard`, `Drop D`, `Half-Step Down`, `DADGAD`, `Open G`, `Open D`), MIDI pitch + capo conversion, and 50+ chord voicing dictionary |
| Tab parser & compiler | ✅ built | `backend/app/registry/tab_parser.py` | Parses 6-string ASCII tab blocks (two-digit frets, `x` mutes, `h`/`p`/`/`/`\`/`b`/`~` techniques, multi-block wraps) into beat-timed `TabEvent`s; extracts ChordPro/chord progressions and builds starter skeleton tabs |
| File-backed registry store | ✅ built | `backend/app/registry/store.py`, `backend/app/registry/seeds.py`, `library/songs/` | Persists git-friendly `song.json` dossiers per song ID with strict slug validation and 4 musical seed guitar studies on first boot |
| Local audio DSP | ✅ built | `backend/app/audio/dsp.py` | `ffmpeg` PCM decoding + `NumPy`/`SciPy` waveform peaks (120 bars), STFT spectral-flux autocorrelation BPM, Krumhansl-Schmuckler key estimation, windowed chord progression detection, and 44.1 kHz WAV transcoding |
| Gemini audio analyzer | ✅ built | `backend/app/audio/gemini_analyzer.py` | Optional Google Gemini native audio transcription (`google-genai`, `gemini-2.5-flash`) drafting sections, chords, tuning, capo, and 6-string ASCII tabs with clean skip/fallback when `GEMINI_API_KEY` is unset |
| Ingest & research pipeline | ✅ built | `backend/app/ingest/pipeline.py`, `backend/app/ingest/research.py` | Detects YouTube/Spotify/Instagram URLs, fetches oEmbed + MusicBrainz metadata, extracts audio via `yt-dlp` when available, runs DSP + Gemini, and generates Ultimate Guitar / Songsterr / YouTube research links |
| MIDI & GarageBand exporter | ✅ built | `backend/app/studio/exporter.py` | Generates 4-track Type 1 `.mid` files (`Tempo/Markers`, `Guitar Tab`, `Chord Guide`, `Click Track`) via `mido`, bundles 44.1 kHz `.wav` takes + `SESSION_NOTES.txt`, and launches GarageBand or Finder on macOS |
| FastAPI service | ✅ built | `backend/app/main.py`, `backend/app/models.py` | REST API for health/capabilities, tunings, song CRUD, URL & audio ingest, re-analysis, tab parsing, take upload/delete, media serving, architecture introspection, and MIDI/GarageBand export |
| Living architecture inspector | ✅ built | `backend/app/architecture.py`, `frontend/src/components/ArchitectureView.tsx` | Hidden `00 Blueprint` view (`pianoman●` click, `Shift+?`, or `#architecture`) rendering a live Tempus-styled SVG backend map from `app.routes`, runtime probes, and `docs/ARCHITECTURE.md` |
| Web Audio & pitch engines | ✅ built | `frontend/src/audio/guitarSynth.ts`, `frontend/src/audio/pitchDetector.ts` | Pure Web Audio Karplus-Strong plucked string synthesizer + metronome clicks, and YIN-style normalized autocorrelation chromatic tuner |
| Web frontend | ✅ built | `frontend/src/` | React 18 + TypeScript + Vite 6 SPA: `01 Registry` (`RegistryView`, `IngestPanel`), `02 Practice Lab` (`PracticeLabView`, `FretboardSvg`, `ChordDiagram`, `ChromaticTuner`), `03 Studio` (`StudioView`), plus `HeaderBar` |
| Design system | ✅ adopted | `docs/DESIGN.md`, `frontend/src/styles/index.css`, `frontend/index.html` | Semantic CSS tokens for Tempus — Neon Notebook (light) and Catppuccin Macchiato (dark), FOUC-free `<head>` theme init, container queries, sticky mobile song rail, and Pointer Events SVGs |
| Repo tooling | ✅ built | `mise.toml`, `start.sh` | Task runner (`mise run setup|dev|test|build|check|design:lint`) and dual-server dev launcher |

## Data flow

```
INGEST & AI TAB PIPELINE
  URL (YouTube / Spotify / Instagram) or Audio Upload (.mp3/.wav/.m4a)
         │
         ├──▶ research.py: oEmbed + MusicBrainz metadata + UG/Songsterr/YT search links
         ├──▶ yt_dlp + ffmpeg ─(source.mp3)─▶ library/media/<song_id>/source.mp3
         ├──▶ dsp.py: 120-bar peaks, BPM, Krumhansl key, chord candidates
         └──▶ gemini_analyzer.py (if GEMINI_API_KEY set) ─▶ structured sections + ASCII tab
                                  │
                                  ▼
                     tab_parser.py ──▶ beat-timed TabEvents
                                  │
                                  ▼
               library/songs/<song_id>/song.json + ProvenanceRecord[]

PRACTICE LAB & STUDIO BRIDGE
  song.json ──▶ 02 Practice Lab: Karplus-Strong synth + 15-fret SVG + backing audio + tuner
         │
         └──▶ 03 Studio: MediaRecorder mic/interface capture ─▶ POST /api/songs/{id}/takes
                      │                                          └─▶ 44.1kHz WAV + peaks
                      ▼
               POST /api/songs/{id}/export/garageband
                      └─▶ library/exports/<song_id>_<ts>/ (4-track .mid + .wav takes + SESSION_NOTES.txt)
                             └─▶ open -a GarageBand <file>.mid (macOS)
```

## Decisions

- **2026-11-22 — File-backed JSON registry (`library/songs/<id>/song.json`) over SQLite:** Keeping each song dossier in human-readable JSON makes tabs easy to inspect, back up, and hand-edit locally while `library/songs/`, `library/media/`, and `library/exports/` stay git-ignored in the public repository template and seed studies auto-populate on first launch.
- **2026-11-22 — Hybrid AI + local DSP + research links:** Local `NumPy`/`SciPy` spectral-flux BPM, Krumhansl key estimation, and waveform peak extraction run deterministically offline for zero cost, while `google-genai` native audio transcription upgrades drafts into full structured guitar sections whenever `GEMINI_API_KEY` is provided.
- **2026-11-22 — Pure Web Audio Karplus-Strong synth & autocorrelation tuner:** Zero-dependency browser audio avoids shipping soundfonts while producing musical plucked-string feedback calibrated to alternate tunings and capo offsets.
- **2026-11-22 — Type 1 MIDI + 44.1 kHz WAV bundle for GarageBand handoff:** Because `.band` bundles are proprietary CoreAudio package directories, exporting a tempo-mapped 4-track `.mid` (tab notes, chord guide, click) paired with 44.1 kHz PCM `.wav` takes and `open -a GarageBand` provides a clean, reliable DAW bridge on macOS.
- **2026-11-22 — Tempus Neon Notebook & Catppuccin Macchiato visual parity:** Adopted the semantic CSS custom property system, 24px ruled paper background, hard `3px 3px 0` sticker shadows, and responsive layout patterns for clean light/dark parity across desktop and mobile.
- **2026-11-25 — Living hidden `00 Blueprint` view backed by route introspection & markdown parsing:** Rather than hardcoding a static diagram, `GET /api/architecture` (`backend/app/architecture.py`) introspects FastAPI's live `app.routes`, probes tool/storage state, and parses `docs/ARCHITECTURE.md` directly so the hidden diagram evolves alongside the codebase.
