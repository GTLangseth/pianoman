import { midiToNoteName } from "./guitarSynth";

export interface PitchReading {
  freqHz: number;
  noteName: string;
  midi: number;
  cents: number;
  clarity: number;
}

/**
 * YIN-inspired normalized autocorrelation pitch detector for live guitar tuning.
 */
export function detectPitch(buffer: Float32Array, sampleRate: number): PitchReading | null {
  const n = buffer.length;
  let rms = 0;
  for (let i = 0; i < n; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / n);
  if (rms < 0.012) {
    return null;
  }

  // Guitar range ~65 Hz (C2) to ~980 Hz (B5)
  const minPeriod = Math.max(12, Math.floor(sampleRate / 980));
  const maxPeriod = Math.min(Math.floor(n / 2) - 1, Math.ceil(sampleRate / 65));
  if (maxPeriod <= minPeriod) {
    return null;
  }

  const diff = new Float32Array(maxPeriod + 1);
  for (let tau = 1; tau <= maxPeriod; tau++) {
    let sum = 0;
    for (let i = 0; i < n - maxPeriod; i++) {
      const d = buffer[i] - buffer[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function (CMNDF)
  const cmndf = new Float32Array(maxPeriod + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxPeriod; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  const threshold = 0.16;
  let chosenTau = -1;
  for (let tau = minPeriod; tau <= maxPeriod - 1; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxPeriod && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      chosenTau = tau;
      break;
    }
  }

  if (chosenTau === -1) {
    let bestVal = 1;
    for (let tau = minPeriod; tau <= maxPeriod; tau++) {
      if (cmndf[tau] < bestVal) {
        bestVal = cmndf[tau];
        chosenTau = tau;
      }
    }
    if (bestVal > 0.35 || chosenTau === -1) {
      return null;
    }
  }

  // Parabolic interpolation around chosenTau
  let refinedTau = chosenTau;
  if (chosenTau > minPeriod && chosenTau < maxPeriod) {
    const s0 = cmndf[chosenTau - 1];
    const s1 = cmndf[chosenTau];
    const s2 = cmndf[chosenTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      refinedTau += (s2 - s0) / denom;
    }
  }

  const freqHz = sampleRate / refinedTau;
  if (!Number.isFinite(freqHz) || freqHz < 60 || freqHz > 1050) {
    return null;
  }

  const midiFloat = 69 + 12 * Math.log2(freqHz / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const clarity = Math.max(0, Math.min(1, 1 - cmndf[chosenTau]));

  return {
    freqHz,
    noteName: midiToNoteName(midi, true),
    midi,
    cents,
    clarity,
  };
}
