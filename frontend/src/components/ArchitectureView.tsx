import { ArrowLeft, Cpu, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ArchAccent, ArchLane, ArchNode, ArchitectureSnapshot } from "../types";

interface ArchitectureViewProps {
  snapshot: ArchitectureSnapshot | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onBack: () => void;
}

interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LANE_META: Array<{ id: ArchLane; label: string; x: number; w: number }> = [
  { id: "sources", label: "01 INPUTS", x: 24, w: 230 },
  { id: "ingest", label: "02 INGEST & AI", x: 294, w: 240 },
  { id: "core", label: "03 CORE & STORE", x: 574, w: 240 },
  { id: "outputs", label: "04 PLAYBACK & DAW", x: 854, w: 242 },
];

const NODE_WIDTH = 216;
const NODE_HEIGHT = 92;

function accentVar(accent: ArchAccent): string {
  switch (accent) {
    case "primary":
      return "var(--primary)";
    case "cyan":
      return "var(--neon-cyan)";
    case "violet":
      return "var(--neon-violet)";
    case "orange":
      return "var(--neon-orange)";
    case "green":
      return "var(--neon-green)";
    case "lime":
      return "var(--highlight-lime)";
  }
}

function statusDotVar(status: ArchNode["status"]): string {
  switch (status) {
    case "active":
    case "detected":
      return "var(--neon-green)";
    case "local":
      return "var(--neon-cyan)";
    case "standby":
      return "var(--highlight-yellow)";
  }
}

function computeNodePositions(nodes: ArchNode[]): Map<string, BoxRect> {
  const byLane: Record<ArchLane, ArchNode[]> = {
    sources: [],
    ingest: [],
    core: [],
    outputs: [],
  };
  for (const node of nodes) {
    byLane[node.lane].push(node);
  }

  const map = new Map<string, BoxRect>();
  for (const laneInfo of LANE_META) {
    const laneNodes = byLane[laneInfo.id];
    const count = laneNodes.length;
    const x = laneInfo.x + Math.round((laneInfo.w - NODE_WIDTH) / 2);
    const startY = count >= 4 ? 54 : 74;
    const stepY = count >= 4 ? 122 : 148;
    laneNodes.forEach((node, idx) => {
      map.set(node.id, {
        x,
        y: startY + idx * stepY,
        w: NODE_WIDTH,
        h: NODE_HEIGHT,
      });
    });
  }
  return map;
}

function computeEdgeGeometry(src: BoxRect, dst: BoxRect): {
  path: string;
  labelX: number;
  labelY: number;
} {
  // Same vertical lane (top -> bottom)
  if (Math.abs(src.x - dst.x) < 10) {
    const sx = src.x + src.w / 2;
    const sy = src.y + src.h;
    const tx = dst.x + dst.w / 2;
    const ty = dst.y;
    return {
      path: `M ${sx} ${sy} L ${tx} ${ty - 2}`,
      labelX: sx,
      labelY: (sy + ty) / 2,
    };
  }

  // Cross-lane horizontal Bezier
  const sx = src.x + src.w;
  const sy = src.y + src.h / 2;
  const tx = dst.x;
  const ty = dst.y + dst.h / 2;
  const cx1 = sx + (tx - sx) * 0.45;
  const cx2 = sx + (tx - sx) * 0.55;
  return {
    path: `M ${sx} ${sy} C ${cx1} ${sy}, ${cx2} ${ty}, ${tx - 2} ${ty}`,
    labelX: (sx + tx) / 2,
    labelY: (sy + ty) / 2 - 6,
  };
}

function methodBadgeClass(method: string): string {
  if (method === "GET") return "chip lime";
  if (method === "DELETE") return "chip yellow";
  return "chip ink";
}

