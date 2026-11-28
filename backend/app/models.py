from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


PlatformType = Literal[
    "youtube",
    "spotify",
    "instagram",
    "local_audio",
    "ultimate_guitar",
    "songsterr",
    "manual",
]

ProvenanceStage = Literal[
    "metadata",
    "audio_dsp",
    "gemini_audio",
    "web_research",
    "hand_verified",
    "seed_arrangement",
]

ProvenanceStatus = Literal["completed", "estimated", "fallback", "skipped"]

MasteryLevel = Literal["wishlist", "learning", "practicing", "gig_ready"]
DifficultyLevel = Literal["beginner", "intermediate", "advanced"]
GuitarType = Literal["acoustic", "electric", "classical", "any"]


class SourceLink(BaseModel):
    platform: PlatformType = "manual"
    url: str = ""
    title: str = ""
    thumbnail_url: str | None = None
    fetched_at: str = Field(default_factory=utc_now_iso)


class ProvenanceRecord(BaseModel):
    stage: ProvenanceStage
    status: ProvenanceStatus
    detail: str
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    timestamp: str = Field(default_factory=utc_now_iso)


class ChordVoicing(BaseModel):
    name: str
    frets: list[int] = Field(..., min_length=6, max_length=6)
    fingers: list[int] = Field(default_factory=lambda: [0, 0, 0, 0, 0, 0], min_length=6, max_length=6)
    base_fret: int = Field(default=1, ge=1, le=24)
    barres: list[int] = Field(default_factory=list)


class TabNote(BaseModel):
    string: int = Field(..., ge=1, le=6)
    fret: int = Field(..., ge=-1, le=24)
    technique: str | None = None


class TabEvent(BaseModel):
    beat: float = Field(..., ge=0.0)
    duration: float = Field(default=0.5, gt=0.0)
    notes: list[TabNote] = Field(default_factory=list)
    chord: str | None = None
    lyric: str | None = None


class SongSection(BaseModel):
    id: str
    name: str
    kind: str = "verse"
    bars: int = Field(default=4, ge=1)
    mastered: bool = False
    chords: list[str] = Field(default_factory=list)
    strumming: str = ""
    technique_tags: list[str] = Field(default_factory=list)
    lyrics_chords: str = ""
    tab_ascii: str = ""
    events: list[TabEvent] = Field(default_factory=list)
    practice_tip: str = ""


class StudioTake(BaseModel):
    id: str
    name: str
    created_at: str = Field(default_factory=utc_now_iso)
    duration_sec: float = Field(default=0.0, ge=0.0)
    bpm: float = Field(default=100.0, gt=0.0)
    section_id: str | None = None
    audio_url: str
    wav_path: str = ""
    peaks: list[float] = Field(default_factory=list)
    notes: str = ""
    favorite: bool = False


class SongEntry(BaseModel):
    id: str
    title: str
    artist: str
    album: str = ""
    year: int | None = None
    instrument: str = "guitar"
    guitar_type: GuitarType = "acoustic"
    key: str = "C major"
    bpm: float = Field(default=100.0, ge=20.0, le=300.0)
    time_signature: str = "4/4"
    tuning_name: str = "Standard (EADGBE)"
    tuning_notes: list[str] = Field(
        default_factory=lambda: ["E2", "A2", "D3", "G3", "B3", "E4"],
        min_length=6,
        max_length=6,
    )
    capo: int = Field(default=0, ge=0, le=12)
    difficulty: DifficultyLevel = "intermediate"
    mastery: MasteryLevel = "learning"
    mastery_pct: int = Field(default=0, ge=0, le=100)
    tags: list[str] = Field(default_factory=list)
    sources: list[SourceLink] = Field(default_factory=list)
    provenance: list[ProvenanceRecord] = Field(default_factory=list)
    audio_url: str | None = None
    audio_peaks: list[float] = Field(default_factory=list)
    tone_notes: str = ""
    strumming_pattern: str = ""
    notes: str = ""
    chord_voicings: list[ChordVoicing] = Field(default_factory=list)
    sections: list[SongSection] = Field(default_factory=list)
    takes: list[StudioTake] = Field(default_factory=list)
    research_links: dict[str, str] = Field(default_factory=dict)
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class TuningPreset(BaseModel):
    id: str
    name: str
    short_label: str
    notes: list[str] = Field(..., min_length=6, max_length=6)


class CreateSongRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    artist: str = Field(default="Unknown Artist", max_length=200)
    album: str = ""
    year: int | None = None
    guitar_type: GuitarType = "acoustic"
    key: str = "C major"
    bpm: float = Field(default=100.0, ge=20.0, le=300.0)
    time_signature: str = "4/4"
    tuning_name: str = "Standard (EADGBE)"
    tuning_notes: list[str] = Field(
        default_factory=lambda: ["E2", "A2", "D3", "G3", "B3", "E4"],
        min_length=6,
        max_length=6,
    )
    capo: int = Field(default=0, ge=0, le=12)
    difficulty: DifficultyLevel = "intermediate"
    tags: list[str] = Field(default_factory=list)
    tone_notes: str = ""
    strumming_pattern: str = ""
    notes: str = ""
    tab_ascii: str = ""
    lyrics_chords: str = ""
    chords: list[str] = Field(default_factory=list)
    source_url: str = ""


class UpdateSongRequest(BaseModel):
    title: str | None = None
    artist: str | None = None
    album: str | None = None
    year: int | None = None
    guitar_type: GuitarType | None = None
    key: str | None = None
    bpm: float | None = Field(default=None, ge=20.0, le=300.0)
    time_signature: str | None = None
    tuning_name: str | None = None
    tuning_notes: list[str] | None = Field(default=None, min_length=6, max_length=6)
    capo: int | None = Field(default=None, ge=0, le=12)
    difficulty: DifficultyLevel | None = None
    mastery: MasteryLevel | None = None
    mastery_pct: int | None = Field(default=None, ge=0, le=100)
    tags: list[str] | None = None
    tone_notes: str | None = None
    strumming_pattern: str | None = None
    notes: str | None = None
    chord_voicings: list[ChordVoicing] | None = None
    sections: list[SongSection] | None = None
    sources: list[SourceLink] | None = None
    mark_hand_verified: bool = False


class UrlIngestRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2000)
    title_hint: str = ""
    artist_hint: str = ""
    download_audio: bool = True
    run_gemini: bool = True
    guitar_type: GuitarType = "any"
    notes: str = ""


class ParseTabRequest(BaseModel):
    tab_ascii: str = ""
    lyrics_chords: str = ""
    beats_per_bar: int = Field(default=4, ge=1, le=16)
    tuning_notes: list[str] = Field(
        default_factory=lambda: ["E2", "A2", "D3", "G3", "B3", "E4"],
        min_length=6,
        max_length=6,
    )


class ParseTabResponse(BaseModel):
    events: list[TabEvent]
    bars: int
    chords: list[str]
    chord_voicings: list[ChordVoicing]


class ExportGarageBandRequest(BaseModel):
    take_ids: list[str] | None = None
    include_backing: bool = True
    open_in_garageband: bool = False
    reveal_in_finder: bool = False


class ExportGarageBandResponse(BaseModel):
    export_dir: str
    midi_path: str
    midi_download_url: str
    wav_files: list[str]
    session_notes_path: str
    opened_garageband: bool = False
    revealed_in_finder: bool = False
    message: str


class HealthStatus(BaseModel):
    status: str = "ok"
    gemini_configured: bool
    gemini_model: str
    ffmpeg_available: bool
    ytdlp_available: bool
    garageband_installed: bool
    song_count: int


ArchLane = Literal["sources", "ingest", "core", "outputs"]
ArchNodeStatus = Literal["active", "standby", "detected", "local"]
ArchAccent = Literal["primary", "cyan", "violet", "orange", "green", "lime"]


class ArchNode(BaseModel):
    id: str
    lane: ArchLane
    title: str
    subtitle: str
    file_path: str
    status: ArchNodeStatus
    status_label: str
    summary: str
    pipelines: list[str] = Field(default_factory=list)
    route_prefixes: list[str] = Field(default_factory=list)
    accent: ArchAccent = "primary"


class ArchEdge(BaseModel):
    id: str
    source: str
    target: str
    label: str
    pipelines: list[str] = Field(default_factory=list)
    dashed: bool = False


class ArchRouteInfo(BaseModel):
    methods: list[str]
    path: str
    name: str
    group: str


class ArchComponentRow(BaseModel):
    component: str
    status: str
    lives_in: str
    role: str


class ArchDecision(BaseModel):
    date: str
    title: str
    detail: str


class ArchLiveStats(BaseModel):
    song_count: int
    section_count: int
    tab_event_count: int
    take_count: int
    media_file_count: int
    export_bundle_count: int
    gemini_configured: bool
    gemini_model: str
    ffmpeg_available: bool
    ytdlp_available: bool
    garageband_installed: bool


class ArchitectureSnapshot(BaseModel):
    generated_at: str = Field(default_factory=utc_now_iso)
    doc_updated_at: str | None = None
    stats: ArchLiveStats
    pipelines: list[dict[str, str]]
    nodes: list[ArchNode]
    edges: list[ArchEdge]
    routes: list[ArchRouteInfo]
    components: list[ArchComponentRow]
    decisions: list[ArchDecision]
