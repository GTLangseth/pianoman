import { fretToMidi, guitarSynth, midiToNoteName } from "../audio/guitarSynth";
import type { TabNote } from "../types";

interface FretboardSvgProps {
  tuningNotes: string[];
  capo?: number;
  activeNotes: TabNote[];
  highlightedChordLabel?: string | null;
}

const TOTAL_FRETS = 15;
const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15]);

export function FretboardSvg({
  tuningNotes,
  capo = 0,
  activeNotes,
  highlightedChordLabel,
}: FretboardSvgProps) {
  const width = 900;
  const height = 192;
  const nutX = 68;
  const rightPad = 24;
  const topY = 30;
  const stringGap = 24;
  const boardHeight = stringGap * 5;
  const fretWidth = (width - nutX - rightPad) / TOTAL_FRETS;

  // Map active notes by string (1=high e top .. 6=low E bottom)
  const activeByString = new Map<number, TabNote>();
  for (const n of activeNotes) {
    activeByString.set(n.string, n);
  }

  const handleFretClick = (stringNum: number, physicalFret: number) => {
    const tabFret = Math.max(0, physicalFret - capo);
    guitarSynth.pluckGuitarNote(stringNum, tabFret, tuningNotes, capo, {
      durationSec: 1.7,
      volume: 0.6,
    });
  };

  return (
    <div className="fretboard-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="interactive-svg"
        style={{ width: "100%", minWidth: 660, height: "auto" }}
        role="img"
        aria-label="Interactive 15-fret guitar neck"
      >
        {/* Neck background */}
        <rect
          x={nutX}
          y={topY - 8}
          width={width - nutX - rightPad}
          height={boardHeight + 16}
          rx={4}
          fill="var(--paper)"
          stroke="var(--border-card)"
          strokeWidth={1.2}
        />

        {/* Inlay fret dots */}
        {Array.from({ length: TOTAL_FRETS }, (_, idx) => {
          const fretNum = idx + 1;
          const centerX = nutX + (fretNum - 0.5) * fretWidth;
          if (!INLAY_FRETS.has(fretNum)) return null;
          const midY = topY + boardHeight / 2;
          if (fretNum === 12) {
            return (
              <g key={`inlay-${fretNum}`}>
                <circle cx={centerX} cy={midY - 24} r={4.5} fill="var(--grid)" />
                <circle cx={centerX} cy={midY + 24} r={4.5} fill="var(--grid)" />
              </g>
            );
          }
          return <circle key={`inlay-${fretNum}`} cx={centerX} cy={midY} r={4.5} fill="var(--grid)" />;
        })}

        {/* Fret wires & fret numbers */}
        <line
          x1={nutX}
          y1={topY - 8}
          x2={nutX}
          y2={topY + boardHeight + 8}
          stroke="var(--ink)"
          strokeWidth={4.5}
        />
        {Array.from({ length: TOTAL_FRETS }, (_, idx) => {
          const fretNum = idx + 1;
          const x = nutX + fretNum * fretWidth;
          const labelX = nutX + (fretNum - 0.5) * fretWidth;
          return (
            <g key={`fw-${fretNum}`}>
              <line
                x1={x}
                y1={topY - 8}
                x2={x}
                y2={topY + boardHeight + 8}
                stroke="var(--fret-wire)"
                strokeWidth={1.3}
              />
              <text
                x={labelX}
                y={topY + boardHeight + 26}
                textAnchor="middle"
                fontSize="10.5"
                fontFamily="var(--font-mono)"
                fontWeight={INLAY_FRETS.has(fretNum) ? "700" : "500"}
                fill={INLAY_FRETS.has(fretNum) ? "var(--ink)" : "var(--pencil)"}
              >
                {fretNum}
              </text>
            </g>
          );
        })}

        {/* Capo clamp bar when capo > 0 */}
        {capo > 0 && capo <= TOTAL_FRETS && (
          <g>
            <rect
              x={nutX + (capo - 0.68) * fretWidth}
              y={topY - 12}
              width={fretWidth * 0.36}
              height={boardHeight + 24}
              rx={5}
              fill="var(--highlight-yellow)"
              stroke="var(--border-card)"
              strokeWidth={1.5}
            />
            <text
              x={nutX + (capo - 0.5) * fretWidth}
              y={topY - 16}
              textAnchor="middle"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill="var(--ink)"
            >
              CAPO {capo}
            </text>
          </g>
        )}

        {/* Active chord pill at top right */}
        {highlightedChordLabel && (
          <g>
            <rect
              x={width - rightPad - 96}
              y={4}
              width={96}
              height={18}
              rx={9}
              fill="var(--highlight-lime)"
              stroke="var(--border-card)"
              strokeWidth={1}
            />
            <text
              x={width - rightPad - 48}
              y={16.5}
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill="var(--highlight-ink)"
            >
              {highlightedChordLabel}
            </text>
          </g>
        )}

        {/* Strings (1=high e at top .. 6=low E at bottom) + interactive hit targets */}
        {Array.from({ length: 6 }, (_, rowIdx) => {
          const stringNum = rowIdx + 1;
          const y = topY + rowIdx * stringGap;
          const openPitch = tuningNotes[6 - stringNum] ?? "E2";
          const strokeW = 1.0 + rowIdx * 0.32;
          const active = activeByString.get(stringNum);

          const physicalFret =
            active && active.fret >= 0 ? Math.min(TOTAL_FRETS, active.fret + capo) : null;
          const activeNoteName =
            active && active.fret >= 0
              ? midiToNoteName(fretToMidi(stringNum, active.fret, tuningNotes, capo), false)
              : null;

          return (
            <g key={`string-${stringNum}`}>
              {/* Tuning label at nut */}
              <text
                x={nutX - 14}
                y={y + 4}
                textAnchor="end"
                fontSize="11.5"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                fill="var(--ink)"
              >
                {openPitch}
              </text>

              {/* String wire */}
              <line
                x1={nutX}
                y1={y}
                x2={width - rightPad}
                y2={y}
                stroke="var(--string-wire)"
                strokeWidth={strokeW}
              />

              {/* Clickable open string zone */}
              <rect
                x={nutX - 38}
                y={y - 11}
                width={38}
                height={22}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onPointerDown={() => handleFretClick(stringNum, capo)}
              />

              {/* Clickable fret cells */}
              {Array.from({ length: TOTAL_FRETS }, (_, fIdx) => {
                const f = fIdx + 1;
                return (
                  <rect
                    key={`hit-${stringNum}-${f}`}
                    x={nutX + (f - 1) * fretWidth}
                    y={y - 11}
                    width={fretWidth}
                    height={22}
                    fill="transparent"
                    style={{ cursor: "pointer" }}
                    onPointerDown={() => handleFretClick(stringNum, f)}
                  />
                );
              })}

              {/* Muted 'x' marker */}
              {active && active.fret < 0 && (
                <g pointerEvents="none">
                  <circle
                    cx={nutX - 2}
                    cy={y}
                    r={9}
                    fill="var(--highlight-yellow)"
                    stroke="var(--dot-ring)"
                    strokeWidth={1.5}
                  />
                  <text
                    x={nutX - 2}
                    y={y + 3.5}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily="var(--font-mono)"
                    fontWeight="700"
                    fill="var(--highlight-ink)"
                  >
                    ×
                  </text>
                </g>
              )}

              {/* Active fretted or open note circle */}
              {active && physicalFret !== null && (
                <g pointerEvents="none">
                  <circle
                    cx={
                      physicalFret === 0
                        ? nutX - 2
                        : nutX + (physicalFret - 0.5) * fretWidth
                    }
                    cy={y}
                    r={10.5}
                    fill={active.technique ? "var(--primary)" : "var(--highlight-lime)"}
                    stroke="var(--dot-ring)"
                    strokeWidth={1.8}
                  />
                  <text
                    x={
                      physicalFret === 0
                        ? nutX - 2
                        : nutX + (physicalFret - 0.5) * fretWidth
                    }
                    y={y + 3.5}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontFamily="var(--font-mono)"
                    fontWeight="700"
                    fill={active.technique ? "var(--paper)" : "var(--highlight-ink)"}
                  >
                    {active.fret}
                  </text>
                  {activeNoteName && (
                    <text
                      x={
                        (physicalFret === 0
                          ? nutX - 2
                          : nutX + (physicalFret - 0.5) * fretWidth) + 14
                      }
                      y={y - 6}
                      fontSize="9"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      fill="var(--ink)"
                    >
                      {activeNoteName}
                      {active.technique ? active.technique : ""}
                    </text>
                  )}
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
