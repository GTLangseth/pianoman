from __future__ import annotations

import shutil
import subprocess
from datetime import datetime
from pathlib import Path

import mido

from app.audio.dsp import transcode_to_wav
from app.models import ExportGarageBandResponse, SongEntry
from app.registry.music_theory import CHORD_LIBRARY, fret_to_midi, normalize_chord_name

TICKS_PER_BEAT = 480


def garageband_installed() -> bool:
    return Path("/Applications/GarageBand.app").exists()


def _parse_time_signature(ts: str) -> tuple[int, int]:
    try:
        num_s, den_s = ts.strip().split("/", 1)
        return max(1, int(num_s)), max(1, int(den_s))
    except Exception:
        return 4, 4


def _events_to_track(
    track: mido.MidiTrack,
    events: list[tuple[int, str, int, int, int]],
) -> None:
    """Sort absolute-tick MIDI events and append delta-timed messages to a track."""
    # Sort so note_off precedes note_on at identical ticks
    events.sort(key=lambda item: (item[0], 0 if item[1] == "note_off" else 1, item[3]))
    last_tick = 0
    for abs_tick, msg_type, channel, note, velocity in events:
        delta = max(0, abs_tick - last_tick)
        last_tick = abs_tick
        track.append(
            mido.Message(
                msg_type,
                channel=channel,
                note=max(0, min(127, note)),
                velocity=max(0, min(127, velocity)),
                time=delta,
            )
        )


