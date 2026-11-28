from pathlib import Path

import numpy as np
from scipy.io import wavfile

from app.audio.dsp import analyze_audio_file


def _synth_pulsed_a_major(path: Path, bpm: float = 120.0, duration_sec: float = 8.0) -> None:
    sr = 22050
    t = np.linspace(0.0, duration_sec, int(sr * duration_sec), endpoint=False)
    beat_sec = 60.0 / bpm

    # A major triad harmonics (A2=110, C#3=138.59, E3=164.81, A3=220, C#4=277.18, E4=329.63)
    freqs = [110.0, 138.59, 164.81, 220.0, 277.18, 329.63]
    tone = sum(np.sin(2.0 * np.pi * f * t) for f in freqs) / len(freqs)

    # Sharp rhythmic pluck envelope on every beat
    phase_in_beat = np.mod(t, beat_sec)
    envelope = np.exp(-9.0 * phase_in_beat)
    audio = (tone * envelope * 0.85).astype(np.float32)

    pcm16 = np.int16(np.clip(audio, -1.0, 1.0) * 32767)
    wavfile.write(str(path), sr, pcm16)


def test_dsp_bpm_key_peaks_and_chords(tmp_path: Path) -> None:
    wav_path = tmp_path / "test_a_major_120.wav"
    _synth_pulsed_a_major(wav_path, bpm=120.0, duration_sec=8.0)

    analysis = analyze_audio_file(wav_path)
    assert 7.8 <= analysis.duration_sec <= 8.2
    assert len(analysis.peaks) == 120
    assert max(analysis.peaks) == 1.0
    assert abs(analysis.bpm - 120.0) <= 4.0
    assert analysis.key == "A major"
    assert "A" in analysis.detected_chords
