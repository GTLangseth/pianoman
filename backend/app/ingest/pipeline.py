from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.audio.dsp import DSPAnalysis, analyze_audio_file, ffmpeg_available
from app.audio.gemini_analyzer import analyze_audio_with_gemini
from app.ingest.research import build_research_links
from app.models import (
    GuitarType,
    PlatformType,
    ProvenanceRecord,
    SongEntry,
    SongSection,
    SourceLink,
    UrlIngestRequest,
)
from app.registry.music_theory import get_tuning_preset, resolve_chord_voicings
from app.registry.store import SongRegistryStore
from app.registry.tab_parser import generate_chord_skeleton_tab


def ytdlp_available() -> bool:
    try:
        import yt_dlp  # noqa: F401

        return True
    except Exception:
        return False


def detect_platform(url: str) -> PlatformType:
    host = urlparse(url).netloc.lower()
    if any(dom in host for dom in ("youtube.com", "youtu.be", "music.youtube.com")):
        return "youtube"
    if "spotify.com" in host:
        return "spotify"
    if "instagram.com" in host or "instagr.am" in host:
        return "instagram"
    if "ultimate-guitar.com" in host:
        return "ultimate_guitar"
    if "songsterr.com" in host:
        return "songsterr"
    return "manual"


def _split_title_artist(raw_title: str, fallback_artist: str = "") -> tuple[str, str]:
    cleaned = raw_title.strip()
    if " - " in cleaned:
        left, right = cleaned.split(" - ", 1)
        if left.strip() and right.strip():
            return right.strip(), left.strip()
    return cleaned or "Untitled Track", fallback_artist.strip() or "Unknown Artist"


def fetch_oembed_metadata(url: str, platform: PlatformType) -> dict[str, Any]:
    """Fetch public oEmbed metadata for YouTube / Spotify without scraping gated pages."""
    endpoint: str | None = None
    if platform == "youtube":
        endpoint = f"https://www.youtube.com/oembed?url={url}&format=json"
    elif platform == "spotify":
        endpoint = f"https://open.spotify.com/oembed?url={url}"

    if not endpoint:
        return {}

    try:
        with httpx.Client(timeout=6.0, follow_redirects=True) as client:
            resp = client.get(endpoint, headers={"User-Agent": "pianoman/0.1"})
            if resp.status_code == 200:
                return resp.json()
    except Exception:
        return {}
    return {}


def fetch_musicbrainz_hint(title: str, artist: str) -> dict[str, Any]:
    if not title or "untitled" in title.lower():
        return {}
    query = f'recording:"{title}"'
    if artist and "unknown" not in artist.lower():
        query += f' AND artist:"{artist}"'
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get(
                "https://musicbrainz.org/ws/2/recording/",
                params={"query": query, "fmt": "json", "limit": 1},
                headers={"User-Agent": "pianoman/0.1 (local personal guitar notebook)"},
            )
            if resp.status_code != 200:
                return {}
            recordings = resp.json().get("recordings") or []
            if not recordings:
                return {}
            rec = recordings[0]
            releases = rec.get("releases") or []
            album = releases[0].get("title", "") if releases else ""
            date_str = releases[0].get("date", "") if releases else ""
            year = int(date_str[:4]) if len(date_str) >= 4 and date_str[:4].isdigit() else None
            return {
                "title": rec.get("title") or title,
                "album": album,
                "year": year,
            }
    except Exception:
        return {}


