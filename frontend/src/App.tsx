import { useCallback, useEffect, useRef, useState } from "react";
import { fetchArchitecture, fetchHealth, fetchSongs, fetchTunings } from "./api";
import { ArchitectureView } from "./components/ArchitectureView";
import { HeaderBar } from "./components/HeaderBar";
import { PracticeLabView } from "./components/PracticeLabView";
import { RegistryView } from "./components/RegistryView";
import { StudioView } from "./components/StudioView";
import type {
  AppMode,
  ArchitectureSnapshot,
  HealthStatus,
  SongEntry,
  TuningPreset,
} from "./types";

function readInitialTheme(): "light" | "dark" {
  try {
    const attr = document.documentElement.dataset.theme;
    if (attr === "dark" || attr === "light") return attr;
  } catch {
    // ignore
  }
  return "light";
}

function isArchitectureHash(): boolean {
  const hash = window.location.hash.toLowerCase();
  return hash === "#architecture" || hash === "#blueprint";
}

export function App() {
  const [mode, setMode] = useState<AppMode>(() =>
    isArchitectureHash() ? "architecture" : "registry",
  );
  const [theme, setTheme] = useState<"light" | "dark">(readInitialTheme);
  const [songs, setSongs] = useState<SongEntry[]>([]);
  const [tunings, setTunings] = useState<TuningPreset[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [archSnapshot, setArchSnapshot] = useState<ArchitectureSnapshot | null>(null);
  const [archLoading, setArchLoading] = useState<boolean>(false);
  const [archError, setArchError] = useState<string | null>(null);
  const lastPrimaryModeRef = useRef<"registry" | "practice" | "studio">("registry");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("pianoman-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    Promise.all([fetchSongs(), fetchTunings(), fetchHealth()])
      .then(([loadedSongs, loadedTunings, loadedHealth]) => {
        if (!active) return;
        setSongs(loadedSongs);
        setTunings(loadedTunings);
        setHealth(loadedHealth);
        if (loadedSongs.length > 0) {
          setSelectedSongId(loadedSongs[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Failed to connect to pianoman backend.");
      });
    return () => {
      active = false;
    };
  }, []);

  const loadArchitecture = useCallback(() => {
    setArchLoading(true);
    setArchError(null);
    fetchArchitecture()
      .then((snap) => {
        setArchSnapshot(snap);
      })
      .catch((err) => {
        setArchError(
          err instanceof Error ? err.message : "Could not load live architecture snapshot.",
        );
      })
      .finally(() => {
        setArchLoading(false);
      });
  }, []);

  const switchMode = useCallback((nextMode: AppMode) => {
    if (nextMode !== "architecture") {
      lastPrimaryModeRef.current = nextMode;
      if (isArchitectureHash()) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    } else if (!isArchitectureHash()) {
      window.history.replaceState(null, "", "#architecture");
    }
    setMode(nextMode);
  }, []);

  const toggleBlueprint = useCallback(() => {
    switchMode(mode === "architecture" ? lastPrimaryModeRef.current : "architecture");
  }, [mode, switchMode]);

  useEffect(() => {
    if (mode === "architecture") {
      loadArchitecture();
    }
  }, [mode, loadArchitecture]);

  useEffect(() => {
    const onHashChange = () => {
      if (isArchitectureHash()) {
        setMode("architecture");
      } else if (mode === "architecture") {
        setMode(lastPrimaryModeRef.current);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [mode]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (ev.key === "?" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        ev.preventDefault();
        toggleBlueprint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleBlueprint]);

  const activeSong = songs.find((s) => s.id === selectedSongId) ?? songs[0] ?? null;

  const handleSongCreated = (created: SongEntry) => {
    setSongs((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
    setSelectedSongId(created.id);
  };

  const handleSongUpdated = (updated: SongEntry) => {
    setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleSongDeleted = (deletedId: string) => {
    setSongs((prev) => {
      const next = prev.filter((s) => s.id !== deletedId);
      if (selectedSongId === deletedId) {
        setSelectedSongId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  return (
    <div className="app-shell">
      <HeaderBar
        mode={mode}
        onModeChange={switchMode}
        onToggleBlueprint={toggleBlueprint}
        songsCount={songs.length}
        activeSong={activeSong}
        health={health}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />

      {loadError ? (
        <main className="main-workspace">
          <div className="warning-banner" role="alert">
            Backend connection error: {loadError}. Make sure FastAPI is running on port 8001 (
            <code>mise run dev</code>).
          </div>
        </main>
      ) : mode === "architecture" ? (
        <ArchitectureView
          snapshot={archSnapshot}
          loading={archLoading}
          error={archError}
          onRefresh={loadArchitecture}
          onBack={() => switchMode(lastPrimaryModeRef.current)}
        />
      ) : mode === "registry" ? (
        <RegistryView
          songs={songs}
          selectedSongId={selectedSongId}
          tunings={tunings}
          geminiConfigured={Boolean(health?.gemini_configured)}
          onSelectSong={setSelectedSongId}
          onSongUpdated={handleSongUpdated}
          onSongCreated={handleSongCreated}
          onSongDeleted={handleSongDeleted}
          onOpenPractice={(id) => {
            setSelectedSongId(id);
            switchMode("practice");
          }}
          onOpenStudio={(id) => {
            setSelectedSongId(id);
            switchMode("studio");
          }}
        />
      ) : mode === "practice" ? (
        <PracticeLabView
          songs={songs}
          selectedSongId={selectedSongId}
          onSelectSong={setSelectedSongId}
          onSongUpdated={handleSongUpdated}
          onOpenStudio={(id) => {
            setSelectedSongId(id);
            switchMode("studio");
          }}
        />
      ) : (
        <StudioView
          songs={songs}
          selectedSongId={selectedSongId}
          garagebandInstalled={Boolean(health?.garageband_installed)}
          onSelectSong={setSelectedSongId}
          onSongUpdated={handleSongUpdated}
        />
      )}
    </div>
  );
}
