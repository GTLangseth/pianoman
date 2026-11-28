from __future__ import annotations

import re

from app.models import TabEvent, TabNote
from app.registry.music_theory import CHORD_LIBRARY, normalize_chord_name

_TAB_LINE_RE = re.compile(
    r"^\s*(?:[A-Ga-g][#b]?\d?\s*)?\|[A-Za-z0-9\-/\\~^()*.\[\]\s|]+\|?\s*$"
)
_STRICT_BODY_CHARS_RE = re.compile(r"^[\-0-9xXhHpPbBsS/\\~^()*.\s|]+$")
_CHORDPRO_RE = re.compile(r"\[([A-G][#b]?(?:maj|min|m|dim|aug|sus|add)?[0-9]*(?:/[A-G][#b]?)?)\]")
_STANDALONE_CHORD_RE = re.compile(
    r"\b([A-G][#b]?(?:maj7|maj|min7|m7|m|7|sus2|sus4|add9|dim|aug|5)?(?:/[A-G][#b]?)?)\b"
)
_TECHNIQUE_CHARS = set("hp/\\b~^")


def _is_tab_line(line: str) -> bool:
    stripped = line.strip()
    if "|" not in stripped or "-" not in stripped:
        return False
    if not _TAB_LINE_RE.match(stripped):
        return False
    after_pipe = stripped.split("|", 1)[1]
    return bool(_STRICT_BODY_CHARS_RE.match(after_pipe))


def _strip_string_label(line: str) -> str:
    idx = line.find("|")
    if idx == -1:
        return line
    return line[idx + 1 :]


def _find_bar_splits(bodies: list[str]) -> list[int]:
    max_len = max(len(b) for b in bodies)
    padded = [b.ljust(max_len, "-") for b in bodies]
    splits: list[int] = []
    for col in range(max_len):
        pipe_count = sum(1 for row in padded if row[col] == "|")
        if pipe_count >= 4:
            splits.append(col)
    return splits


def _extract_chord_markers(header_line: str, body_offset: int) -> list[tuple[int, str]]:
    """Find chord symbols positioned on a header line right above a tab block."""
    markers: list[tuple[int, str]] = []
    for match in re.finditer(r"[^\s|]+", header_line):
        token = match.group(0).strip("[]")
        norm = normalize_chord_name(token)
        if norm in CHORD_LIBRARY or _STANDALONE_CHORD_RE.fullmatch(token):
            rel_col = max(0, match.start() - body_offset)
            markers.append((rel_col, norm))
    return markers


def parse_ascii_tab(tab_ascii: str, beats_per_bar: int = 4) -> tuple[list[TabEvent], int]:
    """Parse 6-string ASCII guitar tab into beat-timed TabEvents and bar count."""
    if not tab_ascii.strip():
        return [], 0

    lines = tab_ascii.splitlines()
    blocks: list[tuple[str | None, list[str]]] = []
    i = 0
    while i < len(lines):
        if _is_tab_line(lines[i]):
            group: list[str] = []
            prev_header = lines[i - 1] if i > 0 and not _is_tab_line(lines[i - 1]) else None
            while i < len(lines) and _is_tab_line(lines[i]) and len(group) < 6:
                group.append(lines[i])
                i += 1
            if len(group) == 6:
                blocks.append((prev_header, group))
        else:
            i += 1

    if not blocks:
        return [], 0

    events: list[TabEvent] = []
    total_bars = 0

    for header_line, raw_group in blocks:
        first_pipe_offsets = [row.find("|") for row in raw_group]
        header_offset = (first_pipe_offsets[0] + 1) if first_pipe_offsets[0] >= 0 else 0
        bodies = [_strip_string_label(row) for row in raw_group]
        max_len = max(len(b) for b in bodies)
        padded = [b.ljust(max_len, "-") for b in bodies]

        chord_markers = (
            _extract_chord_markers(header_line, header_offset) if header_line else []
        )

        # Split bodies at barlines into segments [start_col, end_col)
        splits = _find_bar_splits(padded)
        segments: list[tuple[int, int]] = []
        cursor = 0
        for sp in splits:
            if sp > cursor:
                segments.append((cursor, sp))
            cursor = sp + 1
        if cursor < max_len:
            # Ignore trailing empty dashes after the closing barline
            tail = [row[cursor:] for row in padded]
            if any(any(ch.isdigit() or ch in "xX" for ch in row) for row in tail):
                segments.append((cursor, max_len))

        if not segments:
            segments = [(0, max_len)]

        for seg_start, seg_end in segments:
            seg_width = max(1, seg_end - seg_start)
            bar_start_beat = float(total_bars * beats_per_bar)
            bar_events_raw: list[tuple[float, list[TabNote], str | None]] = []
            skip_cells: set[tuple[int, int]] = set()

            for abs_col in range(seg_start, seg_end):
                notes_at_col: list[TabNote] = []
                for s_idx in range(6):
                    if (s_idx, abs_col) in skip_cells:
                        continue
                    ch = padded[s_idx][abs_col]
                    string_num = s_idx + 1  # top line = string 1 (high e), bottom = string 6 (low E)

                    if ch in ("x", "X"):
                        notes_at_col.append(TabNote(string=string_num, fret=-1, technique="x"))
                        continue

                    if ch.isdigit():
                        next_col = abs_col + 1
                        if next_col < seg_end and padded[s_idx][next_col].isdigit():
                            fret_val = int(ch + padded[s_idx][next_col])
                            skip_cells.add((s_idx, next_col))
                            tech_col = next_col + 1
                        else:
                            fret_val = int(ch)
                            tech_col = abs_col + 1

                        if fret_val > 24:
                            # Treat concatenated single digits as separate single-digit frets if >24
                            fret_val = int(ch)
                            skip_cells.discard((s_idx, abs_col + 1))
                            tech_col = abs_col + 1

                        technique: str | None = None
                        if tech_col < seg_end and padded[s_idx][tech_col] in _TECHNIQUE_CHARS:
                            technique = padded[s_idx][tech_col]

                        notes_at_col.append(
                            TabNote(string=string_num, fret=fret_val, technique=technique)
                        )

                if notes_at_col:
                    rel_col = abs_col - seg_start
                    beat_offset = round((rel_col / seg_width) * beats_per_bar * 8.0) / 8.0
                    beat = round(bar_start_beat + min(float(beats_per_bar) - 0.125, beat_offset), 3)

                    chord_label: str | None = None
                    for m_col, m_name in chord_markers:
                        if abs(m_col - abs_col) <= 2:
                            chord_label = m_name
                            break

                    bar_events_raw.append((beat, notes_at_col, chord_label))

            # Assign durations inside this bar
            bar_end_beat = bar_start_beat + float(beats_per_bar)
            for idx, (beat, notes, chord_label) in enumerate(bar_events_raw):
                if idx + 1 < len(bar_events_raw):
                    next_beat = bar_events_raw[idx + 1][0]
                else:
                    next_beat = bar_end_beat
                duration = max(0.125, min(float(beats_per_bar), round(next_beat - beat, 3)))
                events.append(
                    TabEvent(
                        beat=beat,
                        duration=duration,
                        notes=notes,
                        chord=chord_label,
                    )
                )

            total_bars += 1

    return events, max(total_bars, 1 if events else 0)


