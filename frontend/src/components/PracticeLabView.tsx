import {
  CheckCircle2,
  Circle,
  Pause,
  Play,
  Repeat,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { updateSong } from "../api";
import { guitarSynth } from "../audio/guitarSynth";
import type { SongEntry, TabEvent } from "../types";
import { ChordDiagram } from "./ChordDiagram";
import { ChromaticTuner } from "./ChromaticTuner";
import { FretboardSvg } from "./FretboardSvg";

interface PracticeLabViewProps {
  songs: SongEntry[];
  selectedSongId: string | null;
  onSelectSong: (songId: string) => void;
  onSongUpdated: (song: SongEntry) => void;
  onOpenStudio: (songId: string) => void;
}

function getBeatsPerBar(ts: string): number {
  const n = parseInt(ts.split("/")[0] || "4", 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

function formatBeatNotes(ev: TabEvent): string {
  return ev.notes
    .map((n) => `${n.string}:${n.fret < 0 ? "x" : n.fret}${n.technique ?? ""}`)
    .join(" ");
}

export function PracticeLabView({
  songs,
  selectedSongId,
  onSelectSong,
  onSongUpdated,
  onOpenStudio,
}: PracticeLabViewProps) {
  const song = songs.find((s) => s.id === selectedSongId) ?? songs[0] ?? null;

  const [sectionId, setSectionId] = useState<string>("");
  const [sheetView, setSheetView] = useState<"tab" | "lyrics">("tab");
  const [speedPct, setSpeedPct] = useState<number>(100);
  const [loopSection, setLoopSection] = useState<boolean>(true);
  const [countInEnabled, setCountInEnabled] = useState<boolean>(false);
  const [metronomeOn, setMetronomeOn] = useState<boolean>(true);
  const [synthOn, setSynthOn] = useState<boolean>(true);
  const [backingOn, setBackingOn] = useState<boolean>(false);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [countInLeft, setCountInLeft] = useState<number>(0);
  const [playheadBeat, setPlayheadBeat] = useState<number>(0);
  const [activeEventIdx, setActiveEventIdx] = useState<number>(-1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playheadRef = useRef<number>(0);
  const countInRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);

  const activeSection = useMemo(() => {
    if (!song || song.sections.length === 0) return null;
    return song.sections.find((s) => s.id === sectionId) ?? song.sections[0];
  }, [song, sectionId]);

  useEffect(() => {
    setIsPlaying(false);
    setPlayheadBeat(0);
    playheadRef.current = 0;
    setActiveEventIdx(-1);
    setCountInLeft(0);
    if (song && song.sections.length > 0) {
      setSectionId(song.sections[0].id);
    }
  }, [song?.id]);

  // Stop playback when switching section
  const handleSelectSection = (id: string) => {
    stopPlayback();
    setSectionId(id);
  };

  const beatsPerBar = song ? getBeatsPerBar(song.time_signature) : 4;
  const totalBeats = activeSection ? Math.max(beatsPerBar, activeSection.bars * beatsPerBar) : 16;
  const effectiveBpm = song ? song.bpm * (speedPct / 100) : 100;

  const stopPlayback = () => {
    setIsPlaying(false);
    setPlayheadBeat(0);
    playheadRef.current = 0;
    countInRef.current = 0;
    setCountInLeft(0);
    setActiveEventIdx(-1);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  // Keep HTMLAudioElement playbackRate synced to tempo slider
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = Math.max(0.5, Math.min(1.5, speedPct / 100));
    audio.preservesPitch = true;
  }, [speedPct, song?.audio_url]);

  // Real-time playback scheduler
  useEffect(() => {
    if (!isPlaying || !song || !activeSection) return;

    const events = activeSection.events;
    lastFrameRef.current = performance.now();

    // If starting right at beat 0 without count-in, trigger beat-0 events immediately
    if (countInRef.current === 0 && playheadRef.current === 0) {
      if (metronomeOn) {
        guitarSynth.clickMetronome(true, 0.55);
      }
      events.forEach((ev, idx) => {
        if (Math.abs(ev.beat) < 0.01) {
          setActiveEventIdx(idx);
          if (synthOn) {
            ev.notes.forEach((n) =>
              guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
                durationSec: Math.max(0.45, ev.duration * (60 / effectiveBpm) * 1.4),
                technique: n.technique,
                volume: 0.52,
              }),
            );
          }
        }
      });
      if (backingOn && audioRef.current) {
        audioRef.current.playbackRate = speedPct / 100;
        audioRef.current.preservesPitch = true;
        void audioRef.current.play().catch(() => undefined);
      }
    }

    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      const secPerBeat = 60 / Math.max(20, song.bpm * (speedPct / 100));
      const dBeat = dtSec / secPerBeat;

      // Count-in phase
      if (countInRef.current > 0) {
        const prevWhole = Math.ceil(countInRef.current);
        countInRef.current = Math.max(0, countInRef.current - dBeat);
        const nextWhole = Math.ceil(countInRef.current);
        setCountInLeft(nextWhole);
        if (nextWhole < prevWhole && nextWhole > 0 && metronomeOn) {
          guitarSynth.clickMetronome(nextWhole === beatsPerBar, 0.55);
        }
        if (countInRef.current <= 0) {
          setCountInLeft(0);
          playheadRef.current = 0;
          if (metronomeOn) guitarSynth.clickMetronome(true, 0.55);
          events.forEach((ev, idx) => {
            if (Math.abs(ev.beat) < 0.01) {
              setActiveEventIdx(idx);
              if (synthOn) {
                ev.notes.forEach((n) =>
                  guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
                    durationSec: Math.max(0.45, ev.duration * secPerBeat * 1.4),
                    technique: n.technique,
                    volume: 0.52,
                  }),
                );
              }
            }
          });
          if (backingOn && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => undefined);
          }
        }
        return;
      }

      const prevBeat = playheadRef.current;
      let nextBeat = prevBeat + dBeat;

      // Metronome pulse on integer beats
      if (metronomeOn && Math.floor(nextBeat) > Math.floor(prevBeat)) {
        const beatInt = Math.floor(nextBeat);
        if (beatInt < totalBeats) {
          guitarSynth.clickMetronome(beatInt % beatsPerBar === 0, 0.5);
        }
      }

      // Trigger tab events whose beat sits in (prevBeat, nextBeat]
      events.forEach((ev, idx) => {
        if (ev.beat > prevBeat && ev.beat <= nextBeat) {
          setActiveEventIdx(idx);
          if (synthOn) {
            ev.notes.forEach((n) =>
              guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
                durationSec: Math.max(0.4, ev.duration * secPerBeat * 1.4),
                technique: n.technique,
                volume: 0.52,
              }),
            );
          }
        }
      });

      if (nextBeat >= totalBeats) {
        if (loopSection) {
          nextBeat = nextBeat - totalBeats;
          if (metronomeOn) guitarSynth.clickMetronome(true, 0.55);
          events.forEach((ev, idx) => {
            if (ev.beat >= 0 && ev.beat <= nextBeat) {
              setActiveEventIdx(idx);
              if (synthOn) {
                ev.notes.forEach((n) =>
                  guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
                    durationSec: Math.max(0.4, ev.duration * secPerBeat * 1.4),
                    technique: n.technique,
                    volume: 0.52,
                  }),
                );
              }
            }
          });
        } else {
          stopPlayback();
          return;
        }
      }

      playheadRef.current = nextBeat;
      setPlayheadBeat(nextBeat);
    }, 25);

    return () => window.clearInterval(timer);
  }, [isPlaying, song, activeSection, speedPct, loopSection, metronomeOn, synthOn, backingOn, totalBeats, beatsPerBar, effectiveBpm]);

  const togglePlay = () => {
    guitarSynth.ensureContext();
    if (isPlaying) {
      setIsPlaying(false);
      if (audioRef.current) audioRef.current.pause();
      return;
    }
    if (playheadRef.current === 0 && countInEnabled) {
      countInRef.current = beatsPerBar;
      setCountInLeft(beatsPerBar);
      if (metronomeOn) guitarSynth.clickMetronome(true, 0.55);
    } else {
      countInRef.current = 0;
      setCountInLeft(0);
    }
    setIsPlaying(true);
  };

  const handleJumpToBeat = (ev: TabEvent, idx: number) => {
    if (!song) return;
    guitarSynth.ensureContext();
    playheadRef.current = ev.beat;
    setPlayheadBeat(ev.beat);
    setActiveEventIdx(idx);
    ev.notes.forEach((n) =>
      guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
        durationSec: 1.5,
        technique: n.technique,
        volume: 0.55,
      }),
    );
  };

  const handleToggleSectionMastered = async () => {
    if (!song || !activeSection) return;
    const updatedSections = song.sections.map((sec) =>
      sec.id === activeSection.id ? { ...sec, mastered: !sec.mastered } : sec,
    );
    const updated = await updateSong(song.id, { sections: updatedSections });
    onSongUpdated(updated);
  };

  if (!song) {
    return (
      <main className="main-workspace">
        <div className="panel empty-state">Add or select a song in 01 Registry first.</div>
      </main>
    );
  }

  const activeEvent =
    activeSection && activeEventIdx >= 0 ? activeSection.events[activeEventIdx] ?? null : null;

  return (
    <main className="main-workspace">
      {/* Top Practice Banner */}
      <div className="mission-banner">
        <div className="controls-group">
          <label htmlFor="practice-song-select" className="label">
            Song:
          </label>
          <select
            id="practice-song-select"
            value={song.id}
            onChange={(e) => onSelectSong(e.target.value)}
          >
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} — {s.artist}
              </option>
            ))}
          </select>
          <span className="chip">{song.tuning_name}</span>
          {song.capo > 0 && <span className="chip yellow">Capo {song.capo}</span>}
          <span className="chip lime">
            {song.key} · {song.time_signature}
          </span>
        </div>

        <div className="controls-group">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => onOpenStudio(song.id)}
          >
            Send to 03 Studio
          </button>
        </div>
      </div>

      {/* Section Switcher */}
      {song.sections.length > 0 && (
        <div className="controls-bar">
          <div className="controls-group">
            <span className="label">Sections:</span>
            {song.sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`btn btn-sm ${activeSection?.id === sec.id ? "btn-active" : "btn-ghost"}`}
                onClick={() => handleSelectSection(sec.id)}
              >
                {sec.mastered ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                {sec.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="practice-grid">
        {/* Left Main Practice Desk */}
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          {/* Transport & Tempo Controls */}
          <section className="sticker" aria-label="Practice transport controls">
            <div className="controls-bar">
              <div className="controls-group">
                <button type="button" className="btn" onClick={togglePlay}>
                  {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                  {isPlaying
                    ? countInLeft > 0
                      ? `Count-in ${countInLeft}`
                      : "Pause"
                    : "Play Section"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={stopPlayback}>
                  <Square size={14} />
                  Stop
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${loopSection ? "btn-active" : "btn-ghost"}`}
                  onClick={() => setLoopSection((v) => !v)}
                >
                  <Repeat size={13} />
                  Loop
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${countInEnabled ? "btn-active" : "btn-ghost"}`}
                  onClick={() => setCountInEnabled((v) => !v)}
                >
                  1-Bar Count-In
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${metronomeOn ? "btn-active" : "btn-ghost"}`}
                  onClick={() => setMetronomeOn((v) => !v)}
                >
                  Click {metronomeOn ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${synthOn ? "btn-active" : "btn-ghost"}`}
                  onClick={() => setSynthOn((v) => !v)}
                >
                  {synthOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  Guitar Synth
                </button>
                {song.audio_url && (
                  <button
                    type="button"
                    className={`btn btn-sm ${backingOn ? "btn-active" : "btn-ghost"}`}
                    onClick={() => setBackingOn((v) => !v)}
                  >
                    Backing Track
                  </button>
                )}
              </div>

              <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                Beat {(playheadBeat + 1).toFixed(1)} / {totalBeats}
              </div>
            </div>

            {/* Tempo Speed Slider */}
            <div style={{ marginBlockStart: 12, display: "grid", gap: 6 }}>
              <div className="controls-bar">
                <label htmlFor="practice-speed-slider" className="label">
                  Practice Tempo Speed: {speedPct}% ({effectiveBpm.toFixed(1)} BPM)
                </label>
                <div className="controls-group">
                  {[60, 75, 90, 100, 115].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className={`btn btn-sm ${speedPct === pct ? "btn-active" : "btn-ghost"}`}
                      onClick={() => setSpeedPct(pct)}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="practice-speed-slider"
                type="range"
                min={50}
                max={125}
                step={5}
                value={speedPct}
                onChange={(e) => setSpeedPct(Number(e.target.value))}
              />
            </div>

            {song.audio_url && (
              <audio
                ref={audioRef}
                src={song.audio_url}
                controls
                style={{ width: "100%", marginBlockStart: 10 }}
              />
            )}
          </section>

          {/* Interactive 15-Fret SVG Fretboard */}
          <section className="panel" aria-label="Interactive guitar fretboard">
            <div className="panel-header">
              <div>
                <span className="label">Live Fingerboard (Click any fret to pluck)</span>
                <h2 className="panel-title">
                  {song.tuning_name}
                  {song.capo > 0 ? ` · Capo Fret ${song.capo}` : ""}
                </h2>
              </div>
              {activeEvent && (
                <span className="chip lime">
                  Beat {(activeEvent.beat + 1).toFixed(2)} · {formatBeatNotes(activeEvent)}
                </span>
              )}
            </div>
            <FretboardSvg
              tuningNotes={song.tuning_notes}
              capo={song.capo}
              activeNotes={activeEvent?.notes ?? []}
              highlightedChordLabel={activeEvent?.chord ?? activeSection?.chords[0] ?? null}
            />
          </section>

          {/* Synced Tab & Chord Sheet */}
          {activeSection && (
            <section className="panel" aria-label="Synced tab and chord sheet">
              <div className="panel-header">
                <div>
                  <span className="label">
                    {activeSection.kind} · {activeSection.bars} bars ·{" "}
                    {activeSection.events.length} tab events
                  </span>
                  <h2 className="panel-title">{activeSection.name}</h2>
                </div>
                <div className="controls-group">
                  <div className="switch" role="group" aria-label="Sheet display mode">
                    <button
                      type="button"
                      aria-pressed={sheetView === "tab"}
                      onClick={() => setSheetView("tab")}
                    >
                      Tab + Chords
                    </button>
                    <button
                      type="button"
                      aria-pressed={sheetView === "lyrics"}
                      onClick={() => setSheetView("lyrics")}
                    >
                      Lyrics &amp; Chords
                    </button>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${activeSection.mastered ? "btn-active" : "btn-ghost"}`}
                    onClick={handleToggleSectionMastered}
                  >
                    <CheckCircle2 size={13} />
                    {activeSection.mastered ? "Section Mastered" : "Mark Mastered"}
                  </button>
                </div>
              </div>

              <div className="controls-group" style={{ marginBlockEnd: 10 }}>
                {activeSection.strumming && (
                  <span className="chip ink">Strum: {activeSection.strumming}</span>
                )}
                {activeSection.technique_tags.map((tag) => (
                  <span key={tag} className="chip">
                    {tag}
                  </span>
                ))}
              </div>

              {sheetView === "tab" ? (
                activeSection.tab_ascii ? (
                  <pre className="tab-sheet">{activeSection.tab_ascii}</pre>
                ) : (
                  <div className="empty-state">No ASCII tab block for this section yet.</div>
                )
              ) : (
                <div className="lyrics-chords-box">
                  {activeSection.lyrics_chords || "No lyric/chord sheet entered for this section."}
                </div>
              )}

              {/* Clickable Beat Progression Ribbon */}
              {activeSection.events.length > 0 && (
                <div style={{ marginBlockStart: 12 }}>
                  <div className="label" style={{ marginBlockEnd: 6 }}>
                    Interactive Beat Events (click any step to jump &amp; hear)
                  </div>
                  <div className="beat-ribbon">
                    {activeSection.events.map((ev, idx) => (
                      <button
                        key={`beat-${idx}`}
                        type="button"
                        className={`beat-cell ${activeEventIdx === idx ? "active" : ""}`}
                        onClick={() => handleJumpToBeat(ev, idx)}
                      >
                        <span>b{(ev.beat + 1).toFixed(1)}</span>
                        {ev.chord && <span className="chip lime" style={{ padding: "1px 5px", fontSize: 10 }}>{ev.chord}</span>}
                        <span className="text-muted">{formatBeatNotes(ev)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeSection.practice_tip && (
                <div className="guardrail-box safe" style={{ marginBlockStart: 12, fontSize: 13 }}>
                  <strong>Practice Cue:</strong> {activeSection.practice_tip}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Side: Section Chords & Live Chromatic Tuner */}
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <section className="panel" aria-label="Chord voicings for this song">
            <div className="panel-header">
              <div>
                <span className="label">Voicing Reference</span>
                <h3 className="panel-title">Chords in {song.title}</h3>
              </div>
            </div>
            {song.chord_voicings.length > 0 ? (
              <div className="chord-strip">
                {song.chord_voicings.map((voicing) => (
                  <ChordDiagram
                    key={voicing.name}
                    voicing={voicing}
                    tuningNotes={song.tuning_notes}
                    capo={song.capo}
                    active={activeEvent?.chord === voicing.name}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">No standard chord voicings attached yet.</div>
            )}
          </section>

          <ChromaticTuner
            tuningName={song.tuning_name}
            tuningNotes={song.tuning_notes}
            capo={song.capo}
          />
        </div>
      </div>
    </main>
  );
}