def download_audio_ytdlp(
    url: str,
    dest_dir: Path,
    platform: PlatformType,
    search_query: str | None = None,
) -> tuple[Path | None, str]:
    """Download audio stream via yt-dlp + ffmpeg into dest_dir/source.mp3."""
    if not ytdlp_available():
        return None, "yt-dlp package not available."
    if not ffmpeg_available():
        return None, "ffmpeg binary not found; cannot extract audio."

    try:
        import yt_dlp
    except Exception as exc:
        return None, f"Could not import yt_dlp: {exc}"

    target_url = url
    if platform == "spotify":
        if not search_query:
            return None, "Spotify tracks require an audio lookup query; skipped direct DRM stream."
        target_url = f"ytsearch1:{search_query} audio"

    dest_dir.mkdir(parents=True, exist_ok=True)
    out_tpl = str(dest_dir / "source.%(ext)s")
    ydl_opts = {
        "format": "bestaudio/best",
        "outtmpl": out_tpl,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 15,
        "postprocessors": [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "192",
            }
        ],
    }

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([target_url])
        mp3_path = dest_dir / "source.mp3"
        if mp3_path.exists() and mp3_path.stat().st_size > 0:
            suffix_msg = (
                f"Downloaded YouTube audio match for '{search_query}'."
                if platform == "spotify"
                else f"Extracted audio via yt-dlp ({platform})."
            )
            return mp3_path, suffix_msg
        return None, "yt-dlp completed without producing source.mp3."
    except Exception as exc:
        return None, f"Audio extraction blocked or failed ({exc}); created metadata & research dossier instead."


def _apply_audio_intelligence(
    song: SongEntry,
    audio_path: Path,
    run_gemini: bool,
    title_hint: str = "",
    artist_hint: str = "",
) -> None:
    """Run local DSP + optional Gemini transcription against an audio file and enrich song."""
    dsp: DSPAnalysis | None = None
    try:
        dsp = analyze_audio_file(audio_path)
        song.audio_peaks = dsp.peaks
        song.bpm = dsp.bpm
        song.key = dsp.key
        song.provenance.append(
            ProvenanceRecord(
                stage="audio_dsp",
                status="completed",
                detail=(
                    f"Analyzed {dsp.duration_sec:.1f}s audio: {dsp.bpm:.1f} BPM, "
                    f"estimated key {dsp.key}, chords {', '.join(dsp.detected_chords) or 'none'}."
                ),
                confidence=round((dsp.bpm_confidence + dsp.key_confidence) / 2.0, 2),
            )
        )
    except Exception as exc:
        song.provenance.append(
            ProvenanceRecord(
                stage="audio_dsp",
                status="fallback",
                detail=f"Local DSP could not decode audio ({exc}).",
                confidence=None,
            )
        )

    gemini_draft = None
    if run_gemini:
        gemini_draft, gem_prov = analyze_audio_with_gemini(
            audio_path=audio_path,
            title_hint=title_hint or song.title,
            artist_hint=artist_hint or song.artist,
            dsp_bpm=dsp.bpm if dsp else None,
            dsp_key=dsp.key if dsp else None,
        )
        song.provenance.append(gem_prov)
    else:
        song.provenance.append(
            ProvenanceRecord(
                stage="gemini_audio",
                status="skipped",
                detail="Gemini audio transcription skipped by request.",
                confidence=None,
            )
        )

    if gemini_draft:
        if gemini_draft.title and song.title.startswith("Untitled"):
            song.title = gemini_draft.title
        if gemini_draft.artist and "Unknown" in song.artist:
            song.artist = gemini_draft.artist
        if gemini_draft.key:
            song.key = gemini_draft.key
        if gemini_draft.bpm:
            song.bpm = gemini_draft.bpm
        if gemini_draft.time_signature:
            song.time_signature = gemini_draft.time_signature
        if gemini_draft.tuning_name:
            preset = get_tuning_preset(gemini_draft.tuning_name)
            song.tuning_name = preset.name
            song.tuning_notes = preset.notes
        if gemini_draft.capo is not None:
            song.capo = gemini_draft.capo
        if gemini_draft.guitar_type in ("acoustic", "electric", "classical"):
            song.guitar_type = gemini_draft.guitar_type  # type: ignore[assignment]
        if gemini_draft.tone_notes:
            song.tone_notes = gemini_draft.tone_notes
        if gemini_draft.strumming_pattern:
            song.strumming_pattern = gemini_draft.strumming_pattern
        if gemini_draft.sections:
            song.sections = gemini_draft.sections
        all_chords = list(gemini_draft.chords)
        for sec in song.sections:
            for ch in sec.chords:
                if ch not in all_chords:
                    all_chords.append(ch)
        song.chord_voicings = resolve_chord_voicings(all_chords)
    else:
        # Build an honest starter skeleton from DSP-detected chords if no sections exist yet
        chords = dsp.detected_chords if dsp and dsp.detected_chords else ["Am", "F", "C", "G"]
        tab_ascii, events = generate_chord_skeleton_tab(chords, song.tuning_notes)
        song.chord_voicings = resolve_chord_voicings(chords)
        if not song.sections:
            song.sections = [
                SongSection(
                    id="dsp-skeleton",
                    name="DSP Chord Skeleton (Verify by Ear)",
                    kind="verse",
                    bars=max(1, len(chords[:8])),
                    mastered=False,
                    chords=chords[:8],
                    strumming="D - D U - U D U",
                    technique_tags=["dsp_estimate"],
                    lyrics_chords=" ".join(f"[{c}]" for c in chords[:8]),
                    tab_ascii=tab_ascii,
                    events=events,
                    practice_tip="Starter arpeggio skeleton generated from local DSP chord detection. Edit or refine against Ultimate Guitar / Songsterr.",
                )
            ]


