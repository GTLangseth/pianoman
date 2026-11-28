import { Mic, MicOff, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { guitarSynth, midiToFreq, noteNameToMidi } from "../audio/guitarSynth";
import { detectPitch, type PitchReading } from "../audio/pitchDetector";

interface ChromaticTunerProps {
  tuningName: string;
  tuningNotes: string[];
  capo?: number;
}

export function ChromaticTuner({ tuningName, tuningNotes, capo = 0 }: ChromaticTunerProps) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<PitchReading | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopTuner = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
    setListening(false);
  };

  useEffect(() => {
    return () => {
      stopTuner();
    };
  }, []);

  const startTuner = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone API is unavailable in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      source.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      setListening(true);

      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        const result = detectPitch(buf, ctx.sampleRate);
        if (result) {
          setReading(result);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not access microphone.");
      stopTuner();
    }
  };

  const inTune = reading !== null && Math.abs(reading.cents) <= 5;
  const clampedCents = reading ? Math.max(-50, Math.min(50, reading.cents)) : 0;
  const needlePct = 50 + clampedCents; // 0..100%

  return (
    <div className="panel tuner-box">
      <div className="panel-header" style={{ marginBlockEnd: 4 }}>
        <div>
          <span className="label">Chromatic Tuner · {tuningName}</span>
          <h3 className="panel-title">Tune Before You Roll</h3>
        </div>
        <button
          type="button"
          className={`btn btn-sm ${listening ? "btn-active" : ""}`}
          onClick={listening ? stopTuner : startTuner}
        >
          {listening ? <MicOff size={13} /> : <Mic size={13} />}
          {listening ? "Stop Mic" : "Start Tuner"}
        </button>
      </div>

      {error && <div className="warning-banner">{error}</div>}

      {/* Cents meter */}
      <div className="waveform-box" style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
          <span className="stat-neon" style={{ color: inTune ? "var(--neon-green)" : "var(--primary)" }}>
            {reading ? reading.noteName : "--"}
          </span>
          <span className="mono" style={{ fontSize: 13, color: "var(--graphite)" }}>
            {reading ? `${reading.freqHz.toFixed(1)} Hz` : listening ? "Pluck a string..." : "Mic off"}
          </span>
          <span
            className={`chip ${inTune ? "lime" : ""}`}
            style={{ fontWeight: 700 }}
          >
            {reading
              ? inTune
                ? "IN TUNE"
                : `${reading.cents > 0 ? "+" : ""}${reading.cents}¢`
              : "±0¢"}
          </span>
        </div>

        <svg viewBox="0 0 300 28" style={{ width: "100%", height: 28 }} aria-label="Tuning cents meter">
          <rect
            x={4}
            y={10}
            width={292}
            height={8}
            rx={4}
            fill="var(--grid)"
            stroke="var(--hairline)"
          />
          {/* Sweet spot center zone */}
          <rect x={141} y={8} width={18} height={12} rx={3} fill="var(--highlight-lime)" />
          <line x1={150} y1={4} x2={150} y2={24} stroke="var(--ink)" strokeWidth={1.5} />
          {reading && (
            <circle
              cx={4 + (needlePct / 100) * 292}
              cy={14}
              r={7}
              fill={inTune ? "var(--neon-green)" : "var(--primary)"}
              stroke="var(--dot-ring)"
              strokeWidth={1.5}
            />
          )}
        </svg>
      </div>

      {/* Reference string tone buttons */}
      <div>
        <div className="label" style={{ marginBlockEnd: 6 }}>
          Click a string for reference tone{capo > 0 ? ` (open + Capo ${capo})` : ""}
        </div>
        <div className="controls-group">
          {tuningNotes.map((note, lowIdx) => {
            const stringNumber = 6 - lowIdx;
            const midi = noteNameToMidi(note) + capo;
            return (
              <button
                key={`ref-${stringNumber}-${note}`}
                type="button"
                className="btn btn-sm btn-ghost mono"
                onClick={() =>
                  guitarSynth.pluckFreq(midiToFreq(midi), {
                    durationSec: 2.4,
                    volume: 0.55,
                  })
                }
                title={`Pluck string ${stringNumber} reference pitch (${note})`}
              >
                <Volume2 size={12} />
                {stringNumber}:{note}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
