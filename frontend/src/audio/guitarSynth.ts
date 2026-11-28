import type { ChordVoicing } from "../types";

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  "C#": 1,
  DB: 1,
  D: 2,
  "D#": 3,
  EB: 3,
  E: 4,
  F: 5,
  "F#": 6,
  GB: 6,
  G: 7,
  "G#": 8,
  AB: 8,
  A: 9,
  "A#": 10,
  BB: 10,
  B: 11,
};

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function noteNameToMidi(note: string): number {
  const match = note.trim().match(/^([A-Ga-g])([#b]?)(-?\d+)$/);
  if (!match) return 40;
  const [, letter, acc, oct] = match;
  const key = `${letter.toUpperCase()}${acc.toUpperCase()}`;
  const pc = NOTE_SEMITONES[key] ?? 0;
  return (parseInt(oct, 10) + 1) * 12 + pc;
}

export function midiToNoteName(midi: number, includeOctave = false): string {
  const name = SHARP_NAMES[((midi % 12) + 12) % 12];
  if (!includeOctave) return name;
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

export function fretToMidi(
  stringNum: number,
  fret: number,
  tuningNotes: string[],
  capo = 0,
): number {
  const idx = 6 - stringNum;
  const openNote = tuningNotes[idx] ?? "E2";
  return noteNameToMidi(openNote) + capo + fret;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class KarplusStrongEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.75;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public pluckFreq(
    freqHz: number,
    options: {
      durationSec?: number;
      volume?: number;
      technique?: string | null;
      whenOffsetSec?: number;
      muted?: boolean;
    } = {},
  ): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const now = ctx.currentTime + (options.whenOffsetSec ?? 0);
    const dur = Math.max(0.2, Math.min(3.5, options.durationSec ?? 1.6));
    const vol = Math.max(0.02, Math.min(1.0, options.volume ?? 0.55));
    const tech = options.technique ?? null;

    if (options.muted || tech === "x") {
      // Short percussive dead-string click
      const clickLen = Math.floor(ctx.sampleRate * 0.04);
      const buf = ctx.createBuffer(1, clickLen, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < clickLen; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (clickLen * 0.25));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 720;
      const g = ctx.createGain();
      g.gain.value = vol * 0.45;
      src.connect(bp).connect(g).connect(this.masterGain);
      src.start(now);
      return;
    }

    // Pure Karplus-Strong plucked string synthesis in an AudioBuffer
    const sr = ctx.sampleRate;
    const totalSamples = Math.floor(sr * dur);
    const clampedFreq = Math.max(60, Math.min(1800, freqHz));
    const baseDelay = sr / clampedFreq;
    const N = Math.max(16, Math.round(baseDelay));
    const buf = ctx.createBuffer(1, totalSamples, sr);
    const out = buf.getChannelData(0);

    // Seed delay line with band-warmed pick burst
    const ring = new Float32Array(N);
    let prevSeed = 0;
    for (let i = 0; i < N; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pick low-pass smoothing
      ring[i] = 0.55 * white + 0.45 * prevSeed;
      prevSeed = ring[i];
    }

    // Damping factor scaled by pitch and technique (palm-mute damps quickly)
    const decay = tech === "pm" ? 0.965 : tech === "h" || tech === "p" ? 0.994 : 0.9965;
    let ptr = 0;
    for (let i = 0; i < totalSamples; i++) {
      const current = ring[ptr];
      const next = ring[(ptr + 1) % N];
      out[i] = current;
      // Two-point averaging filter (Karplus-Strong waveguide loss)
      ring[ptr] = decay * 0.5 * (current + next);
      ptr = (ptr + 1) % N;
    }

    const source = ctx.createBufferSource();
    source.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = tech === "pm" ? 1100 : tech === "h" || tech === "p" ? 2600 : 4200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol * 0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    source.connect(filter).connect(gain).connect(this.masterGain);
    source.start(now);
  }

  public pluckGuitarNote(
    stringNum: number,
    fret: number,
    tuningNotes: string[],
    capo = 0,
    options: { durationSec?: number; volume?: number; technique?: string | null; whenOffsetSec?: number } = {},
  ): void {
    if (fret < 0) {
      this.pluckFreq(180, { ...options, muted: true });
      return;
    }
    const midi = fretToMidi(stringNum, fret, tuningNotes, capo);
    const targetMidi = options.technique === "b" ? midi + 1 : midi;
    this.pluckFreq(midiToFreq(targetMidi), options);
  }

  public strumChord(
    voicing: ChordVoicing,
    tuningNotes: string[],
    capo = 0,
    volume = 0.45,
  ): void {
    let delay = 0;
    for (let lowIdx = 0; lowIdx < 6; lowIdx++) {
      const fret = voicing.frets[lowIdx];
      if (fret < 0) continue;
      const stringNum = 6 - lowIdx;
      this.pluckGuitarNote(stringNum, fret, tuningNotes, capo, {
        durationSec: 1.9,
        volume,
        whenOffsetSec: delay,
      });
      delay += 0.022;
    }
  }

  public clickMetronome(isDownbeat: boolean, volume = 0.5): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isDownbeat ? 1180 : 840, now);
    osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 620 : 440, now + 0.04);

    gain.gain.setValueAtTime(Math.max(0.02, volume * 0.45), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const guitarSynth = new KarplusStrongEngine();
