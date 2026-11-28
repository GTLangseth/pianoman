from __future__ import annotations

import re
import tempfile
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.architecture import build_architecture_snapshot
from app.audio.dsp import analyze_audio_file, ffmpeg_available, transcode_to_wav
from app.audio.gemini_analyzer import get_gemini_config
from app.ingest.pipeline import (
    ingest_audio_file_pipeline,
    ingest_url_pipeline,
    reanalyze_existing_song,
    ytdlp_available,
)
from app.ingest.research import build_research_links
from app.models import (
    ArchitectureSnapshot,
    CreateSongRequest,
    ExportGarageBandRequest,
    ExportGarageBandResponse,
    GuitarType,
    HealthStatus,
    ParseTabRequest,
    ParseTabResponse,
    ProvenanceRecord,
    SongEntry,
    SongSection,
    SourceLink,
    StudioTake,
    TuningPreset,
    UpdateSongRequest,
    UrlIngestRequest,
)
from app.registry.music_theory import (
    TUNING_PRESETS,
    get_tuning_preset,
    resolve_chord_voicings,
)
from app.registry.store import SongRegistryStore
from app.registry.tab_parser import (
    extract_chords_from_text,
    generate_chord_skeleton_tab,
    parse_ascii_tab,
)
from app.studio.exporter import (
    build_song_midi,
    export_garageband_bundle,
    garageband_installed,
)


def _beats_per_bar_from_ts(ts: str) -> int:
    try:
        return max(1, int(ts.split("/", 1)[0]))
    except Exception:
        return 4


