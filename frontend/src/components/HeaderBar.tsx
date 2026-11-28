import { Compass, Moon, Music2, Sparkles, Sun, X } from "lucide-react";
import type { AppMode, HealthStatus, SongEntry } from "../types";

interface HeaderBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  onToggleBlueprint: () => void;
  songsCount: number;
  activeSong: SongEntry | null;
  health: HealthStatus | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function HeaderBar({
  mode,
  onModeChange,
  onToggleBlueprint,
  songsCount,
  activeSong,
  health,
  theme,
  onToggleTheme,
}: HeaderBarProps) {
  return (
    <header className="header-bar">
      <div className="brand-group">
        <h1 className="brand-title">
          <button
            type="button"
            className="brand-trigger"
            aria-pressed={mode === "architecture"}
            title="Toggle hidden 00 Blueprint view (Shift+? or #architecture)"
            onClick={onToggleBlueprint}
          >
            pianoman<span className="brand-dot" aria-hidden="true" />
          </button>
        </h1>
        <span className="brand-sub">tab registry · practice lab · studio</span>
      </div>

      <nav className="mode-tabs" aria-label="Workspace modes">
        <button
          type="button"
          className={`mode-tab ${mode === "registry" ? "active" : ""}`}
          aria-current={mode === "registry" ? "page" : undefined}
          onClick={() => onModeChange("registry")}
        >
          01 Registry
        </button>
        <button
          type="button"
          className={`mode-tab ${mode === "practice" ? "active" : ""}`}
          aria-current={mode === "practice" ? "page" : undefined}
          onClick={() => onModeChange("practice")}
        >
          02 Practice Lab
        </button>
        <button
          type="button"
          className={`mode-tab ${mode === "studio" ? "active" : ""}`}
          aria-current={mode === "studio" ? "page" : undefined}
          onClick={() => onModeChange("studio")}
        >
          03 Studio
        </button>
      </nav>

      <div className="header-metrics">
        {mode === "architecture" && (
          <button
            type="button"
            className="btn btn-sm btn-active"
            onClick={onToggleBlueprint}
            title="Exit hidden 00 Blueprint view"
          >
            <Compass size={13} />
            00 Blueprint
            <X size={12} />
          </button>
        )}

        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onToggleTheme}
          aria-label={
            theme === "dark"
              ? "Switch to Paper Light theme"
              : "Switch to Catppuccin Macchiato dark theme"
          }
          title={
            theme === "dark"
              ? "Switch to Paper Light theme"
              : "Switch to Catppuccin Macchiato dark theme"
          }
        >
          {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
          {theme === "dark" ? "Paper" : "Macchiato"}
        </button>

        <div className="metric-chip">
          <span className="metric-chip-label">Registry</span>
          <span className="metric-chip-value">
            <Music2 size={12} style={{ display: "inline", marginInlineEnd: 4 }} />
            {songsCount} {songsCount === 1 ? "Song" : "Songs"}
          </span>
        </div>

        {activeSong && (
          <div className="metric-chip">
            <span className="metric-chip-label">Active Song</span>
            <span className="metric-chip-value" title={`${activeSong.title} — ${activeSong.key}`}>
              {activeSong.key} · {Math.round(activeSong.bpm)} BPM
              {activeSong.capo > 0 ? ` · C${activeSong.capo}` : ""}
            </span>
          </div>
        )}

        <div className="metric-chip">
          <span className="metric-chip-label">AI Engine</span>
          <span className="metric-chip-value">
            <Sparkles
              size={12}
              style={{
                display: "inline",
                marginInlineEnd: 4,
                color: health?.gemini_configured ? "var(--neon-green)" : "var(--pencil)",
              }}
            />
            {health?.gemini_configured ? "Gemini Audio" : "Local DSP"}
          </span>
        </div>
      </div>
    </header>
  );
}
