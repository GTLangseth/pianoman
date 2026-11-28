from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI
from fastapi.routing import APIRoute

from app.audio.dsp import ffmpeg_available
from app.audio.gemini_analyzer import get_gemini_config
from app.ingest.pipeline import ytdlp_available
from app.models import (
    ArchComponentRow,
    ArchDecision,
    ArchEdge,
    ArchitectureSnapshot,
    ArchLiveStats,
    ArchNode,
    ArchRouteInfo,
)
from app.registry.store import SongRegistryStore
from app.studio.exporter import garageband_installed

_DECISION_RE = re.compile(r"^- \*\*(\d{4}-\d{2}-\d{2})\s+[—-]\s+([^:*]+):?\*\*\s*(.+)$")


def parse_architecture_markdown(
    doc_path: Path,
) -> tuple[list[ArchComponentRow], list[ArchDecision], str | None]:
    """Parse ## Components and ## Decisions directly from docs/ARCHITECTURE.md."""
    if not doc_path.exists():
        return [], [], None

    mtime_iso = datetime.fromtimestamp(doc_path.stat().st_mtime, tz=timezone.utc).isoformat()
    text = doc_path.read_text(encoding="utf-8")
    lines = text.splitlines()

    components: list[ArchComponentRow] = []
    decisions: list[ArchDecision] = []
    section: str | None = None

    for raw in lines:
        line = raw.strip()
        if line.startswith("## "):
            heading = line[3:].strip().lower()
            if heading.startswith("components"):
                section = "components"
            elif heading.startswith("decisions"):
                section = "decisions"
            else:
                section = None
            continue

        if section == "components" and line.startswith("|"):
            # Skip table header & separator row
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) >= 4 and cells[0].lower() != "component" and not set(cells[0]) <= {"-"}:
                components.append(
                    ArchComponentRow(
                        component=cells[0],
                        status=cells[1],
                        lives_in=cells[2].strip("`"),
                        role=cells[3],
                    )
                )
        elif section == "decisions" and line.startswith("- "):
            match = _DECISION_RE.match(line)
            if match:
                decisions.append(
                    ArchDecision(
                        date=match.group(1),
                        title=match.group(2).strip(),
                        detail=match.group(3).strip(),
                    )
                )

    return components, decisions, mtime_iso


def _categorize_route(path: str) -> str:
    if path in ("/api/health", "/api/tunings", "/api/architecture"):
        return "System"
    if "/ingest/" in path or path.endswith("/analyze"):
        return "Ingest & AI"
    if "/takes" in path or "/export/" in path:
        return "Studio & Export"
    if path.startswith("/api/media"):
        return "Media"
    return "Registry & Tabs"


def introspect_api_routes(app: FastAPI) -> list[ArchRouteInfo]:
    """Auto-discover live FastAPI /api/* routes from app.routes."""
    discovered: list[ArchRouteInfo] = []
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        if not route.path.startswith("/api/"):
            continue
        methods = sorted(m for m in (route.methods or set()) if m not in ("HEAD", "OPTIONS"))
        discovered.append(
            ArchRouteInfo(
                methods=methods,
                path=route.path,
                name=route.name,
                group=_categorize_route(route.path),
            )
        )
    discovered.sort(key=lambda r: (r.path, ",".join(r.methods)))
    return discovered


def _count_files(directory: Path) -> int:
    if not directory.exists():
        return 0
    return sum(
        1
        for p in directory.rglob("*")
        if p.is_file() and p.name != ".gitkeep"
    )


def _count_export_bundles(exports_dir: Path) -> int:
    if not exports_dir.exists():
        return 0
    return sum(
        1
        for p in exports_dir.iterdir()
        if p.is_dir() and not p.name.startswith("_")
    )