def create_app(library_root: Path | None = None) -> FastAPI:
    app = FastAPI(
        title="pianoman API",
        version="0.1.0",
        description="Personal guitar tab registry, audio intelligence, practice lab, and GarageBand export API",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5174",
            "http://localhost:5174",
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:4173",
            "http://localhost:4173",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    store = SongRegistryStore(library_root=library_root)
    app.state.store = store

    @app.get("/api/health", response_model=HealthStatus)
    def health() -> HealthStatus:
        api_key, model_name = get_gemini_config()
        return HealthStatus(
            status="ok",
            gemini_configured=api_key is not None,
            gemini_model=model_name,
            ffmpeg_available=ffmpeg_available(),
            ytdlp_available=ytdlp_available(),
            garageband_installed=garageband_installed(),
            song_count=len(store.list_songs()),
        )

    @app.get("/api/tunings", response_model=list[TuningPreset])
    def list_tunings() -> list[TuningPreset]:
        return TUNING_PRESETS

    @app.get("/api/architecture", response_model=ArchitectureSnapshot)
    def get_architecture() -> ArchitectureSnapshot:
        return build_architecture_snapshot(app, store)

    @app.get("/api/songs", response_model=list[SongEntry])
    def list_songs() -> list[SongEntry]:
        return store.list_songs()

    @app.post("/api/songs", response_model=SongEntry, status_code=201)
    def create_song(req: CreateSongRequest) -> SongEntry:
        song_id = store.allocate_song_id(req.title)
        beats_per_bar = _beats_per_bar_from_ts(req.time_signature)

        extracted_chords = list(req.chords)
        for ch in extract_chords_from_text(req.lyrics_chords) + extract_chords_from_text(req.tab_ascii):
            if ch not in extracted_chords:
                extracted_chords.append(ch)

        tab_ascii = req.tab_ascii.strip("\n")
        events, bars = parse_ascii_tab(tab_ascii, beats_per_bar=beats_per_bar)
        if not events and extracted_chords:
            tab_ascii, events = generate_chord_skeleton_tab(
                extracted_chords, req.tuning_notes, beats_per_bar=beats_per_bar
            )
            bars = max(1, len(extracted_chords))

        sections: list[SongSection] = []
        if tab_ascii or req.lyrics_chords.strip() or extracted_chords:
            sections.append(
                SongSection(
                    id="main-section",
                    name="Main Arrangement",
                    kind="verse",
                    bars=max(1, bars),
                    mastered=False,
                    chords=extracted_chords,
                    strumming=req.strumming_pattern,
                    technique_tags=["hand_verified"] if events else [],
                    lyrics_chords=req.lyrics_chords,
                    tab_ascii=tab_ascii,
                    events=events,
                    practice_tip="Compiled from your pasted tab and chord notation.",
                )
            )

        sources: list[SourceLink] = []
        if req.source_url.strip():
            sources.append(SourceLink(platform="manual", url=req.source_url.strip(), title=req.title))

        song = SongEntry(
            id=song_id,
            title=req.title.strip(),
            artist=req.artist.strip() or "Unknown Artist",
            album=req.album.strip(),
            year=req.year,
            guitar_type=req.guitar_type,
            key=req.key.strip() or "C major",
            bpm=req.bpm,
            time_signature=req.time_signature,
            tuning_name=req.tuning_name,
            tuning_notes=req.tuning_notes,
            capo=req.capo,
            difficulty=req.difficulty,
            tags=req.tags or ["manual"],
            sources=sources,
            provenance=[
                ProvenanceRecord(
                    stage="hand_verified",
                    status="completed",
                    detail="Created manually in the pianoman tab registry.",
                    confidence=1.0,
                )
            ],
            tone_notes=req.tone_notes,
            strumming_pattern=req.strumming_pattern,
            notes=req.notes,
            chord_voicings=resolve_chord_voicings(extracted_chords),
            sections=sections,
            research_links=build_research_links(req.title, req.artist),
        )
        return store.save_song(song)

    @app.get("/api/songs/{song_id}", response_model=SongEntry)
    def get_song(song_id: str) -> SongEntry:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        return song

    @app.put("/api/songs/{song_id}", response_model=SongEntry)
    def update_song(song_id: str, req: UpdateSongRequest) -> SongEntry:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")

        if req.title is not None:
            song.title = req.title.strip() or song.title
        if req.artist is not None:
            song.artist = req.artist.strip() or song.artist
        if req.album is not None:
            song.album = req.album
        if req.year is not None:
            song.year = req.year
        if req.guitar_type is not None:
            song.guitar_type = req.guitar_type
        if req.key is not None:
            song.key = req.key
        if req.bpm is not None:
            song.bpm = req.bpm
        if req.time_signature is not None:
            song.time_signature = req.time_signature
        if req.tuning_name is not None and req.tuning_notes is None:
            preset = get_tuning_preset(req.tuning_name)
            song.tuning_name = preset.name
            song.tuning_notes = preset.notes
        else:
            if req.tuning_name is not None:
                song.tuning_name = req.tuning_name
            if req.tuning_notes is not None:
                song.tuning_notes = req.tuning_notes
        if req.capo is not None:
            song.capo = req.capo
        if req.difficulty is not None:
            song.difficulty = req.difficulty
        if req.mastery is not None:
            song.mastery = req.mastery
        if req.mastery_pct is not None:
            song.mastery_pct = req.mastery_pct
        if req.tags is not None:
            song.tags = req.tags
        if req.tone_notes is not None:
            song.tone_notes = req.tone_notes
        if req.strumming_pattern is not None:
            song.strumming_pattern = req.strumming_pattern
        if req.notes is not None:
            song.notes = req.notes
        if req.sources is not None:
            song.sources = req.sources

        beats_per_bar = _beats_per_bar_from_ts(song.time_signature)
        if req.sections is not None:
            compiled: list[SongSection] = []
            for sec in req.sections:
                if sec.tab_ascii.strip():
                    events, bars = parse_ascii_tab(sec.tab_ascii, beats_per_bar=beats_per_bar)
                    sec.events = events
                    sec.bars = max(1, bars)
                if not sec.chords and (sec.lyrics_chords.strip() or sec.tab_ascii.strip()):
                    sec.chords = extract_chords_from_text(sec.lyrics_chords + "\n" + sec.tab_ascii)
                compiled.append(sec)
            song.sections = compiled

        if req.chord_voicings is not None:
            song.chord_voicings = req.chord_voicings
        else:
            all_chords: list[str] = []
            for sec in song.sections:
                for ch in sec.chords:
                    if ch not in all_chords:
                        all_chords.append(ch)
            if all_chords:
                song.chord_voicings = resolve_chord_voicings(all_chords)

        if req.mark_hand_verified and not any(p.stage == "hand_verified" for p in song.provenance):
            song.provenance.append(
                ProvenanceRecord(
                    stage="hand_verified",
                    status="completed",
                    detail="Arrangement reviewed and hand-verified in the registry editor.",
                    confidence=1.0,
                )
            )

        song.research_links = build_research_links(song.title, song.artist)
        return store.save_song(song)

    @app.delete("/api/songs/{song_id}")
    def delete_song(song_id: str) -> dict[str, object]:
        try:
            deleted = store.delete_song(song_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not deleted:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        return {"deleted": True, "id": song_id}

    @app.post("/api/ingest/url", response_model=SongEntry, status_code=201)
    def ingest_url(req: UrlIngestRequest) -> SongEntry:
        return ingest_url_pipeline(store, req)

    @app.post("/api/ingest/audio", response_model=SongEntry, status_code=201)
    async def ingest_audio(
        file: UploadFile = File(...),
        title: str = Form(""),
        artist: str = Form(""),
        guitar_type: GuitarType = Form("any"),
        run_gemini: bool = Form(True),
    ) -> SongEntry:
        suffix = Path(file.filename or "audio.wav").suffix or ".wav"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp_path = Path(tmp.name)
            content = await file.read()
            tmp.write(content)
        try:
            return ingest_audio_file_pipeline(
                store=store,
                uploaded_path=tmp_path,
                original_filename=file.filename or "upload.wav",
                title=title,
                artist=artist,
                guitar_type=guitar_type,
                run_gemini=run_gemini,
            )
        finally:
            tmp_path.unlink(missing_ok=True)

    @app.post("/api/songs/{song_id}/analyze", response_model=SongEntry)
    def reanalyze_song(
        song_id: str,
        run_gemini: bool = Query(True),
    ) -> SongEntry:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        try:
            return reanalyze_existing_song(store, song, run_gemini=run_gemini)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/songs/{song_id}/parse-tab", response_model=ParseTabResponse)
    def parse_tab_preview(song_id: str, req: ParseTabRequest) -> ParseTabResponse:
        if not store.get_song(song_id):
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        events, bars = parse_ascii_tab(req.tab_ascii, beats_per_bar=req.beats_per_bar)
        chords = extract_chords_from_text(req.lyrics_chords + "\n" + req.tab_ascii)
        return ParseTabResponse(
            events=events,
            bars=max(1, bars),
            chords=chords,
            chord_voicings=resolve_chord_voicings(chords),
        )

    @app.post("/api/songs/{song_id}/takes", response_model=SongEntry, status_code=201)
    async def upload_take(
        song_id: str,
        file: UploadFile = File(...),
        name: str = Form("Take"),
        section_id: str | None = Form(None),
        bpm: float | None = Form(None),
        notes: str = Form(""),
    ) -> SongEntry:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")

        take_id = f"take-{uuid.uuid4().hex[:8]}"
        media_dir = store.song_media_dir(song_id)
        raw_ext = Path(file.filename or "recording.webm").suffix.lower() or ".webm"
        raw_ext = re.sub(r"[^.a-z0-9]", "", raw_ext) or ".webm"
        raw_path = media_dir / f"raw_{take_id}{raw_ext}"
        wav_path = media_dir / f"{take_id}.wav"

        payload = await file.read()
        raw_path.write_bytes(payload)

        converted = transcode_to_wav(raw_path, wav_path, sample_rate=44100)
        if converted and wav_path.exists():
            final_path = wav_path
            if raw_path != wav_path:
                raw_path.unlink(missing_ok=True)
        else:
            final_path = raw_path

        duration_sec = 0.0
        peaks: list[float] = []
        try:
            dsp = analyze_audio_file(final_path)
            duration_sec = dsp.duration_sec
            peaks = dsp.peaks
        except Exception:
            duration_sec = 0.0
            peaks = [0.2] * 40

        take = StudioTake(
            id=take_id,
            name=name.strip() or f"Take {len(song.takes) + 1}",
            duration_sec=duration_sec,
            bpm=bpm or song.bpm,
            section_id=section_id or None,
            audio_url=f"/api/media/{song_id}/{final_path.name}",
            wav_path=final_path.name if final_path.suffix.lower() == ".wav" else "",
            peaks=peaks,
            notes=notes.strip(),
            favorite=False,
        )
        song.takes.insert(0, take)
        return store.save_song(song)

    @app.delete("/api/songs/{song_id}/takes/{take_id}", response_model=SongEntry)
    def delete_take(song_id: str, take_id: str) -> SongEntry:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        remaining: list[StudioTake] = []
        removed: StudioTake | None = None
        for take in song.takes:
            if take.id == take_id:
                removed = take
            else:
                remaining.append(take)
        if removed is None:
            raise HTTPException(status_code=404, detail=f"Take {take_id!r} not found")
        song.takes = remaining
        media_dir = store.song_media_dir(song_id)
        for candidate_name in (
            Path(removed.audio_url).name,
            Path(removed.wav_path).name if removed.wav_path else "",
        ):
            if candidate_name:
                target = store.resolve_media_file(song_id, candidate_name)
                target.unlink(missing_ok=True)
        return store.save_song(song)

    @app.get("/api/songs/{song_id}/export/midi")
    def download_midi(song_id: str) -> FileResponse:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        midi_dir = store.exports_dir / "_midi_cache"
        midi_path = build_song_midi(song, midi_dir / f"{song.id}.mid")
        return FileResponse(
            path=midi_path,
            media_type="audio/midi",
            filename=f"{song.id}.mid",
        )

    @app.post("/api/songs/{song_id}/export/garageband", response_model=ExportGarageBandResponse)
    def export_garageband(song_id: str, req: ExportGarageBandRequest) -> ExportGarageBandResponse:
        song = store.get_song(song_id)
        if not song:
            raise HTTPException(status_code=404, detail=f"Song {song_id!r} not found")
        return export_garageband_bundle(
            song=song,
            song_media_dir=store.song_media_dir(song_id),
            exports_root=store.exports_dir,
            take_ids=req.take_ids,
            include_backing=req.include_backing,
            open_in_garageband=req.open_in_garageband,
            reveal_in_finder=req.reveal_in_finder,
        )

    @app.get("/api/media/{song_id}/{filename:path}")
    def serve_media(song_id: str, filename: str) -> FileResponse:
        try:
            target = store.resolve_media_file(song_id, filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not target.exists() or not target.is_file():
            raise HTTPException(status_code=404, detail="Media file not found")
        return FileResponse(path=target)

    return app


app = create_app()
