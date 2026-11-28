from __future__ import annotations

import re

from app.models import ChordVoicing, TuningPreset

NOTE_BASE_SEMITONES: dict[str, int] = {
    "C": 0,
    "C#": 1,
    "DB": 1,
    "D": 2,
    "D#": 3,
    "EB": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "GB": 6,
    "G": 7,
    "G#": 8,
    "AB": 8,
    "A": 9,
    "A#": 10,
    "BB": 10,
    "B": 11,
}

NOTE_NAMES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

TUNING_PRESETS: list[TuningPreset] = [
    TuningPreset(
        id="standard",
        name="Standard (EADGBE)",
        short_label="EADGBE",
        notes=["E2", "A2", "D3", "G3", "B3", "E4"],
    ),
    TuningPreset(
        id="drop_d",
        name="Drop D (DADGBE)",
        short_label="DADGBE",
        notes=["D2", "A2", "D3", "G3", "B3", "E4"],
    ),
    TuningPreset(
        id="half_step_down",
        name="Half-Step Down (Eb)",
        short_label="Eb Ab Db Gb Bb Eb",
        notes=["Eb2", "Ab2", "Db3", "Gb3", "Bb3", "Eb4"],
    ),
    TuningPreset(
        id="dadgad",
        name="DADGAD",
        short_label="DADGAD",
        notes=["D2", "A2", "D3", "G3", "A3", "D4"],
    ),
    TuningPreset(
        id="open_g",
        name="Open G (DGDGBD)",
        short_label="DGDGBD",
        notes=["D2", "G2", "D3", "G3", "B3", "D4"],
    ),
    TuningPreset(
        id="open_d",
        name="Open D (DADF#AD)",
        short_label="DADF#AD",
        notes=["D2", "A2", "D3", "F#3", "A3", "D4"],
    ),
]

_NOTE_RE = re.compile(r"^([A-Ga-g])([#b]?)(-?\d+)$")


def note_name_to_midi(note: str) -> int:
    """Convert pitch like 'E2', 'F#3', or 'Eb4' to MIDI note number (C4 = 60)."""
    cleaned = note.strip()
    match = _NOTE_RE.match(cleaned)
    if not match:
        raise ValueError(f"Invalid pitch string: {note!r}")
    letter, accidental, octave_str = match.groups()
    key = f"{letter.upper()}{accidental.upper()}"
    if key not in NOTE_BASE_SEMITONES:
        raise ValueError(f"Unknown pitch class: {key!r}")
    octave = int(octave_str)
    return (octave + 1) * 12 + NOTE_BASE_SEMITONES[key]