def ingest_url_pipeline(store: SongRegistryStore, req: UrlIngestRequest) -> SongEntry:
    url = req.url.strip()
    platform = detect_platform(url)
    provenance: list[ProvenanceRecord] = []

    oembed = fetch_oembed_metadata(url, platform)
    raw_title = str(oembed.get("title") or "")
    author_name = str(oembed.get("author_name") or "")
    thumb_url = oembed.get("thumbnail_url")

    inferred_title, inferred_artist = _split_title_artist(raw_title, author_name)
    title = req.title_hint.strip() or (inferred_title if raw_title else f"{platform.title()} Track")
    artist = req.artist_hint.strip() or inferred_artist

    if oembed:
        provenance.append(
            ProvenanceRecord(
                stage="metadata",
                status="completed",
                detail=f"Fetched {platform} oEmbed metadata ('{raw_title}').",
                confidence=0.9,
            )
        )
    else:
        provenance.append(
            ProvenanceRecord(
                stage="metadata",
                status="fallback" if platform == "instagram" else "estimated",
                detail=(
                    "Instagram blocks unauthenticated oEmbed scraping; used provided hints & URL reference."
                    if platform == "instagram"
                    else f"oEmbed unavailable for {platform}; initialized dossier from URL & user hints."
                ),
                confidence=0.4,
            )
        )

    mb_hint = fetch_musicbrainz_hint(title, artist)
    album = str(mb_hint.get("album") or "")
    year = mb_hint.get("year")

    song_id = store.allocate_song_id(title)
    standard = get_tuning_preset("standard")
    research = build_research_links(title, artist)
    provenance.append(
        ProvenanceRecord(
            stage="web_research",
            status="completed",
            detail="Generated Ultimate Guitar, Songsterr, YouTube, and MusicBrainz search links.",
            confidence=1.0,
        )
    )

    song = SongEntry(
        id=song_id,
        title=title,
        artist=artist,
        album=album,
        year=year,
        guitar_type=req.guitar_type,
        tuning_name=standard.name,
        tuning_notes=standard.notes,
        tags=[platform, "ingested"],
        sources=[
            SourceLink(
                platform=platform,
                url=url,
                title=raw_title or title,
                thumbnail_url=thumb_url,
            )
        ],
        provenance=provenance,
        notes=req.notes.strip(),
        research_links=research,
    )

    audio_path: Path | None = None
    if req.download_audio:
        media_dir = store.song_media_dir(song_id)
        search_q = f"{artist} {title}".strip() if "Unknown" not in artist else title
        audio_path, dl_detail = download_audio_ytdlp(
            url=url,
            dest_dir=media_dir,
            platform=platform,
            search_query=search_q if platform == "spotify" and (raw_title or req.title_hint) else None,
        )
        if audio_path:
            song.audio_url = f"/api/media/{song_id}/{audio_path.name}"
            song.provenance.append(
                ProvenanceRecord(
                    stage="metadata",
                    status="completed",
                    detail=dl_detail,
                    confidence=0.85,
                )
            )
        else:
            song.provenance.append(
                ProvenanceRecord(
                    stage="audio_dsp",
                    status="fallback",
                    detail=dl_detail,
                    confidence=None,
                )
            )

    if audio_path and audio_path.exists():
        _apply_audio_intelligence(
            song=song,
            audio_path=audio_path,
            run_gemini=req.run_gemini,
            title_hint=title,
            artist_hint=artist,
        )
    elif not song.sections:
        skeleton_chords = ["Am", "F", "C", "G"]
        tab_ascii, events = generate_chord_skeleton_tab(skeleton_chords, song.tuning_notes)
        song.chord_voicings = resolve_chord_voicings(skeleton_chords)
        song.sections = [
            SongSection(
                id="starter-draft",
                name="Starter Arrangement (Check Research Links)",
                kind="verse",
                bars=4,
                chords=skeleton_chords,
                strumming="D - D U - U D U",
                technique_tags=["placeholder"],
                lyrics_chords="[Am] [F] [C] [G]",
                tab_ascii=tab_ascii,
                events=events,
                practice_tip="Audio stream was unavailable; open Ultimate Guitar / Songsterr above or upload a local audio bounce to auto-analyze.",
            )
        ]

    # Refresh research links if Gemini refined title/artist
    song.research_links = build_research_links(song.title, song.artist)
    return store.save_song(song)


