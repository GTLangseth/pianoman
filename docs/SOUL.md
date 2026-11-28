# Soul

Why **pianoman** exists and where it's headed. [`ARCHITECTURE.md`](ARCHITECTURE.md) describes what the system is today, and [`DESIGN.md`](DESIGN.md) captures how it looks and feels. This doc is the north star both are judged against. Change it rarely and deliberately.

## Why

Learning songs you actually love on guitar usually breaks across four disconnected tabs: a YouTube or Instagram clip in one window, an ad-cluttered Ultimate Guitar chart in another, a generic metronome app, and a DAW where you start from a blank timeline. **pianoman** pulls that entire loop into one personal, git-friendly notebook and recording desk:

1. **Capture songs from anywhere.** Drop a YouTube, Spotify, or Instagram link—or an audio bounce—and combine metadata lookup, local DSP (waveform, BPM, key, chord candidates), Google Gemini native audio transcription (when configured), and direct research links into a clean, editable song dossier.
2. **Practice like a craftsman.** Loop sections at `50%–125%` tempo, hear a physical-model Karplus-Strong plucked guitar synth alongside synced backing audio, watch an interactive 15-fret SVG fretboard light up beat-by-beat (respecting alternate tunings and capos), and tune up on the spot.
3. **Record and make it yours.** Overdub mic or audio-interface takes over your tab synth and click track, inspect waveform takes, and export a 4-track Standard MIDI File + 44.1 kHz WAV bundle straight into GarageBand.

## The core idea: Honest Provenance + Living Registry + Studio Bridge

Every song entry in `library/songs/<id>/song.json` is human-readable, editable, and honest about what the machine knows versus what you refined by ear:

- **Provenance first:** Each ingest stage (`metadata`, `audio_dsp`, `gemini_audio`, `web_research`, `hand_verified`, `seed_arrangement`) states whether it completed, estimated, fell back, or skipped.
- **Guitar-first today, multi-instrument ready:** The `instrument` field and multi-track MIDI architecture start deeply tailored for guitar (6-string ASCII tabs, chord diagrams, alternate tunings, capo math, bends/slides/hammer-ons) while leaving room for piano, bass, and full arrangements later.
- **Local ownership:** Your tab registry belongs to you on disk—no proprietary lock-in, no SaaS paywalls.

## Where it's going

1. **01 Registry:** URL/audio/tab ingest, provenance log, research launchpad, chord voicings, and inline section/tab compiler.
2. **02 Practice Lab:** Synchronized Karplus-Strong guitar synth, live 15-fret fretboard, section looping with count-in, backing audio speed-sync, and chromatic microphone tuner.
3. **03 Studio:** Multi-track booth (tab guide, click, backing audio, live mic/interface recording), WAV take locker, and one-click GarageBand `.mid` + `.wav` session export.
4. **Future Horizons:** Stem separation (Demucs), multi-instrument tracks (piano/keys & bass alongside guitar), chord-shape detection over video frames, and live Logic/GarageBand project templates.

## Values

- **Honest transcription.** Never pretend a coarse chord guess is a note-for-note transcription; distinguish AI drafts, DSP estimates, and hand-verified tabs.
- **Playability over clutter.** Crisp monospace tabs, clear voicings, and instant audio feedback beat walls of controls.
- **Respect the source.** Generate clean search links to Ultimate Guitar, Songsterr, and YouTube rather than bypassing site protections or scraping blocked endpoints.
- **Usable anywhere.** Responsive from studio monitors down to mobile phones on a music stand in **Tempus — Neon Notebook** light mode or **Catppuccin Macchiato** dark mode.
