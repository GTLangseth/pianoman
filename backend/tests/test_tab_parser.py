from app.registry.music_theory import (
    TUNING_PRESETS,
    fret_to_midi,
    get_tuning_preset,
    midi_to_note_name,
    note_name_to_midi,
)
from app.registry.tab_parser import (
    extract_chords_from_text,
    generate_chord_skeleton_tab,
    parse_ascii_tab,
)


def test_midi_pitch_and_capo_math() -> None:
    std = get_tuning_preset("standard")
    dadgad = get_tuning_preset("dadgad")

    assert note_name_to_midi("E2") == 40
    assert note_name_to_midi("A4") == 69
    assert midi_to_note_name(69) == "A4"

    # String 6 open in Standard = E2 (40), String 1 open = E4 (64)
    assert fret_to_midi(6, 0, std.notes, capo=0) == 40
    assert fret_to_midi(1, 0, std.notes, capo=0) == 64

    # Capo 2 on String 6 fret 3 (G shape root) = A2 (45)
    assert fret_to_midi(6, 3, std.notes, capo=2) == 45

    # DADGAD string 6 open = D2 (38), string 2 open = A3 (57), string 1 open = D4 (62)
    assert fret_to_midi(6, 0, dadgad.notes, capo=0) == 38
    assert fret_to_midi(2, 0, dadgad.notes, capo=0) == 57
    assert fret_to_midi(1, 0, dadgad.notes, capo=0) == 62
    assert len(TUNING_PRESETS) == 6


def test_parse_two_digit_frets_techniques_and_bars() -> None:
    tab = """
  Am                C
e|------10h12p10----|----x---7b9------|
B|----12------------|----1---8--------|
G|--14--------------|----0---5/7------|
D|------------------|----2------------|
A|--0---------------|----3------------|
E|------------------|-----------------|
""".strip("\n")

    events, bars = parse_ascii_tab(tab, beats_per_bar=4)
    assert bars == 2
    assert len(events) >= 7

    frets_seen = {(n.string, n.fret, n.technique) for ev in events for n in ev.notes}
    assert (1, 10, "h") in frets_seen
    assert (1, 12, "p") in frets_seen
    assert (3, 14, None) in frets_seen
    assert (1, -1, "x") in frets_seen
    assert (1, 7, "b") in frets_seen
    assert (3, 5, "/") in frets_seen


def test_extract_chords_and_skeleton_generation() -> None:
    chords = extract_chords_from_text("[G]Line one [D/F#]line two [Em7]line three [Cadd9]end")
    assert chords == ["G", "D/F#", "Em7", "Cadd9"]

    tab_ascii, events = generate_chord_skeleton_tab(chords)
    assert "e|" in tab_ascii
    assert "E|" in tab_ascii
    assert len(events) == 16  # 4 bars * 4 beats (1 strum + 3 arp notes)
