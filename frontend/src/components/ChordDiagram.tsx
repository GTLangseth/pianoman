import { guitarSynth } from "../audio/guitarSynth";
import type { ChordVoicing } from "../types";

interface ChordDiagramProps {
  voicing: ChordVoicing;
  tuningNotes: string[];
  capo?: number;
  active?: boolean;
  onSelect?: (chordName: string) => void;
}

export function ChordDiagram({
  voicing,
  tuningNotes,
  capo = 0,
  active = false,
  onSelect,
}: ChordDiagramProps) {
  const width = 104;
  const height = 118;
  const padX = 18;
  const topY = 26;
  const gridW = 68;
  const gridH = 72;
  const numFrets = 4;
  const stringStep = gridW / 5;
  const fretStep = gridH / numFrets;
  const baseFret = voicing.base_fret || 1;

  const handleClick = () => {
    guitarSynth.strumChord(voicing, tuningNotes, capo, 0.45);
    onSelect?.(voicing.name);
  };

  return (
    <button
      type="button"
      className={`chord-card-btn ${active ? "active" : ""}`}
      onClick={handleClick}
      title={`Click to strum ${voicing.name}`}
    >
      <span className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
        {voicing.name}
      </span>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={`${voicing.name} guitar chord diagram`}
      >
        {/* Base fret indicator */}
        {baseFret > 1 && (
          <text
            x={padX - 6}
            y={topY + fretStep * 0.65}
            textAnchor="end"
            fontSize="9"
            fontFamily="var(--font-mono)"
            fontWeight="700"
            fill="var(--pencil)"
          >
            {baseFret}fr
          </text>
        )}

        {/* Nut or top fret bar */}
        <line
          x1={padX}
          y1={topY}
          x2={padX + gridW}
          y2={topY}
          stroke="var(--ink)"
          strokeWidth={baseFret === 1 ? 3.5 : 1.2}
        />

        {/* Horizontal fret wires */}
        {Array.from({ length: numFrets }, (_, i) => {
          const y = topY + (i + 1) * fretStep;
          return (
            <line
              key={`fret-${i}`}
              x1={padX}
              y1={y}
              x2={padX + gridW}
              y2={y}
              stroke="var(--fret-wire)"
              strokeWidth={1}
            />
          );
        })}

        {/* Vertical strings (low E on left .. high e on right) */}
        {Array.from({ length: 6 }, (_, s) => {
          const x = padX + s * stringStep;
          return (
            <line
              key={`str-${s}`}
              x1={x}
              y1={topY}
              x2={x}
              y2={topY + gridH}
              stroke="var(--string-wire)"
              strokeWidth={1.1}
            />
          );
        })}

        {/* Barre indicators */}
        {voicing.barres.map((barreFret) => {
          const rel = barreFret - baseFret + 1;
          if (rel < 1 || rel > numFrets) return null;
          const matchingStrings = voicing.frets
            .map((f, idx) => (f >= barreFret ? idx : -1))
            .filter((idx) => idx >= 0);
          if (matchingStrings.length < 2) return null;
          const minIdx = matchingStrings[0];
          const maxIdx = matchingStrings[matchingStrings.length - 1];
          const y = topY + (rel - 0.5) * fretStep;
          return (
            <rect
              key={`barre-${barreFret}`}
              x={padX + minIdx * stringStep - 5}
              y={y - 5}
              width={(maxIdx - minIdx) * stringStep + 10}
              height={10}
              rx={5}
              fill="var(--ink)"
            />
          );
        })}

        {/* Open / Mute markers & finger dots */}
        {voicing.frets.map((fret, idx) => {
          const x = padX + idx * stringStep;
          if (fret < 0) {
            return (
              <text
                key={`m-${idx}`}
                x={x}
                y={topY - 7}
                textAnchor="middle"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                fill="var(--pencil)"
              >
                ×
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle
                key={`o-${idx}`}
                cx={x}
                cy={topY - 10}
                r={3.5}
                fill="none"
                stroke="var(--ink)"
                strokeWidth={1.4}
              />
            );
          }
          const relFret = fret - baseFret + 1;
          if (relFret < 1 || relFret > numFrets) return null;
          const cy = topY + (relFret - 0.5) * fretStep;
          return (
            <circle
              key={`dot-${idx}`}
              cx={x}
              cy={cy}
              r={5}
              fill={idx === 0 || idx === 1 ? "var(--primary)" : "var(--ink)"}
              stroke="var(--paper)"
              strokeWidth={1}
            />
          );
        })}
      </svg>
      <span className="label" style={{ fontSize: 9.5 }}>
        Click to strum
      </span>
    </button>
  );
}