def build_architecture_snapshot(
    app: FastAPI,
    store: SongRegistryStore,
    repo_root: Path | None = None,
) -> ArchitectureSnapshot:
    """Assemble live telemetry, route introspection, module graph, and parsed docs."""
    if repo_root is None:
        repo_root = Path(__file__).resolve().parents[2]

    songs = store.list_songs()
    section_count = sum(len(s.sections) for s in songs)
    tab_event_count = sum(len(sec.events) for s in songs for sec in s.sections)
    take_count = sum(len(s.takes) for s in songs)

    api_key, gemini_model = get_gemini_config()
    gemini_ok = api_key is not None
    ffmpeg_ok = ffmpeg_available()
    ytdlp_ok = ytdlp_available()
    gb_ok = garageband_installed()

    routes = introspect_api_routes(app)
    doc_path = repo_root / "docs" / "ARCHITECTURE.md"
    components, decisions, doc_updated_at = parse_architecture_markdown(doc_path)

    stats = ArchLiveStats(
        song_count=len(songs),
        section_count=section_count,
        tab_event_count=tab_event_count,
        take_count=take_count,
        media_file_count=_count_files(store.media_dir),
        export_bundle_count=_count_export_bundles(store.exports_dir),
        gemini_configured=gemini_ok,
        gemini_model=gemini_model,
        ffmpeg_available=ffmpeg_ok,
        ytdlp_available=ytdlp_ok,
        garageband_installed=gb_ok,
    )

    pipelines = [
        {"id": "full", "label": "Full System"},
        {"id": "ingest", "label": "URL & Audio Ingest"},
        {"id": "practice", "label": "Tab Compiler & Practice"},
        {"id": "studio", "label": "Recording & GarageBand"},
    ]

    nodes = [
        # Lane 1: Sources
        ArchNode(
            id="src-links",
            lane="sources",
            title="YouTube / Spotify / IG",
            subtitle="URL Input",
            file_path="frontend/src/components/IngestPanel.tsx",
            status="active",
            status_label="Live URL Input",
            summary="Accepts YouTube, Spotify, or Instagram song links with optional artist/title hints and guitar style.",
            pipelines=["full", "ingest"],
            route_prefixes=["/api/ingest/url"],
            accent="primary",
        ),
        ArchNode(
            id="src-audio",
            lane="sources",
            title="Audio Uploads & Mic Takes",
            subtitle=".mp3 / .wav / MediaRecorder",
            file_path="frontend/src/components/StudioView.tsx",
            status="active",
            status_label=f"{stats.take_count} Takes Saved",
            summary="Direct audio file uploads for analysis plus browser MediaRecorder mic/interface takes.",
            pipelines=["full", "ingest", "studio"],
            route_prefixes=["/api/ingest/audio", "/api/songs/{song_id}/takes"],
            accent="cyan",
        ),
        ArchNode(
            id="src-tabs",
            lane="sources",
            title="ASCII Tabs & ChordPro",
            subtitle="Manual Editor / Paste",
            file_path="frontend/src/components/RegistryView.tsx",
            status="active",
            status_label="Manual Input",
            summary="Paste or hand-edit 6-string ASCII guitar tabs, ChordPro cues, tuning, capo, and practice notes.",
            pipelines=["full", "practice"],
            route_prefixes=["/api/songs", "/api/songs/{song_id}/parse-tab"],
            accent="violet",
        ),
        # Lane 2: Ingest & AI
        ArchNode(
            id="mod-research",
            lane="ingest",
            title="Metadata & Web Research",
            subtitle="oEmbed + MusicBrainz + UG",
            file_path="backend/app/ingest/research.py",
            status="active",
            status_label="Always On",
            summary="Fetches public YouTube/Spotify oEmbed + MusicBrainz metadata and builds Ultimate Guitar / Songsterr search links.",
            pipelines=["full", "ingest"],
            route_prefixes=["/api/ingest/url"],
            accent="cyan",
        ),
        ArchNode(
            id="mod-ytdlp",
            lane="ingest",
            title="yt-dlp Audio Extractor",
            subtitle="Stream -> source.mp3",
            file_path="backend/app/ingest/pipeline.py",
            status="active" if (ytdlp_ok and ffmpeg_ok) else "standby",
            status_label="yt-dlp + ffmpeg Ready" if (ytdlp_ok and ffmpeg_ok) else "Tool Missing",
            summary="Extracts audio streams from accessible URLs (or YouTube match for Spotify metadata) into library/media/<id>/.",
            pipelines=["full", "ingest"],
            route_prefixes=["/api/ingest/url"],
            accent="orange",
        ),
        ArchNode(
            id="mod-dsp",
            lane="ingest",
            title="Local Audio DSP",
            subtitle="NumPy / SciPy / ffmpeg",
            file_path="backend/app/audio/dsp.py",
            status="active" if ffmpeg_ok else "local",
            status_label="Offline DSP Ready" if ffmpeg_ok else "WAV-Only Fallback",
            summary="Computes 120-bar waveform peaks, STFT spectral-flux BPM, Krumhansl-Schmuckler key, coarse chords, and 44.1 kHz WAV.",
            pipelines=["full", "ingest", "studio"],
            route_prefixes=["/api/ingest/audio", "/api/songs/{song_id}/analyze", "/api/songs/{song_id}/takes"],
            accent="green",
        ),
        ArchNode(
            id="mod-gemini",
            lane="ingest",
            title="Gemini Native Audio",
            subtitle=gemini_model,
            file_path="backend/app/audio/gemini_analyzer.py",
            status="active" if gemini_ok else "standby",
            status_label="GEMINI_API_KEY Ready" if gemini_ok else "Standby (No API Key)",
            summary="Multimodal audio understanding drafting key, BPM, tuning, capo, sections, and 6-string ASCII guitar tabs when configured.",
            pipelines=["full", "ingest"],
            route_prefixes=["/api/ingest/url", "/api/ingest/audio", "/api/songs/{song_id}/analyze"],
            accent="primary",
        ),
        # Lane 3: Core & Store
        ArchNode(
            id="mod-parser",
            lane="core",
            title="Tab Compiler & Theory",
            subtitle="6-String + Capo + Chords",
            file_path="backend/app/registry/tab_parser.py",
            status="local",
            status_label=f"{tab_event_count} Events Compiled",
            summary="Parses ASCII tabs into beat-timed TabEvents, computes tuning/capo MIDI pitches, and resolves 50+ chord diagrams.",
            pipelines=["full", "ingest", "practice"],
            route_prefixes=["/api/tunings", "/api/songs/{song_id}/parse-tab"],
            accent="violet",
        ),
        ArchNode(
            id="mod-store",
            lane="core",
            title="File-Backed Registry",
            subtitle="library/songs/<id>/song.json",
            file_path="backend/app/registry/store.py",
            status="local",
            status_label=f"{stats.song_count} Songs · {stats.media_file_count} Media",
            summary="Git-friendly JSON dossiers per song with strict slug containment and git-ignored binary media/export folders.",
            pipelines=["full", "ingest", "practice", "studio"],
            route_prefixes=["/api/songs", "/api/media"],
            accent="lime",
        ),
        ArchNode(
            id="mod-api",
            lane="core",
            title="FastAPI REST Service",
            subtitle="app.main + app.architecture",
            file_path="backend/app/main.py",
            status="active",
            status_label=f"{len(routes)} Live Endpoints",
            summary="Serves CRUD, ingest pipelines, audio streaming, tab compilation, MIDI/WAV export, and this live blueprint.",
            pipelines=["full", "ingest", "practice", "studio"],
            route_prefixes=["/api/health", "/api/architecture", "/api/songs", "/api/media"],
            accent="cyan",
        ),
        # Lane 4: Playback & DAW Outputs
        ArchNode(
            id="out-practice",
            lane="outputs",
            title="02 Practice Lab",
            subtitle="Karplus-Strong + 15-Fret SVG",
            file_path="frontend/src/components/PracticeLabView.tsx",
            status="active",
            status_label="50%–125% Speed Sync",
            summary="Browser Karplus-Strong plucked guitar synth, synced 15-fret SVG fretboard, loop/count-in, and YIN mic tuner.",
            pipelines=["full", "practice"],
            route_prefixes=["/api/songs", "/api/media"],
            accent="lime",
        ),
        ArchNode(
            id="out-studio",
            lane="outputs",
            title="03 Studio & Take Locker",
            subtitle="44.1 kHz PCM WAV",
            file_path="frontend/src/components/StudioView.tsx",
            status="active",
            status_label=f"{stats.take_count} Stored WAV Takes",
            summary="Multi-track recording booth transcoding browser takes to 44.1 kHz WAV with waveform peak rendering.",
            pipelines=["full", "studio"],
            route_prefixes=["/api/songs/{song_id}/takes", "/api/media"],
            accent="primary",
        ),
        ArchNode(
            id="out-garageband",
            lane="outputs",
            title="GarageBand & MIDI Bridge",
            subtitle="4-Track Type 1 .mid + .wav",
            file_path="backend/app/studio/exporter.py",
            status="detected" if gb_ok else "local",
            status_label="GarageBand.app Detected" if gb_ok else "MIDI/WAV Bundle Ready",
            summary="Builds tempo-mapped 4-track MIDI (Tempo, Guitar Tab, Chords, Click) + WAV bundle + macOS GarageBand launch.",
            pipelines=["full", "studio"],
            route_prefixes=["/api/songs/{song_id}/export/midi", "/api/songs/{song_id}/export/garageband"],
            accent="orange",
        ),
    ]

    edges = [
        ArchEdge(id="e1", source="src-links", target="mod-research", label="oEmbed + UG links", pipelines=["full", "ingest"]),
        ArchEdge(id="e2", source="src-links", target="mod-ytdlp", label="stream URL", pipelines=["full", "ingest"]),
        ArchEdge(id="e3", source="mod-ytdlp", target="mod-dsp", label="source.mp3", pipelines=["full", "ingest"]),
        ArchEdge(id="e4", source="src-audio", target="mod-dsp", label="upload / take", pipelines=["full", "ingest", "studio"]),
        ArchEdge(id="e5", source="mod-dsp", target="mod-gemini", label="BPM/key hints + slice", pipelines=["full", "ingest"], dashed=not gemini_ok),
        ArchEdge(id="e6", source="mod-research", target="mod-store", label="sources + links", pipelines=["full", "ingest"]),
        ArchEdge(id="e7", source="mod-dsp", target="mod-parser", label="chord skeleton", pipelines=["full", "ingest"], dashed=True),
        ArchEdge(id="e8", source="mod-gemini", target="mod-parser", label="drafted ASCII tab", pipelines=["full", "ingest"], dashed=not gemini_ok),
        ArchEdge(id="e9", source="src-tabs", target="mod-parser", label="compile 6-string", pipelines=["full", "practice"]),
        ArchEdge(id="e10", source="mod-parser", target="mod-store", label="TabEvents + voicings", pipelines=["full", "ingest", "practice"]),
        ArchEdge(id="e11", source="mod-store", target="mod-api", label="song.json + media", pipelines=["full", "ingest", "practice", "studio"]),
        ArchEdge(id="e12", source="mod-api", target="out-practice", label="JSON + audio stream", pipelines=["full", "practice"]),
        ArchEdge(id="e13", source="mod-api", target="out-studio", label="WAV takes + peaks", pipelines=["full", "studio"]),
        ArchEdge(id="e14", source="mod-store", target="out-garageband", label="events + WAVs", pipelines=["full", "studio"]),
        ArchEdge(id="e15", source="mod-api", target="out-garageband", label="export request", pipelines=["full", "studio"]),
    ]

    return ArchitectureSnapshot(
        doc_updated_at=doc_updated_at,
        stats=stats,
        pipelines=pipelines,
        nodes=nodes,
        edges=edges,
        routes=routes,
        components=components,
        decisions=decisions,
    )
