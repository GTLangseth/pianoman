# pianoman — Guitar Tab Registry, Practice Lab & Personal Recording Studio

A personal guitar-first tab registry, practice room, and recording studio styled in **Tempus — Neon Notebook** (light mode) and **Catppuccin Macchiato** (dark mode). Send links from YouTube, Spotify, or Instagram—or drop in raw audio or ASCII tabs—to analyze BPM/key/chords, draft tabs with optional Google Gemini native audio understanding, practice with a live 15-fret SVG fretboard & Karplus-Strong plucked guitar synth, record takes, and hand off multi-track `.mid` + `.wav` sessions to GarageBand.

> Start with [`docs/SOUL.md`](docs/SOUL.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and [`docs/DESIGN.md`](docs/DESIGN.md) for project vision, system design, and theme rules.

## Features

- **01 Registry (`RegistryView`, `IngestPanel`):**
  - **URL Ingest:** Paste YouTube, Spotify, or Instagram links for oEmbed/MusicBrainz metadata, `yt-dlp` + `ffmpeg` audio extraction (when accessible), local DSP analysis (120-bar waveform peaks, spectral-flux BPM, Krumhansl-Schmuckler key, coarse chord candidates), optional Google Gemini audio transcription, and direct Ultimate Guitar / Songsterr / YouTube research links.
  - **Audio Upload & Manual Tab Paste:** Drop `.mp3`/`.wav`/`.m4a`/`.ogg`/`.flac` files or paste 6-line ASCII tabs & ChordPro chords and compile them straight into beat-timed events.
  - **Honest Provenance & Inline Editor:** Tracks every stage (`metadata`, `audio_dsp`, `gemini_audio`, `web_research`, `hand_verified`, `seed_arrangement`), interactive chord diagrams (`ChordDiagram`), and full section/tab editing saved to `library/songs/<id>/song.json`.
- **02 Practice Lab (`PracticeLabView`, `FretboardSvg`, `ChromaticTuner`):**
  - Synchronized Web Audio **Karplus-Strong plucked guitar synthesizer** + metronome click + backing audio playback (`preservesPitch`).
  - Live **15-fret interactive SVG fretboard** supporting alternate tunings (`Standard`, `Drop D`, `Half-Step Down`, `DADGAD`, `Open G`, `Open D`) and Capo offsets (`0–9`).
  - Tempo speed slider (`50%–125%`), section looping, 1-bar count-in, clickable beat progression, technique tags (`h`, `p`, `/`, `b`, `~`, `pm`), and a **live microphone Chromatic Guitar Tuner**.
- **03 Studio (`StudioView`):**
  - Multi-track recording booth with guide synth, click track, backing audio waveform, and live mic/audio-interface recording (`MediaRecorder` → 44.1 kHz PCM `.wav` takes).
  - **GarageBand & DAW Handoff:** Generates 4-track Type 1 Standard MIDI Files (tempo/section markers, guitar tab notes, chord guide, click track), bundles selected `.wav` takes + `SESSION_NOTES.txt`, and supports one-click **Open MIDI in GarageBand** / **Reveal in Finder** on macOS.
- **Responsive & Dual-Theme:** Mobile-ready down to `360px` viewports with persistent `Paper` / `Macchiato` theme switching.

## Architecture Overview

- **Backend (`backend/`, `uv`-managed Python 3.12):** FastAPI + NumPy + SciPy + `mido` + `yt-dlp` + `google-genai` + `ffmpeg`
- **Frontend (`frontend/`):** React 18 + TypeScript + Vite 6 + Web Audio Karplus-Strong synth & YIN pitch detector

## Quick Start (with `mise`)

```bash
mise run setup   # installs backend (uv sync) and frontend (npm install)
mise run dev     # starts FastAPI on :8001 and Vite on :5174
```

Optional: copy `.env.example` to `.env` and add `GEMINI_API_KEY=...` to enable Google Gemini native audio transcription & tab drafting.

Or run manually without `mise`:

```bash
chmod +x start.sh
./start.sh
```

Open **http://127.0.0.1:5174** in your browser.

## Verification & Checks

```bash
mise run test         # backend pytest suite (cd backend && uv run pytest -v)
mise run build        # frontend tsc -b && vite build
mise run check        # runs both test and build
mise run design:lint  # validates docs/DESIGN.md format
```
