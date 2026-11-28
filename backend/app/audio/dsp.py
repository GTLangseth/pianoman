from __future__ import annotations

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Krumhansl-Schmuckler key profiles (C-rooted)
_MAJOR_PROFILE = np.array(
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    dtype=np.float64,
)
_MINOR_PROFILE = np.array(
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    dtype=np.float64,
)


@dataclass
class DSPAnalysis:
    duration_sec: float
    peaks: list[float]
    bpm: float
    bpm_confidence: float
    key: str
    key_confidence: float
    detected_chords: list[str]


def ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def transcode_to_wav(src: Path, dst: Path, sample_rate: int = 44100) -> bool:
    """Convert any audio file to 16-bit PCM stereo/mono WAV suitable for GarageBand."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if ffmpeg_available():
        proc = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(src),
                "-ar",
                str(sample_rate),
                "-sample_fmt",
                "s16",
                str(dst),
            ],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        if proc.returncode == 0 and dst.exists():
            return True

    if src.suffix.lower() == ".wav":
        shutil.copy2(src, dst)
        return True
    return False


def transcode_for_gemini(src: Path, dst: Path, max_seconds: int = 90) -> Path:
    """Create a lightweight 64kbps mono MP3 slice <= 90s for fast Gemini audio upload."""
    if not ffmpeg_available():
        return src
    dst.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(src),
            "-t",
            str(max_seconds),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-b:a",
            "64k",
            str(dst),
        ],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if proc.returncode == 0 and dst.exists() and dst.stat().st_size > 0:
        return dst
    return src


def _load_mono_audio(path: Path, target_sr: int = 22050) -> tuple[np.ndarray, int]:
    if ffmpeg_available():
        proc = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(path),
                "-ac",
                "1",
                "-ar",
                str(target_sr),
                "-f",
                "f32le",
                "pipe:1",
            ],
            capture_output=True,
            timeout=60,
            check=False,
        )
        if proc.returncode == 0 and len(proc.stdout) >= 4:
            samples = np.frombuffer(proc.stdout, dtype=np.float32).copy()
            return samples, target_sr

    # Fallback: direct WAV reader via SciPy
    sr, data = wavfile.read(str(path))
    arr = data.astype(np.float32)
    if arr.ndim == 2:
        arr = np.mean(arr, axis=1)
    if np.issubdtype(data.dtype, np.integer):
        max_int = float(np.iinfo(data.dtype).max)
        if max_int > 0:
            arr /= max_int
    if sr != target_sr and len(arr) > 10:
        from math import gcd

        g = gcd(int(sr), int(target_sr))
        arr = resample_poly(arr, target_sr // g, sr // g).astype(np.float32)
        sr = target_sr
    return arr, int(sr)


def compute_peaks(samples: np.ndarray, num_bars: int = 120) -> list[float]:
    if len(samples) == 0:
        return [0.0] * num_bars
    chunks = np.array_split(samples, num_bars)
    raw = []
    for chunk in chunks:
        if len(chunk) == 0:
            raw.append(0.0)
        else:
            rms = float(np.sqrt(np.mean(np.square(chunk))))
            peak = float(np.max(np.abs(chunk)))
            raw.append(0.6 * rms + 0.4 * peak)
    max_val = max(raw) if raw else 1.0
    if max_val <= 1e-9:
        return [0.0] * num_bars
    return [round(v / max_val, 3) for v in raw]


def _estimate_bpm(samples: np.ndarray, sr: int) -> tuple[float, float]:
    n_fft = 2048
    hop = 512
    if len(samples) < n_fft * 4:
        return 100.0, 0.2

    window = np.hanning(n_fft).astype(np.float32)
    num_frames = 1 + (len(samples) - n_fft) // hop
    frames = np.lib.stride_tricks.sliding_window_view(samples, n_fft)[::hop][:num_frames]
    spec = np.abs(np.fft.rfft(frames * window, axis=1))
    log_spec = np.log1p(10.0 * spec)

    flux = np.sum(np.maximum(0.0, np.diff(log_spec, axis=0)), axis=1)
    if len(flux) < 16:
        return 100.0, 0.2

    # Local adaptive mean subtraction (~0.35s)
    frame_rate = sr / hop
    smooth_len = max(3, int(round(0.35 * frame_rate)))
    kernel = np.ones(smooth_len, dtype=np.float64) / smooth_len
    local_mean = np.convolve(flux, kernel, mode="same")
    onset = np.maximum(0.0, flux - local_mean)
    onset = onset - np.mean(onset)

    energy = float(np.dot(onset, onset))
    if energy <= 1e-12:
        return 100.0, 0.2

    min_lag = max(2, int(np.floor(60.0 * frame_rate / 175.0)))
    max_lag = min(len(onset) // 2, int(np.ceil(60.0 * frame_rate / 65.0)))
    if max_lag <= min_lag:
        return 100.0, 0.2

    lags = np.arange(min_lag, max_lag + 1)
    scores = np.zeros(len(lags), dtype=np.float64)
    raw_corr = np.zeros(len(lags), dtype=np.float64)

    for idx, lag in enumerate(lags):
        n_overlap = len(onset) - lag
        if n_overlap <= 4:
            continue
        c = float(np.dot(onset[:n_overlap], onset[lag:]) / n_overlap)
        raw_corr[idx] = c
        bpm_cand = 60.0 * frame_rate / lag
        # Gentle preference centered around common guitar tempos (115 BPM) to break octave ties
        prior = float(np.exp(-0.5 * (np.log2(bpm_cand / 115.0) / 0.70) ** 2))
        scores[idx] = max(0.0, c) * (0.75 + 0.25 * prior)

    best_idx = int(np.argmax(scores))
    best_lag = float(lags[best_idx])

    # Parabolic sub-frame lag refinement
    if 0 < best_idx < len(scores) - 1:
        y0, y1, y2 = scores[best_idx - 1], scores[best_idx], scores[best_idx + 1]
        denom = y0 - 2.0 * y1 + y2
        if abs(denom) > 1e-12:
            shift = 0.5 * (y0 - y2) / denom
            best_lag += float(np.clip(shift, -0.5, 0.5))

    bpm = float(np.clip(60.0 * frame_rate / best_lag, 60.0, 180.0))
    norm_var = float(np.var(onset))
    conf = float(np.clip(raw_corr[best_idx] / max(norm_var, 1e-9), 0.15, 0.98))
    return round(bpm, 1), round(conf, 2)


def _compute_chromagram(samples: np.ndarray, sr: int) -> tuple[np.ndarray, float]:
    n_fft = 8192
    hop = 4096
    if len(samples) < n_fft:
        padded = np.pad(samples, (0, n_fft - len(samples)))
        frames = padded[None, :]
    else:
        num_frames = 1 + (len(samples) - n_fft) // hop
        frames = np.lib.stride_tricks.sliding_window_view(samples, n_fft)[::hop][:num_frames]

    window = np.hanning(n_fft).astype(np.float32)
    spec = np.abs(np.fft.rfft(frames * window, axis=1)) ** 2
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sr)

    valid_mask = (freqs >= 70.0) & (freqs <= 2000.0)
    valid_freqs = freqs[valid_mask]
    valid_spec = spec[:, valid_mask]

    midi_bins = np.round(69.0 + 12.0 * np.log2(valid_freqs / 440.0)).astype(int)
    pc_bins = midi_bins % 12

    chroma = np.zeros((valid_spec.shape[0], 12), dtype=np.float64)
    for pc in range(12):
        mask = pc_bins == pc
        if np.any(mask):
            chroma[:, pc] = np.sum(valid_spec[:, mask], axis=1)

    frame_dt = hop / sr
    return chroma, frame_dt


def _estimate_key(chroma: np.ndarray) -> tuple[str, float]:
    global_chroma = np.sum(chroma, axis=0)
    total = float(np.sum(global_chroma))
    if total <= 1e-12:
        return "C major", 0.15

    global_chroma = global_chroma / total

    best_key = "C major"
    best_corr = -1.0
    second_corr = -1.0

    for root in range(12):
        rotated = np.roll(global_chroma, -root)
        maj_corr = float(np.corrcoef(rotated, _MAJOR_PROFILE)[0, 1])
        min_corr = float(np.corrcoef(rotated, _MINOR_PROFILE)[0, 1])

        for mode_name, corr in (("major", maj_corr), ("minor", min_corr)):
            if np.isnan(corr):
                continue
            if corr > best_corr:
                second_corr = best_corr
                best_corr = corr
                best_key = f"{NOTE_NAMES[root]} {mode_name}"
            elif corr > second_corr:
                second_corr = corr

    margin = max(0.0, best_corr - max(-1.0, second_corr))
    conf = float(np.clip(0.45 * max(0.0, best_corr) + 0.55 * min(1.0, margin * 3.0), 0.2, 0.96))
    return best_key, round(conf, 2)


def _detect_chords(chroma: np.ndarray, frame_dt: float) -> list[str]:
    if len(chroma) == 0:
        return []

    templates: list[tuple[str, np.ndarray]] = []
    for root in range(12):
        maj = np.zeros(12, dtype=np.float64)
        maj[root] = 1.0
        maj[(root + 4) % 12] = 0.85
        maj[(root + 7) % 12] = 0.90
        maj /= np.linalg.norm(maj)
        templates.append((NOTE_NAMES[root], maj))

        min_vec = np.zeros(12, dtype=np.float64)
        min_vec[root] = 1.0
        min_vec[(root + 3) % 12] = 0.85
        min_vec[(root + 7) % 12] = 0.90
        min_vec /= np.linalg.norm(min_vec)
        templates.append((f"{NOTE_NAMES[root]}m", min_vec))

    frames_per_window = max(1, int(round(2.0 / max(frame_dt, 0.05))))
    energy_floor = float(np.max(np.sum(chroma, axis=1))) * 0.08
    sequence: list[str] = []

    for start in range(0, len(chroma), frames_per_window):
        window_vec = np.sum(chroma[start : start + frames_per_window], axis=0)
        mag = float(np.linalg.norm(window_vec))
        if mag <= energy_floor or mag <= 1e-12:
            continue
        unit_vec = window_vec / mag
        best_chord = max(templates, key=lambda tpl: float(np.dot(unit_vec, tpl[1])))[0]
        if not sequence or sequence[-1] != best_chord:
            sequence.append(best_chord)

    # Return deduplicated chord palette preserving first-appearance order (up to 10 chords)
    ordered_unique: list[str] = []
    seen: set[str] = set()
    for ch in sequence:
        if ch not in seen:
            seen.add(ch)
            ordered_unique.append(ch)
    return ordered_unique[:10]


def analyze_audio_file(path: Path) -> DSPAnalysis:
    """Decode audio file and compute waveform peaks, BPM, musical key, and coarse chords."""
    samples, sr = _load_mono_audio(path, target_sr=22050)
    duration_sec = round(len(samples) / max(sr, 1), 2)
    peaks = compute_peaks(samples, num_bars=120)
    bpm, bpm_conf = _estimate_bpm(samples, sr)
    chroma, frame_dt = _compute_chromagram(samples, sr)
    key, key_conf = _estimate_key(chroma)
    chords = _detect_chords(chroma, frame_dt)
    return DSPAnalysis(
        duration_sec=duration_sec,
        peaks=peaks,
        bpm=bpm,
        bpm_confidence=bpm_conf,
        key=key,
        key_confidence=key_conf,
        detected_chords=chords,
    )