export function ArchitectureView({
  snapshot,
  loading,
  error,
  onRefresh,
  onBack,
}: ArchitectureViewProps) {
  const [selectedPipeline, setSelectedPipeline] = useState<string>("full");
  const [selectedNodeId, setSelectedNodeId] = useState<string>("mod-api");

  useEffect(() => {
    if (!snapshot?.nodes.length) return;
    if (!snapshot.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(snapshot.nodes[0].id);
    }
  }, [snapshot, selectedNodeId]);

  const positions = useMemo(
    () => (snapshot ? computeNodePositions(snapshot.nodes) : new Map<string, BoxRect>()),
    [snapshot],
  );

  const selectedNode = useMemo(() => {
    if (!snapshot) return null;
    return snapshot.nodes.find((n) => n.id === selectedNodeId) ?? snapshot.nodes[0] ?? null;
  }, [snapshot, selectedNodeId]);

  const matchingRoutes = useMemo(() => {
    if (!snapshot || !selectedNode) return [];
    return snapshot.routes.filter((route) =>
      selectedNode.route_prefixes.some((prefix) => route.path.startsWith(prefix)),
    );
  }, [snapshot, selectedNode]);

  return (
    <main className="main-workspace">
      {/* Top Living Blueprint Banner */}
      <section className="sticker" aria-labelledby="arch-heading">
        <div className="panel-header">
          <div style={{ display: "grid", gap: 4 }}>
            <span className="label">00 Hidden Blueprint · Living Backend Architecture</span>
            <h2 id="arch-heading" className="question">
              <span className="marker">How pianoman Works Under the Hood</span>
            </h2>
          </div>

          <div className="controls-group">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onRefresh}
              disabled={loading}
            >
              <RefreshCw size={13} />
              {loading ? "Refreshing..." : "Refresh Live Snapshot"}
            </button>
            <button type="button" className="btn btn-sm" onClick={onBack}>
              <ArrowLeft size={13} />
              Back to Workspace
            </button>
          </div>
        </div>

        <p className="text-graphite" style={{ margin: "0 0 12px", maxInlineSize: "78ch" }}>
          This hidden notebook view is generated live from FastAPI route introspection (
          <code>app.routes</code>), real-time runtime probes, local storage counts, and{" "}
          <code>docs/ARCHITECTURE.md</code>. Open anytime via the <strong>pianoman●</strong>{" "}
          mark, <code>Shift+?</code>, or <code>#architecture</code>.
        </p>

        {error && (
          <div className="warning-banner" role="alert" style={{ marginBlockEnd: 12 }}>
            Failed to load live architecture snapshot: {error}
          </div>
        )}

        {snapshot && (
          <div className="arch-stat-grid">
            <div className="arch-stat-card">
              <span className="label">Registry Library</span>
              <strong className="mono" style={{ fontSize: 18 }}>
                {snapshot.stats.song_count} songs · {snapshot.stats.section_count} sections
              </strong>
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                {snapshot.stats.tab_event_count} compiled beat events
              </span>
            </div>

            <div className="arch-stat-card">
              <span className="label">Studio &amp; Exports</span>
              <strong className="mono" style={{ fontSize: 18 }}>
                {snapshot.stats.take_count} takes · {snapshot.stats.export_bundle_count} bundles
              </strong>
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                {snapshot.stats.media_file_count} media files on disk
              </span>
            </div>

            <div className="arch-stat-card">
              <span className="label">Audio &amp; AI Engines</span>
              <div className="controls-group" style={{ gap: 5, marginBlockStart: 2 }}>
                <span className={`chip ${snapshot.stats.ffmpeg_available ? "lime" : "yellow"}`}>
                  ffmpeg {snapshot.stats.ffmpeg_available ? "ON" : "MISSING"}
                </span>
                <span className={`chip ${snapshot.stats.ytdlp_available ? "lime" : "yellow"}`}>
                  yt-dlp {snapshot.stats.ytdlp_available ? "ON" : "MISSING"}
                </span>
                <span className={`chip ${snapshot.stats.gemini_configured ? "lime" : ""}`}>
                  Gemini {snapshot.stats.gemini_configured ? "READY" : "STANDBY"}
                </span>
              </div>
            </div>

            <div className="arch-stat-card">
              <span className="label">DAW &amp; API Surface</span>
              <div className="controls-group" style={{ gap: 5, marginBlockStart: 2 }}>
                <span className={`chip ${snapshot.stats.garageband_installed ? "lime" : ""}`}>
                  GarageBand {snapshot.stats.garageband_installed ? "DETECTED" : "MIDI/WAV"}
                </span>
                <span className="chip ink">{snapshot.routes.length} API Routes</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {snapshot && (
        <>
          {/* Pipeline Diagram + Selected Node Inspector */}
          <div className="arch-inspector-grid">
            <section className="panel" aria-labelledby="diagram-heading">
              <div className="panel-header">
                <div>
                  <span className="label">Interactive Notebook System Diagram</span>
                  <h3 id="diagram-heading" className="panel-title">
                    Backend Data Flow (Click Any Node to Inspect)
                  </h3>
                </div>

                <div className="switch" role="group" aria-label="Pipeline spotlight filter">
                  {snapshot.pipelines.map((pipe) => (
                    <button
                      key={pipe.id}
                      type="button"
                      aria-pressed={selectedPipeline === pipe.id}
                      onClick={() => setSelectedPipeline(pipe.id)}
                    >
                      {pipe.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="blueprint-svg-wrap">
                <svg
                  viewBox="0 0 1120 555"
                  className="interactive-svg"
                  style={{ width: "100%", minWidth: 760, height: "auto" }}
                  role="img"
                  aria-label="pianoman backend architecture data-flow diagram"
                >
                  <defs>
                    <marker
                      id="arch-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink)" />
                    </marker>
                    <marker
                      id="arch-arrow-accent"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--primary)" />
                    </marker>
                  </defs>

                  {/* Swimlane Headers & Dashed Dividers */}
                  {LANE_META.map((lane, idx) => (
                    <g key={lane.id}>
                      {idx > 0 && (
                        <line
                          x1={lane.x - 20}
                          y1={12}
                          x2={lane.x - 20}
                          y2={540}
                          stroke="var(--hairline)"
                          strokeWidth={1.2}
                          strokeDasharray="5 5"
                        />
                      )}
                      <rect
                        x={lane.x}
                        y={12}
                        width={lane.w}
                        height={24}
                        rx={4}
                        fill="var(--paper)"
                        stroke="var(--border-card)"
                        strokeWidth={1}
                      />
                      <text
                        x={lane.x + lane.w / 2}
                        y={28}
                        textAnchor="middle"
                        fontSize="11"
                        fontFamily="var(--font-mono)"
                        fontWeight="700"
                        letterSpacing="0.06em"
                        fill="var(--ink)"
                      >
                        {lane.label}
                      </text>
                    </g>
                  ))}

                  {/* Edges */}
                  {snapshot.edges.map((edge) => {
                    const src = positions.get(edge.source);
                    const dst = positions.get(edge.target);
                    if (!src || !dst) return null;
                    const { path, labelX, labelY } = computeEdgeGeometry(src, dst);
                    const inPipeline =
                      selectedPipeline === "full" || edge.pipelines.includes(selectedPipeline);
                    const touchesSelected =
                      edge.source === selectedNodeId || edge.target === selectedNodeId;
                    const strokeColor = touchesSelected ? "var(--primary)" : "var(--graphite)";
                    const labelWidth = Math.max(64, edge.label.length * 6.2 + 10);

                    return (
                      <g
                        key={edge.id}
                        className={`arch-edge-group ${inPipeline ? "" : "dimmed"}`}
                      >
                        <path
                          d={path}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={touchesSelected ? 2.2 : 1.5}
                          strokeDasharray={edge.dashed ? "5 4" : undefined}
                          markerEnd={
                            touchesSelected ? "url(#arch-arrow-accent)" : "url(#arch-arrow)"
                          }
                        />
                        <rect
                          x={labelX - labelWidth / 2}
                          y={labelY - 8}
                          width={labelWidth}
                          height={15}
                          rx={4}
                          fill="var(--paper)"
                          stroke="var(--hairline)"
                          strokeWidth={0.9}
                        />
                        <text
                          x={labelX}
                          y={labelY + 2.5}
                          textAnchor="middle"
                          fontSize="9.2"
                          fontFamily="var(--font-mono)"
                          fontWeight="600"
                          fill="var(--ink)"
                        >
                          {edge.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Sticker Nodes */}
                  {snapshot.nodes.map((node) => {
                    const box = positions.get(node.id);
                    if (!box) return null;
                    const selected = node.id === selectedNodeId;
                    const inPipeline =
                      selectedPipeline === "full" || node.pipelines.includes(selectedPipeline);
                    const accentColor = accentVar(node.accent);
                    const dotColor = statusDotVar(node.status);

                    return (
                      <g
                        key={node.id}
                        className={`arch-node-group ${inPipeline ? "" : "dimmed"}`}
                        onPointerDown={() => setSelectedNodeId(node.id)}
                        role="button"
                        tabIndex={0}
                        aria-label={`${node.title} — ${node.status_label}`}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedNodeId(node.id);
                          }
                        }}
                      >
                        {/* Hard offset shadow */}
                        <rect
                          x={box.x + 3}
                          y={box.y + 3}
                          width={box.w}
                          height={box.h}
                          rx={6}
                          fill={selected ? "var(--primary)" : "var(--shadow-card)"}
                        />
                        {/* Paper sticker body */}
                        <rect
                          x={box.x}
                          y={box.y}
                          width={box.w}
                          height={box.h}
                          rx={6}
                          fill="var(--paper)"
                          stroke={selected ? "var(--primary)" : "var(--border-card)"}
                          strokeWidth={selected ? 2.2 : 1.3}
                        />
                        {/* Colored top bar */}
                        <rect
                          x={box.x + 1}
                          y={box.y + 1}
                          width={box.w - 2}
                          height={7}
                          rx={4}
                          fill={accentColor}
                        />
                        {/* Status dot + label */}
                        <circle
                          cx={box.x + 14}
                          cy={box.y + 23}
                          r={4.2}
                          fill={dotColor}
                          stroke="var(--dot-ring)"
                          strokeWidth={1.1}
                        />
                        <text
                          x={box.x + 24}
                          y={box.y + 26}
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fontWeight="600"
                          fill="var(--pencil)"
                        >
                          {node.status_label}
                        </text>
                        {/* Node Title */}
                        <text
                          x={box.x + 12}
                          y={box.y + 47}
                          fontSize="13.5"
                          fontFamily="var(--font-display)"
                          fontWeight="700"
                          fill="var(--ink)"
                        >
                          {node.title}
                        </text>
                        {/* Subtitle */}
                        <text
                          x={box.x + 12}
                          y={box.y + 64}
                          fontSize="10.5"
                          fontFamily="var(--font-body)"
                          fill="var(--graphite)"
                        >
                          {node.subtitle}
                        </text>
                        {/* Source File Path */}
                        <text
                          x={box.x + 12}
                          y={box.y + 81}
                          fontSize="9.2"
                          fontFamily="var(--font-mono)"
                          fill="var(--pencil)"
                        >
                          {node.file_path.replace("backend/app/", "").replace("frontend/src/components/", "")}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* Selected Node Inspector */}
            <aside className="sticker" aria-label="Selected module inspector">
              {selectedNode ? (
                <div style={{ display: "grid", gap: 12 }}>
                  <div className="panel-header" style={{ marginBlockEnd: 0 }}>
                    <div>
                      <span className="label">Module Inspector · {selectedNode.lane}</span>
                      <h3 className="panel-title">{selectedNode.title}</h3>
                    </div>
                    <span
                      className={`chip ${
                        selectedNode.status === "standby" ? "yellow" : "lime"
                      }`}
                    >
                      {selectedNode.status_label}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 13.5 }}>{selectedNode.summary}</p>

                  <div className="fact-item">
                    <span className="label">Lives In</span>
                    <p className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>
                      {selectedNode.file_path}
                    </p>
                  </div>

                  <div className="fact-item">
                    <span className="label">Pipelines</span>
                    <div className="controls-group" style={{ marginBlockStart: 6 }}>
                      {selectedNode.pipelines
                        .filter((p) => p !== "full")
                        .map((p) => (
                          <span key={p} className="chip ink">
                            {p}
                          </span>
                        ))}
                    </div>
                  </div>

                  <div className="fact-item">
                    <span className="label">
                      Wired API Endpoints ({matchingRoutes.length})
                    </span>
                    <div style={{ display: "grid", gap: 6, marginBlockStart: 6 }}>
                      {matchingRoutes.length === 0 ? (
                        <span className="text-muted" style={{ fontSize: 12 }}>
                          Internal module (no direct HTTP endpoint).
                        </span>
                      ) : (
                        matchingRoutes.map((route) => (
                          <div key={`${route.path}-${route.name}`} className="arch-route-row">
                            {route.methods.map((m) => (
                              <span key={m} className={methodBadgeClass(m)}>
                                {m}
                              </span>
                            ))}
                            <code style={{ fontSize: 11.5 }}>{route.path}</code>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="empty-state">Select a node in the diagram to inspect it.</div>
              )}
            </aside>
          </div>

          {/* Auto-Discovered FastAPI Routes + Docs Component Matrix */}
          <div className="arch-inspector-grid">
            <section className="panel" aria-labelledby="components-table-heading">
              <div className="panel-header">
                <div>
                  <span className="label">Parsed Live from docs/ARCHITECTURE.md</span>
                  <h3 id="components-table-heading" className="panel-title">
                    System Component Matrix ({snapshot.components.length})
                  </h3>
                </div>
                {snapshot.doc_updated_at && (
                  <span className="mono text-muted" style={{ fontSize: 11 }}>
                    Doc modified: {new Date(snapshot.doc_updated_at).toLocaleString()}
                  </span>
                )}
              </div>

              <div className="arch-table-wrap">
                <table className="arch-table">
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th>Status</th>
                      <th>Lives In</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.components.map((row) => (
                      <tr key={row.component}>
                        <td>
                          <strong>{row.component}</strong>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>{row.status}</td>
                        <td className="mono" style={{ fontSize: 11.5 }}>
                          {row.lives_in}
                        </td>
                        <td>{row.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel" aria-labelledby="routes-ledger-heading">
              <div className="panel-header">
                <div>
                  <span className="label">Introspected from FastAPI app.routes</span>
                  <h3 id="routes-ledger-heading" className="panel-title">
                    Live API Endpoints ({snapshot.routes.length})
                  </h3>
                </div>
                <Cpu size={15} />
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                {snapshot.routes.map((route) => (
                  <div key={`${route.path}-${route.name}`} className="arch-route-row">
                    {route.methods.map((m) => (
                      <span key={m} className={methodBadgeClass(m)}>
                        {m}
                      </span>
                    ))}
                    <code style={{ flex: "1 1 160px", fontSize: 12 }}>{route.path}</code>
                    <span className="label">{route.group}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Decisions Log */}
          <section className="panel" aria-labelledby="decisions-heading">
            <div className="panel-header">
              <div>
                <span className="label">Architectural Decision Record (docs/ARCHITECTURE.md)</span>
                <h3 id="decisions-heading" className="panel-title">
                  Recorded Decisions ({snapshot.decisions.length})
                </h3>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {snapshot.decisions.map((dec) => (
                <div key={`${dec.date}-${dec.title}`} className="arch-decision-item">
                  <div className="controls-group">
                    <span className="chip ink">{dec.date}</span>
                    <strong>{dec.title}</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 13 }}>{dec.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
