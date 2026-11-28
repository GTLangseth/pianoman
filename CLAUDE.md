# pianoman

A personal guitar tab registry, interactive practice lab, and recording studio for learning songs from YouTube, Spotify, Instagram, or audio files, verifying arrangements, and handing off multi-track sessions to GarageBand. Start with [`docs/SOUL.md`](docs/SOUL.md) (why and where it's headed), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (the blueprint), [`docs/DESIGN.md`](docs/DESIGN.md) (visual tokens and theme rules), and [`README.md`](README.md) (quick start).

## Keep the blueprint current

When a change alters the system's shape, update [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (and [`backend/app/architecture.py`](backend/app/architecture.py) if adding or moving backend modules) in the same change. That includes a new component, audio/AI model, data source, API endpoint, or reversed decision. Add a dated entry under **Decisions** saying what was chosen and why. Skip this for small refactors and isolated bug fixes.

## Working here

- `mise run check` (`cd backend && uv run pytest -v` plus `cd frontend && npm run build`) must pass cleanly before committing.
- Run repo chores via `mise` tasks (`mise run setup`, `mise run dev`, `mise run test`, `mise run build`, `mise run check`, `mise run design:lint`).
- Use `uv` exclusively for Python dependencies in `backend/` (`uv sync`, `uv add`, `uv run ...`); never run global `pip install`.
- Before a hard-to-reverse choice (persisted `song.json` schema changes, API contract shapes, core UI navigation structure), stop and flag it as a one-way door: state what reversing it costs and consider reversible alternatives first.
- Visual work follows [`docs/DESIGN.md`](docs/DESIGN.md):
  - Never put hardcoded hex colors in `frontend/src/components/`. All surfaces, ink tones, borders, status badges, chord diagrams, fretboards, and waveforms consume semantic CSS custom properties defined in `frontend/src/styles/index.css`.
  - Every UI change must work in both light (**Tempus — Neon Notebook**) and dark (**Catppuccin Macchiato**) themes and remain usable on mobile viewports (`<= 760px` and `<= 520px`, `overflow-x: clip`, touch-friendly Pointer Events).
  - Run `mise run design:lint` after editing `docs/DESIGN.md`.
- Maintain strict honesty around song & tab provenance: label every section/entry with how it was produced (`gemini_audio`, `local_dsp`, `web_research`, `hand_verified`, `seed_arrangement`) and report skipped or fallback stages clearly rather than fabricating transcriptions or scraping anti-bot gated sites.