def build_song_midi(song: SongEntry, out_path: Path) -> Path:
    """Generate a 4-track Type 1 MIDI file: Tempo/Markers, Guitar Tab, Chord Guide, Click Track."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    mid = mido.MidiFile(type=1, ticks_per_beat=TICKS_PER_BEAT)

    num, den = _parse_time_signature(song.time_signature)
    beats_per_bar = num

    # Track 0: Tempo, Time Signature, and Section Markers
    meta_track = mido.MidiTrack()
    meta_track.append(mido.MetaMessage("track_name", name=f"{song.title} Tempo", time=0))
    meta_track.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(song.bpm), time=0))
    meta_track.append(
        mido.MetaMessage(
            "time_signature",
            numerator=num,
            denominator=den,
            clocks_per_click=24,
            notated_32nd_notes_per_beat=8,
            time=0,
        )
    )

    guitar_events: list[tuple[int, str, int, int, int]] = []
    chord_events: list[tuple[int, str, int, int, int]] = []

    cursor_beats = 0.0
    last_meta_tick = 0

    for sec in song.sections:
        sec_start_tick = int(round(cursor_beats * TICKS_PER_BEAT))
        meta_delta = max(0, sec_start_tick - last_meta_tick)
        last_meta_tick = sec_start_tick
        meta_track.append(mido.MetaMessage("marker", text=sec.name, time=meta_delta))

        for ev in sec.events:
            ev_tick = int(round((cursor_beats + ev.beat) * TICKS_PER_BEAT))
            dur_ticks = max(60, int(round(ev.duration * TICKS_PER_BEAT)))
            for note in ev.notes:
                if note.fret < 0:
                    continue
                try:
                    midi_note = fret_to_midi(
                        string_num=note.string,
                        fret=note.fret,
                        tuning_notes=song.tuning_notes,
                        capo=song.capo,
                    )
                except ValueError:
                    continue
                velocity = 82 if note.technique != "pm" else 64
                guitar_events.append((ev_tick, "note_on", 0, midi_note, velocity))
                guitar_events.append((ev_tick + dur_ticks, "note_off", 0, midi_note, 0))

        # Chord guide pad per chord inside section
        sec_bars = max(1, sec.bars)
        sec_chords = sec.chords or []
        if sec_chords:
            beats_each = (sec_bars * beats_per_bar) / len(sec_chords)
            for idx, ch_raw in enumerate(sec_chords):
                voicing = CHORD_LIBRARY.get(normalize_chord_name(ch_raw))
                if not voicing:
                    continue
                ch_tick = int(round((cursor_beats + idx * beats_each) * TICKS_PER_BEAT))
                ch_dur = max(120, int(round(beats_each * TICKS_PER_BEAT)) - 20)
                for low_idx, fret_val in enumerate(voicing.frets):
                    if fret_val < 0:
                        continue
                    str_num = 6 - low_idx
                    try:
                        midi_note = fret_to_midi(str_num, fret_val, song.tuning_notes, song.capo)
                    except ValueError:
                        continue
                    chord_events.append((ch_tick, "note_on", 1, midi_note, 58))
                    chord_events.append((ch_tick + ch_dur, "note_off", 1, midi_note, 0))

        cursor_beats += float(sec_bars * beats_per_bar)

    total_bars = max(4, int(round(cursor_beats / max(1, beats_per_bar))))
    total_beats = total_bars * beats_per_bar
    meta_track.append(mido.MetaMessage("end_of_track", time=0))
    mid.tracks.append(meta_track)

    # Track 1: Guitar Tab
    guitar_track = mido.MidiTrack()
    guitar_track.append(mido.MetaMessage("track_name", name="Guitar Tab", time=0))
    program_num = 27 if song.guitar_type == "electric" else (24 if song.guitar_type == "classical" else 25)
    guitar_track.append(mido.Message("program_change", channel=0, program=program_num, time=0))
    _events_to_track(guitar_track, guitar_events)
    guitar_track.append(mido.MetaMessage("end_of_track", time=0))
    mid.tracks.append(guitar_track)

    # Track 2: Chord Guide
    chord_track = mido.MidiTrack()
    chord_track.append(mido.MetaMessage("track_name", name="Chord Guide", time=0))
    chord_track.append(mido.Message("program_change", channel=1, program=89, time=0))
    _events_to_track(chord_track, chord_events)
    chord_track.append(mido.MetaMessage("end_of_track", time=0))
    mid.tracks.append(chord_track)

    # Track 3: Click Track (GM Percussion channel 9)
    click_track = mido.MidiTrack()
    click_track.append(mido.MetaMessage("track_name", name="Click Track", time=0))
    click_events: list[tuple[int, str, int, int, int]] = []
    for beat_idx in range(total_beats):
        tick = beat_idx * TICKS_PER_BEAT
        is_downbeat = (beat_idx % beats_per_bar) == 0
        woodblock_note = 76 if is_downbeat else 77
        vel = 100 if is_downbeat else 72
        click_events.append((tick, "note_on", 9, woodblock_note, vel))
        click_events.append((tick + 80, "note_off", 9, woodblock_note, 0))
    _events_to_track(click_track, click_events)
    click_track.append(mido.MetaMessage("end_of_track", time=0))
    mid.tracks.append(click_track)

    mid.save(str(out_path))
    return out_path


def export_garageband_bundle(
    song: SongEntry,
    song_media_dir: Path,
    exports_root: Path,
    take_ids: list[str] | None = None,
    include_backing: bool = True,
    open_in_garageband: bool = False,
    reveal_in_finder: bool = False,
) -> ExportGarageBandResponse:
    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    bundle_dir = (exports_root / f"{song.id}_{timestamp}").resolve()
    bundle_dir.mkdir(parents=True, exist_ok=True)

    midi_path = bundle_dir / f"{song.id}.mid"
    build_song_midi(song, midi_path)

    wav_files: list[str] = []
    selected_takes = (
        [t for t in song.takes if t.id in set(take_ids)]
        if take_ids is not None
        else list(song.takes)
    )
    for take in selected_takes:
        src_name = Path(take.wav_path or take.audio_url).name
        src_path = song_media_dir / src_name
        if not src_path.exists():
            continue
        dst_wav = bundle_dir / f"{take.id}.wav"
        if src_path.suffix.lower() == ".wav":
            shutil.copy2(src_path, dst_wav)
            wav_files.append(dst_wav.name)
        elif transcode_to_wav(src_path, dst_wav):
            wav_files.append(dst_wav.name)

    if include_backing:
        backing_candidates = [p for p in song_media_dir.glob("source.*") if p.is_file()]
        if backing_candidates:
            backing_wav = bundle_dir / "backing.wav"
            if transcode_to_wav(backing_candidates[0], backing_wav):
                wav_files.append(backing_wav.name)

    notes_path = bundle_dir / "SESSION_NOTES.txt"
    section_lines = "\n".join(
        f"  - {sec.name} ({sec.bars} bars) | Chords: {', '.join(sec.chords) or '-'}"
        for sec in song.sections
    )
    notes_content = (
        f"pianoman GarageBand Session Bundle\n"
        f"===================================\n"
        f"Song:           {song.title} — {song.artist}\n"
        f"Tempo:          {song.bpm} BPM ({song.time_signature})\n"
        f"Key:            {song.key}\n"
        f"Tuning:         {song.tuning_name} ({' '.join(song.tuning_notes)})\n"
        f"Capo:           Fret {song.capo}\n"
        f"Tone Notes:     {song.tone_notes or '-'}\n\n"
        f"Sections:\n{section_lines or '  (none)'}\n\n"
        f"Files Included:\n"
        f"  - {midi_path.name} (4-track Type 1 MIDI: Tempo/Markers, Guitar Tab, Chord Guide, Click)\n"
        + "".join(f"  - {w} (44.1 kHz 16-bit PCM WAV)\n" for w in wav_files)
        + "\nGarageBand Import Steps:\n"
        + f"  1. Open {midi_path.name} in GarageBand (it sets {song.bpm} BPM, {song.time_signature}, and section markers).\n"
        + "  2. Drag any exported .wav takes or backing.wav onto new Audio Tracks aligned at Bar 1.\n"
    )
    notes_path.write_text(notes_content, encoding="utf-8")

    opened_gb = False
    revealed = False
    if open_in_garageband and garageband_installed():
        proc = subprocess.run(
            ["open", "-a", "GarageBand", str(midi_path)],
            check=False,
        )
        opened_gb = proc.returncode == 0
    if reveal_in_finder:
        proc = subprocess.run(["open", "-R", str(bundle_dir)], check=False)
        revealed = proc.returncode == 0

    return ExportGarageBandResponse(
        export_dir=str(bundle_dir),
        midi_path=str(midi_path),
        midi_download_url=f"/api/songs/{song.id}/export/midi",
        wav_files=wav_files,
        session_notes_path=str(notes_path),
        opened_garageband=opened_gb,
        revealed_in_finder=revealed,
        message=(
            f"Exported {midi_path.name}"
            + (f" + {len(wav_files)} WAV file(s)" if wav_files else "")
            + f" to {bundle_dir.name}."
        ),
    )