def ingest_audio_file_pipeline(
    store: SongRegistryStore,
    uploaded_path: Path,
    original_filename: str,
    title: str = "",
    artist: str = "",
    guitar_type: GuitarType = "any",
    run_gemini: bool = True,
) -> SongEntry:
    clean_title = title.strip() or Path(original_filename).stem.replace("_", " ").replace("-", " ").strip() or "Audio Upload"
    clean_artist = artist.strip() or "Personal Bounce"
    song_id = store.allocate_song_id(clean_title)
    media_dir = store.song_media_dir(song_id)

    ext = Path(original_filename).suffix.lower() or ".wav"
    dest_file = media_dir / f"source{ext}"
    shutil.copy2(uploaded_path, dest_file)

    standard = get_tuning_preset("standard")
    song = SongEntry(
        id=song_id,
        title=clean_title,
        artist=clean_artist,
        guitar_type=guitar_type,
        tuning_name=standard.name,
        tuning_notes=standard.notes,
        tags=["audio-upload"],
        audio_url=f"/api/media/{song_id}/{dest_file.name}",
        sources=[
            SourceLink(
                platform="local_audio",
                url="",
                title=original_filename,
            )
        ],
        provenance=[
            ProvenanceRecord(
                stage="web_research",
                status="completed",
                detail="Generated Ultimate Guitar, Songsterr, YouTube, and MusicBrainz search links.",
                confidence=1.0,
            )
        ],
        research_links=build_research_links(clean_title, clean_artist),
    )

    _apply_audio_intelligence(
        song=song,
        audio_path=dest_file,
        run_gemini=run_gemini,
        title_hint=clean_title,
        artist_hint=clean_artist,
    )
    song.research_links = build_research_links(song.title, song.artist)
    return store.save_song(song)


def reanalyze_existing_song(store: SongRegistryStore, song: SongEntry, run_gemini: bool = True) -> SongEntry:
    media_dir = store.song_media_dir(song.id)
    candidates = [p for p in media_dir.glob("source.*") if p.is_file()]
    if not candidates:
        raise FileNotFoundError("No source audio file stored for this song yet.")
    _apply_audio_intelligence(
        song=song,
        audio_path=candidates[0],
        run_gemini=run_gemini,
        title_hint=song.title,
        artist_hint=song.artist,
    )
    return store.save_song(song)
