import io
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from scipy.io import wavfile

from app.main import create_app


def _make_wav_bytes(duration_sec: float = 3.0, freq: float = 220.0) -> bytes:
    sr = 22050
    t = np.linspace(0.0, duration_sec, int(sr * duration_sec), endpoint=False)
    env = np.exp(-6.0 * np.mod(t, 0.5))
    wave = (0.7 * np.sin(2.0 * np.pi * freq * t) * env).astype(np.float32)
    pcm16 = np.int16(np.clip(wave, -1.0, 1.0) * 32767)
    buf = io.BytesIO()
    wavfile.write(buf, sr, pcm16)
    return buf.getvalue()


def test_api_registry_ingest_takes_and_exports(tmp_path: Path) -> None:
    app = create_app(library_root=tmp_path)
    client = TestClient(app)

    # Health & seeded songs
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["song_count"] == 4

    # Live architecture snapshot
    arch = client.get("/api/architecture")
    assert arch.status_code == 200
    arch_data = arch.json()
    assert arch_data["stats"]["song_count"] == 4
    assert len(arch_data["nodes"]) >= 10
    assert len(arch_data["edges"]) >= 10
    route_paths = {r["path"] for r in arch_data["routes"]}
    assert "/api/architecture" in route_paths
    assert "/api/songs" in route_paths
    assert len(arch_data["components"]) >= 10
    assert len(arch_data["decisions"]) >= 4

    songs = client.get("/api/songs").json()
    assert len(songs) == 4
    seed_ids = {s["id"] for s in songs}
    assert "house-of-the-rising-sun" in seed_ids
    assert "rain-over-kyoto" in seed_ids

    # Create custom song + parse tab
    created = client.post(
        "/api/songs",
        json={
            "title": "Test Fingerpick Groove",
            "artist": "Test Guitarist",
            "key": "G major",
            "bpm": 98,
            "lyrics_chords": "[G]Pick the [Em]open strings [C]slowly [D]home",
        },
    )
    assert created.status_code == 201
    song_id = created.json()["id"]
    assert created.json()["sections"][0]["chords"] == ["G", "Em", "C", "D"]

    # Update song & mark hand verified
    updated = client.put(
        f"/api/songs/{song_id}",
        json={"capo": 2, "mark_hand_verified": True},
    )
    assert updated.status_code == 200
    assert updated.json()["capo"] == 2
    assert any(p["stage"] == "hand_verified" for p in updated.json()["provenance"])

    # Parse tab preview endpoint
    parsed = client.post(
        f"/api/songs/{song_id}/parse-tab",
        json={
            "tab_ascii": "e|--0--2--3--|\nB|--1--3--0--|\nG|--0--2--0--|\nD|--2--0--0--|\nA|--3-----2--|\nE|--------3--|",
            "beats_per_bar": 4,
        },
    )
    assert parsed.status_code == 200
    assert len(parsed.json()["events"]) == 3

    # Audio ingest upload (disable Gemini so test stays offline/deterministic)
    wav_bytes = _make_wav_bytes(duration_sec=3.0)
    ingested = client.post(
        "/api/ingest/audio",
        files={"file": ("riff_idea.wav", wav_bytes, "audio/wav")},
        data={"title": "Riff Idea", "artist": "Studio Test", "run_gemini": "false"},
    )
    assert ingested.status_code == 201
    ingested_song = ingested.json()
    assert ingested_song["audio_url"] is not None
    assert len(ingested_song["audio_peaks"]) == 120

    # Upload a studio take & delete it
    take_resp = client.post(
        f"/api/songs/{ingested_song['id']}/takes",
        files={"file": ("take1.wav", wav_bytes, "audio/wav")},
        data={"name": "Acoustic Rhythm Take 1", "bpm": "110"},
    )
    assert take_resp.status_code == 201
    takes = take_resp.json()["takes"]
    assert len(takes) == 1
    take_id = takes[0]["id"]

    # Export MIDI & GarageBand bundle (no GUI app launch)
    midi_resp = client.get(f"/api/songs/{ingested_song['id']}/export/midi")
    assert midi_resp.status_code == 200
    assert midi_resp.content[:4] == b"MThd"

    gb_resp = client.post(
        f"/api/songs/{ingested_song['id']}/export/garageband",
        json={"open_in_garageband": False, "reveal_in_finder": False},
    )
    assert gb_resp.status_code == 200
    gb_data = gb_resp.json()
    assert Path(gb_data["midi_path"]).exists()
    assert Path(gb_data["session_notes_path"]).exists()
    assert len(gb_data["wav_files"]) >= 1

    # Delete take & delete song
    del_take = client.delete(f"/api/songs/{ingested_song['id']}/takes/{take_id}")
    assert del_take.status_code == 200
    assert del_take.json()["takes"] == []

    del_song = client.delete(f"/api/songs/{song_id}")
    assert del_song.status_code == 200
    assert client.get(f"/api/songs/{song_id}").status_code == 404