def midi_to_note_name(midi: int) -> str:
    """Convert MIDI note number to sharp pitch name such as 'E2' or 'A4'."""
    octave = (midi // 12) - 1
    pc = midi % 12
    return f"{NOTE_NAMES_SHARP[pc]}{octave}"


def fret_to_midi(string_num: int, fret: int, tuning_notes: list[str], capo: int = 0) -> int:
    """Convert string (1=high e .. 6=low E) + fret + capo into MIDI pitch.

    `tuning_notes` is ordered low-to-high: index 0 = string 6 (low E), index 5 = string 1 (high e).
    """
    if string_num < 1 or string_num > 6:
        raise ValueError(f"string_num must be 1..6, got {string_num}")
    if fret < 0:
        raise ValueError(f"fret must be >= 0 for pitch conversion, got {fret}")
    if len(tuning_notes) != 6:
        raise ValueError("tuning_notes must contain exactly 6 strings")
    open_midi = note_name_to_midi(tuning_notes[6 - string_num])
    return open_midi + capo + fret


def get_tuning_preset(name_or_id: str) -> TuningPreset:
    needle = name_or_id.strip().lower()
    for preset in TUNING_PRESETS:
        if preset.id == needle or preset.name.lower() == needle or preset.short_label.lower() == needle:
            return preset
    return TUNING_PRESETS[0]


# Standard-tuning chord voicing library: frets ordered [E, A, D, G, B, e] (-1 = muted, 0 = open)
CHORD_LIBRARY: dict[str, ChordVoicing] = {
    "C": ChordVoicing(name="C", frets=[-1, 3, 2, 0, 1, 0], fingers=[0, 3, 2, 0, 1, 0]),
    "Cm": ChordVoicing(name="Cm", frets=[-1, 3, 5, 5, 4, 3], fingers=[0, 1, 3, 4, 2, 1], base_fret=3, barres=[3]),
    "C7": ChordVoicing(name="C7", frets=[-1, 3, 2, 3, 1, 0], fingers=[0, 3, 2, 4, 1, 0]),
    "Cmaj7": ChordVoicing(name="Cmaj7", frets=[-1, 3, 2, 0, 0, 0], fingers=[0, 3, 2, 0, 0, 0]),
    "Cm7": ChordVoicing(name="Cm7", frets=[-1, 3, 5, 3, 4, 3], fingers=[0, 1, 3, 1, 2, 1], base_fret=3, barres=[3]),
    "Cadd9": ChordVoicing(name="Cadd9", frets=[-1, 3, 2, 0, 3, 3], fingers=[0, 2, 1, 0, 3, 4]),
    "Csus2": ChordVoicing(name="Csus2", frets=[-1, 3, 0, 0, 1, 3], fingers=[0, 2, 0, 0, 1, 4]),
    "C/G": ChordVoicing(name="C/G", frets=[3, 3, 2, 0, 1, 0], fingers=[3, 4, 2, 0, 1, 0]),
    "C5": ChordVoicing(name="C5", frets=[-1, 3, 5, 5, -1, -1], fingers=[0, 1, 3, 4, 0, 0], base_fret=3),
    "C#m": ChordVoicing(name="C#m", frets=[-1, 4, 6, 6, 5, 4], fingers=[0, 1, 3, 4, 2, 1], base_fret=4, barres=[4]),
    "D": ChordVoicing(name="D", frets=[-1, -1, 0, 2, 3, 2], fingers=[0, 0, 0, 1, 3, 2]),
    "Dm": ChordVoicing(name="Dm", frets=[-1, -1, 0, 2, 3, 1], fingers=[0, 0, 0, 2, 3, 1]),
    "D7": ChordVoicing(name="D7", frets=[-1, -1, 0, 2, 1, 2], fingers=[0, 0, 0, 2, 1, 3]),
    "Dmaj7": ChordVoicing(name="Dmaj7", frets=[-1, -1, 0, 2, 2, 2], fingers=[0, 0, 0, 1, 1, 1], barres=[2]),
    "Dm7": ChordVoicing(name="Dm7", frets=[-1, -1, 0, 2, 1, 1], fingers=[0, 0, 0, 2, 1, 1], barres=[1]),
    "Dsus2": ChordVoicing(name="Dsus2", frets=[-1, -1, 0, 2, 3, 0], fingers=[0, 0, 0, 1, 3, 0]),
    "Dsus4": ChordVoicing(name="Dsus4", frets=[-1, -1, 0, 2, 3, 3], fingers=[0, 0, 0, 1, 2, 3]),
    "D/F#": ChordVoicing(name="D/F#", frets=[2, -1, 0, 2, 3, 2], fingers=[1, 0, 0, 2, 4, 3]),
    "D5": ChordVoicing(name="D5", frets=[-1, -1, 0, 2, 3, -1], fingers=[0, 0, 0, 1, 2, 0]),
    "Dsus2/A": ChordVoicing(name="Dsus2/A", frets=[-1, 0, 0, 2, 3, 0], fingers=[0, 0, 0, 1, 2, 0]),
    "Eb": ChordVoicing(name="Eb", frets=[-1, 6, 8, 8, 8, 6], fingers=[0, 1, 2, 3, 4, 1], base_fret=6, barres=[6]),
    "E": ChordVoicing(name="E", frets=[0, 2, 2, 1, 0, 0], fingers=[0, 2, 3, 1, 0, 0]),
    "Em": ChordVoicing(name="Em", frets=[0, 2, 2, 0, 0, 0], fingers=[0, 2, 3, 0, 0, 0]),
    "E7": ChordVoicing(name="E7", frets=[0, 2, 0, 1, 0, 0], fingers=[0, 2, 0, 1, 0, 0]),
    "Emaj7": ChordVoicing(name="Emaj7", frets=[0, 2, 1, 1, 0, 0], fingers=[0, 3, 1, 2, 0, 0]),
    "Em7": ChordVoicing(name="Em7", frets=[0, 2, 2, 0, 3, 0], fingers=[0, 1, 2, 0, 3, 0]),
    "Esus4": ChordVoicing(name="Esus4", frets=[0, 2, 2, 2, 0, 0], fingers=[0, 1, 2, 3, 0, 0]),
    "E5": ChordVoicing(name="E5", frets=[0, 2, 2, -1, -1, -1], fingers=[0, 1, 2, 0, 0, 0]),
    "F": ChordVoicing(name="F", frets=[1, 3, 3, 2, 1, 1], fingers=[1, 3, 4, 2, 1, 1], barres=[1]),
    "Fm": ChordVoicing(name="Fm", frets=[1, 3, 3, 1, 1, 1], fingers=[1, 3, 4, 1, 1, 1], barres=[1]),
    "Fmaj7": ChordVoicing(name="Fmaj7", frets=[-1, -1, 3, 2, 1, 0], fingers=[0, 0, 3, 2, 1, 0]),
    "F7": ChordVoicing(name="F7", frets=[1, 3, 1, 2, 1, 1], fingers=[1, 3, 1, 2, 1, 1], barres=[1]),
    "Fm7": ChordVoicing(name="Fm7", frets=[1, 3, 1, 1, 1, 1], fingers=[1, 3, 1, 1, 1, 1], barres=[1]),
    "F5": ChordVoicing(name="F5", frets=[1, 3, 3, -1, -1, -1], fingers=[1, 3, 4, 0, 0, 0]),
    "F#m": ChordVoicing(name="F#m", frets=[2, 4, 4, 2, 2, 2], fingers=[1, 3, 4, 1, 1, 1], base_fret=2, barres=[2]),
    "F#m7": ChordVoicing(name="F#m7", frets=[2, 4, 2, 2, 2, 2], fingers=[1, 3, 1, 1, 1, 1], base_fret=2, barres=[2]),
    "G": ChordVoicing(name="G", frets=[3, 2, 0, 0, 0, 3], fingers=[2, 1, 0, 0, 0, 3]),
    "Gm": ChordVoicing(name="Gm", frets=[3, 5, 5, 3, 3, 3], fingers=[1, 3, 4, 1, 1, 1], base_fret=3, barres=[3]),
    "G7": ChordVoicing(name="G7", frets=[3, 2, 0, 0, 0, 1], fingers=[3, 2, 0, 0, 0, 1]),
    "Gmaj7": ChordVoicing(name="Gmaj7", frets=[3, 2, 0, 0, 0, 2], fingers=[3, 1, 0, 0, 0, 2]),
    "Gm7": ChordVoicing(name="Gm7", frets=[3, 5, 3, 3, 3, 3], fingers=[1, 3, 1, 1, 1, 1], base_fret=3, barres=[3]),
    "Gsus4": ChordVoicing(name="Gsus4", frets=[3, 3, 0, 0, 1, 3], fingers=[2, 3, 0, 0, 1, 4]),
    "G/B": ChordVoicing(name="G/B", frets=[-1, 2, 0, 0, 3, 3], fingers=[0, 1, 0, 0, 3, 4]),
    "G5": ChordVoicing(name="G5", frets=[3, 5, 5, -1, -1, -1], fingers=[1, 3, 4, 0, 0, 0], base_fret=3),
    "Ab": ChordVoicing(name="Ab", frets=[4, 6, 6, 5, 4, 4], fingers=[1, 3, 4, 2, 1, 1], base_fret=4, barres=[4]),
    "A": ChordVoicing(name="A", frets=[-1, 0, 2, 2, 2, 0], fingers=[0, 0, 1, 2, 3, 0]),
    "Am": ChordVoicing(name="Am", frets=[-1, 0, 2, 2, 1, 0], fingers=[0, 0, 2, 3, 1, 0]),
    "A7": ChordVoicing(name="A7", frets=[-1, 0, 2, 0, 2, 0], fingers=[0, 0, 1, 0, 2, 0]),
    "Amaj7": ChordVoicing(name="Amaj7", frets=[-1, 0, 2, 1, 2, 0], fingers=[0, 0, 2, 1, 3, 0]),
    "Am7": ChordVoicing(name="Am7", frets=[-1, 0, 2, 0, 1, 0], fingers=[0, 0, 2, 0, 1, 0]),
    "Asus2": ChordVoicing(name="Asus2", frets=[-1, 0, 2, 2, 0, 0], fingers=[0, 0, 1, 2, 0, 0]),
    "Asus4": ChordVoicing(name="Asus4", frets=[-1, 0, 2, 2, 3, 0], fingers=[0, 0, 1, 2, 3, 0]),
    "A5": ChordVoicing(name="A5", frets=[-1, 0, 2, 2, -1, -1], fingers=[0, 0, 1, 2, 0, 0]),
    "Bb": ChordVoicing(name="Bb", frets=[-1, 1, 3, 3, 3, 1], fingers=[0, 1, 2, 3, 4, 1], barres=[1]),
    "B": ChordVoicing(name="B", frets=[-1, 2, 4, 4, 4, 2], fingers=[0, 1, 2, 3, 4, 1], base_fret=2, barres=[2]),
    "Bm": ChordVoicing(name="Bm", frets=[-1, 2, 4, 4, 3, 2], fingers=[0, 1, 3, 4, 2, 1], base_fret=2, barres=[2]),
    "B7": ChordVoicing(name="B7", frets=[-1, 2, 1, 2, 0, 2], fingers=[0, 2, 1, 3, 0, 4]),
    "Bm7": ChordVoicing(name="Bm7", frets=[-1, 2, 4, 2, 3, 2], fingers=[0, 1, 3, 1, 2, 1], base_fret=2, barres=[2]),
    "B5": ChordVoicing(name="B5", frets=[-1, 2, 4, 4, -1, -1], fingers=[0, 1, 3, 4, 0, 0], base_fret=2),
}

_ALIASES: dict[str, str] = {
    "CM": "C",
    "CMAJ": "C",
    "AMIN": "Am",
    "A-": "Am",
    "EMIN": "Em",
    "EMIN7": "Em7",
    "DMIN": "Dm",
    "BMIN": "Bm",
    "FSHARPM": "F#m",
    "CSHARPM": "C#m",
}


def normalize_chord_name(name: str) -> str:
    cleaned = name.strip()
    if cleaned in CHORD_LIBRARY:
        return cleaned
    upper = cleaned.upper()
    if upper in _ALIASES:
        return _ALIASES[upper]
    # Try case-insensitive match against CHORD_LIBRARY keys
    for key in CHORD_LIBRARY:
        if key.lower() == cleaned.lower():
            return key
    return cleaned


def resolve_chord_voicings(chord_names: list[str]) -> list[ChordVoicing]:
    seen: set[str] = set()
    voicings: list[ChordVoicing] = []
    for raw in chord_names:
        norm = normalize_chord_name(raw)
        if not norm or norm in seen:
            continue
        if norm in CHORD_LIBRARY:
            seen.add(norm)
            voicings.append(CHORD_LIBRARY[norm])
    return voicings
