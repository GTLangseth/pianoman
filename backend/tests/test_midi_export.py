from pathlib import Path

import mido

from app.registry.seeds import build_seed_songs
from app.studio.exporter import build_song_midi


def test_build_song_midi_tracks_and_notes(tmp_path: Path) -> None:
    songs = build_seed_songs()
    song = songs[0]  # House of the Rising Sun
    out_mid = tmp_path / "rising.mid"

    result = build_song_midi(song, out_mid)
    assert result.exists()

    mid = mido.MidiFile(str(result))
    assert mid.type == 1
    assert len(mid.tracks) == 4

    tempo_msgs = [msg for msg in mid.tracks[0] if msg.type == "set_tempo"]
    assert len(tempo_msgs) == 1
    assert round(mido.tempo2bpm(tempo_msgs[0].tempo), 1) == song.bpm

    guitar_notes = [msg for msg in mid.tracks[1] if msg.type == "note_on" and msg.velocity > 0]
    chord_notes = [msg for msg in mid.tracks[2] if msg.type == "note_on" and msg.velocity > 0]
    click_notes = [msg for msg in mid.tracks[3] if msg.type == "note_on" and msg.velocity > 0]

    assert len(guitar_notes) >= 12
    assert len(chord_notes) >= 6
    assert len(click_notes) >= 12
