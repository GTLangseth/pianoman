from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

from app.audio.dsp import transcode_for_gemini
from app.models import ProvenanceRecord, SongSection
from app.registry.tab_parser import parse_ascii_tab

load_dotenv()


def get_gemini_config() -> tuple[str | None, str]:
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip() or None
    model = (os.getenv("GEMINI_MODEL") or "gemini-2.5-flash").strip()
    return api_key, model


@dataclass
class GeminiAudioDraft:
    title: str = ""
    artist: str = ""
    key: str = ""
    bpm: float | None = None
    time_signature: str = ""
    tuning_name: str = ""
    capo: int | None = None
    guitar_type: str = ""
    tone_notes: str = ""
    strumming_pattern: str = ""
    chords: list[str] = field(default_factory=list)
    sections: list[SongSection] = field(default_factory=list)


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def analyze_audio_with_gemini(
    audio_path: Path,
    title_hint: str = "",
    artist_hint: str = "",
    dsp_bpm: float | None = None,
    dsp_key: str | None = None,
) -> tuple[GeminiAudioDraft | None, ProvenanceRecord]:
    """Use Google Gemini native multimodal audio understanding to draft guitar tabs & chords."""
    api_key, model_name = get_gemini_config()
    if not api_key:
        return None, ProvenanceRecord(
            stage="gemini_audio",
            status="skipped",
            detail="GEMINI_API_KEY not configured — ran local DSP and research links instead.",
            confidence=None,
        )

    try:
        from google import genai
        from google.genai import types
    except Exception as exc:
        return None, ProvenanceRecord(
            stage="gemini_audio",
            status="fallback",
            detail=f"google-genai SDK unavailable ({exc}); kept local DSP draft.",
            confidence=None,
        )

    temp_slice = audio_path.parent / ".gemini_slice.mp3"
    upload_path = transcode_for_gemini(audio_path, temp_slice, max_seconds=90)
    mime_map = {
        ".mp3": "audio/mp3",
        ".wav": "audio/wav",
        ".m4a": "audio/mp4",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
        ".webm": "audio/webm",
    }
    mime_type = mime_map.get(upload_path.suffix.lower(), "audio/mp3")

    try:
        audio_bytes = upload_path.read_bytes()
        if len(audio_bytes) > 18 * 1024 * 1024:
            return None, ProvenanceRecord(
                stage="gemini_audio",
                status="skipped",
                detail="Audio slice exceeded 18 MB inline payload limit; kept local DSP analysis.",
                confidence=None,
            )

        context_hints = []
        if title_hint:
            context_hints.append(f"Title hint: {title_hint}")
        if artist_hint:
            context_hints.append(f"Artist hint: {artist_hint}")
        if dsp_bpm:
            context_hints.append(f"Local DSP tempo estimate: {dsp_bpm} BPM")
        if dsp_key:
            context_hints.append(f"Local DSP key estimate: {dsp_key}")
        hint_block = "\n".join(context_hints) or "No prior hints."

        prompt = (
            "You are an expert session guitarist and music transcriber. Listen carefully to this audio "
            "and transcribe a practical, playable guitar arrangement as strict JSON.\n"
            f"{hint_block}\n\n"
            "Return ONLY a JSON object matching this exact schema:\n"
            "{\n"
            '  "title": "string",\n'
            '  "artist": "string",\n'
            '  "key": "string e.g. A minor or G major",\n'
            '  "bpm": number,\n'
            '  "time_signature": "4/4 or 6/8 or 3/4",\n'
            '  "tuning_name": "Standard (EADGBE) | Drop D (DADGBE) | Half-Step Down (Eb) | DADGAD | Open G (DGDGBD) | Open D (DADF#AD)",\n'
            '  "capo": integer 0..9,\n'
            '  "guitar_type": "acoustic | electric | classical",\n'
            '  "tone_notes": "brief amp/pickup/acoustic tone suggestion",\n'
            '  "strumming_pattern": "e.g. D - D U - U D U",\n'
            '  "chords": ["Am", "F", "C", "G"],\n'
            '  "sections": [\n'
            "    {\n"
            '      "id": "verse-1",\n'
            '      "name": "Intro / Verse Riff",\n'
            '      "kind": "intro | verse | chorus | bridge | solo",\n'
            '      "chords": ["Am", "F"],\n'
            '      "strumming": "string",\n'
            '      "technique_tags": ["arpeggio", "h", "b"],\n'
            '      "lyrics_chords": "[Am]ChordPro lyric/cue summary",\n'
            '      "tab_ascii": "6-line standard ASCII guitar tab from e|...| down to E|...| with 16 chars per bar",\n'
            '      "practice_tip": "concise fingering or picking tip"\n'
            "    }\n"
            "  ]\n"
            "}"
        )

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=model_name,
            contents=[
                types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.2,
            ),
        )
        raw_text = response.text or ""
        payload: dict[str, Any] = json.loads(_strip_json_fences(raw_text))

        ts_str = str(payload.get("time_signature") or "4/4")
        beats_per_bar = 6 if ts_str.startswith("6/") else (3 if ts_str.startswith("3/") else 4)

        compiled_sections: list[SongSection] = []
        for idx, sec in enumerate(payload.get("sections") or []):
            if not isinstance(sec, dict):
                continue
            tab_ascii = str(sec.get("tab_ascii") or "").strip("\n")
            events, bars = parse_ascii_tab(tab_ascii, beats_per_bar=beats_per_bar)
            compiled_sections.append(
                SongSection(
                    id=str(sec.get("id") or f"section-{idx + 1}"),
                    name=str(sec.get("name") or f"Section {idx + 1}"),
                    kind=str(sec.get("kind") or "verse"),
                    bars=max(1, bars),
                    mastered=False,
                    chords=[str(c) for c in (sec.get("chords") or [])],
                    strumming=str(sec.get("strumming") or ""),
                    technique_tags=[str(t) for t in (sec.get("technique_tags") or [])],
                    lyrics_chords=str(sec.get("lyrics_chords") or ""),
                    tab_ascii=tab_ascii,
                    events=events,
                    practice_tip=str(sec.get("practice_tip") or ""),
                )
            )

        bpm_val = payload.get("bpm")
        capo_val = payload.get("capo")
        draft = GeminiAudioDraft(
            title=str(payload.get("title") or ""),
            artist=str(payload.get("artist") or ""),
            key=str(payload.get("key") or ""),
            bpm=float(bpm_val) if isinstance(bpm_val, (int, float)) and 25 <= bpm_val <= 260 else None,
            time_signature=ts_str,
            tuning_name=str(payload.get("tuning_name") or ""),
            capo=int(capo_val) if isinstance(capo_val, int) and 0 <= capo_val <= 12 else None,
            guitar_type=str(payload.get("guitar_type") or ""),
            tone_notes=str(payload.get("tone_notes") or ""),
            strumming_pattern=str(payload.get("strumming_pattern") or ""),
            chords=[str(c) for c in (payload.get("chords") or [])],
            sections=compiled_sections,
        )

        return draft, ProvenanceRecord(
            stage="gemini_audio",
            status="completed",
            detail=f"Transcribed {len(compiled_sections)} guitar section(s) via {model_name} native audio.",
            confidence=0.82,
        )
    except Exception as exc:
        return None, ProvenanceRecord(
            stage="gemini_audio",
            status="fallback",
            detail=f"Gemini audio analysis failed ({exc}); fell back to local DSP + skeleton draft.",
            confidence=None,
        )
    finally:
        if temp_slice.exists():
            temp_slice.unlink(missing_ok=True)