def extract_chords_from_text(text: str) -> list[str]:
    """Extract unique ordered chord names from ChordPro [C] tokens or chord lines."""
    if not text.strip():
        return []

    found: list[str] = []
    seen: set[str] = set()

    # First check ChordPro [Chord] syntax
    for match in _CHORDPRO_RE.finditer(text):
        norm = normalize_chord_name(match.group(1))
        if norm not in seen:
            seen.add(norm)
            found.append(norm)

    if found:
        return found

    # Fallback: check lines that look mostly like chord annotations (not lyric sentences)
    for line in text.splitlines():
        tokens = [tok.strip("[](),|") for tok in line.split()]
        if not tokens:
            continue
        chord_tokens = [
            normalize_chord_name(tok)
            for tok in tokens
            if normalize_chord_name(tok) in CHORD_LIBRARY
        ]
        if len(chord_tokens) >= 1 and len(chord_tokens) >= len(tokens) * 0.6:
            for c in chord_tokens:
                if c not in seen:
                    seen.add(c)
                    found.append(c)

    return found


def generate_chord_skeleton_tab(
    chords: list[str],
    tuning_notes: list[str] | None = None,
    beats_per_bar: int = 4,
) -> tuple[str, list[TabEvent]]:
    """Build a playable 6-string starter arpeggio + strum ASCII tab from chord names."""
    del tuning_notes  # chord shapes in CHORD_LIBRARY are standard-relative starter skeletons
    clean_chords = [normalize_chord_name(c) for c in chords if c.strip()]
    if not clean_chords:
        clean_chords = ["Am", "F", "C", "G"]

    string_labels = ["e", "B", "G", "D", "A", "E"]
    rows = [f"{lbl}|" for lbl in string_labels]
    header_parts: list[str] = ["  "]

    for chord_name in clean_chords[:8]:
        voicing = CHORD_LIBRARY.get(chord_name, CHORD_LIBRARY["C"])
        # frets is [E(5), A(4), D(3), G(2), B(1), e(0)]
        # Pick bass note + 3 upper strings for a clear 4-beat bar (16 cols)
        playable = [idx for idx, f in enumerate(voicing.frets) if f >= 0]
        bass_idx = playable[0] if playable else 0
        high_indices = playable[1:4] if len(playable) > 3 else (playable * 3)[:3]

        # Build 16-column bar: beat 1 = full strum, beats 2/3/4 = arpeggio
        bar_cols = [["-" for _ in range(16)] for _ in range(6)]
        # Beat 1 (col 0): chord strum
        for low_idx, fret_val in enumerate(voicing.frets):
            top_row = 5 - low_idx
            val_str = "x" if fret_val < 0 else str(fret_val)
            for k, ch in enumerate(val_str):
                if k < 16:
                    bar_cols[top_row][k] = ch

        # Beats 2, 3, 4 (cols 4, 8, 12): arpeggiate bass / mid / high
        arp_targets = [
            (4, bass_idx),
            (8, high_indices[0] if len(high_indices) > 0 else bass_idx),
            (12, high_indices[-1] if len(high_indices) > 0 else bass_idx),
        ]
        for col_pos, low_idx in arp_targets:
            top_row = 5 - low_idx
            fret_val = max(0, voicing.frets[low_idx])
            val_str = str(fret_val)
            for k, ch in enumerate(val_str):
                if col_pos + k < 16:
                    bar_cols[top_row][col_pos + k] = ch

        for r_idx in range(6):
            rows[r_idx] += "".join(bar_cols[r_idx]) + "|"

        header_parts.append(chord_name.ljust(17))

    tab_ascii = "\n".join(["".join(header_parts).rstrip(), *rows])
    events, _ = parse_ascii_tab(tab_ascii, beats_per_bar=beats_per_bar)
    return tab_ascii, events
