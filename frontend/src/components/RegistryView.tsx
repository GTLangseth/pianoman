import {
  CheckCircle2,
  ExternalLink,
  Music,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  deleteSong,
  parseTabPreview,
  reanalyzeSong,
  updateSong,
} from "../api";
import type {
  MasteryLevel,
  ProvenanceStatus,
  SongEntry,
  SongSection,
  TuningPreset,
} from "../types";
import { ChordDiagram } from "./ChordDiagram";
import { IngestPanel } from "./IngestPanel";

interface RegistryViewProps {
  songs: SongEntry[];
  selectedSongId: string | null;
  tunings: TuningPreset[];
  geminiConfigured: boolean;
  onSelectSong: (songId: string) => void;
  onSongUpdated: (song: SongEntry) => void;
  onSongCreated: (song: SongEntry) => void;
  onSongDeleted: (songId: string) => void;
  onOpenPractice: (songId: string) => void;
  onOpenStudio: (songId: string) => void;
}

const MASTERY_LABELS: Record<MasteryLevel, string> = {
  wishlist: "Wishlist",
  learning: "Learning",
  practicing: "Practicing",
  gig_ready: "Gig Ready",
};

function statusChipClass(status: ProvenanceStatus): string {
  if (status === "completed") return "chip lime";
  if (status === "fallback" || status === "estimated") return "chip yellow";
  return "chip";
}

function getBeatsPerBar(ts: string): number {
  const num = parseInt(ts.split("/")[0] || "4", 10);
  return Number.isFinite(num) && num > 0 ? num : 4;
}

export function RegistryView({
  songs,
  selectedSongId,
  tunings,
  geminiConfigured,
  onSelectSong,
  onSongUpdated,
  onSongCreated,
  onSongDeleted,
  onOpenPractice,
  onOpenStudio,
}: RegistryViewProps) {
  const [showIngest, setShowIngest] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<string>("all");
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedSong = songs.find((s) => s.id === selectedSongId) ?? songs[0] ?? null;

  // Inline editor state synced to selectedSong
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [editKey, setEditKey] = useState("");
  const [editBpm, setEditBpm] = useState(100);
  const [editTs, setEditTs] = useState("4/4");
  const [editTuningName, setEditTuningName] = useState("Standard (EADGBE)");
  const [editCapo, setEditCapo] = useState(0);
  const [editStrum, setEditStrum] = useState("");
  const [editTone, setEditTone] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editSections, setEditSections] = useState<SongSection[]>([]);
  const [tabPreviewSummary, setTabPreviewSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSong) return;
    setEditTitle(selectedSong.title);
    setEditArtist(selectedSong.artist);
    setEditKey(selectedSong.key);
    setEditBpm(selectedSong.bpm);
    setEditTs(selectedSong.time_signature);
    setEditTuningName(selectedSong.tuning_name);
    setEditCapo(selectedSong.capo);
    setEditStrum(selectedSong.strumming_pattern);
    setEditTone(selectedSong.tone_notes);
    setEditNotes(selectedSong.notes);
    setEditSections(selectedSong.sections.map((sec) => ({ ...sec })));
    setTabPreviewSummary(null);
    setErrorMsg(null);
    setBusyMsg(null);
  }, [selectedSong?.id, selectedSong?.updated_at]);

  const filteredSongs = songs.filter((song) => {
    if (masteryFilter !== "all" && song.mastery !== masteryFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      song.title.toLowerCase().includes(q) ||
      song.artist.toLowerCase().includes(q) ||
      song.tuning_name.toLowerCase().includes(q) ||
      song.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const handleMasteryChange = async (mastery: MasteryLevel) => {
    if (!selectedSong) return;
    setErrorMsg(null);
    try {
      const updated = await updateSong(selectedSong.id, { mastery });
      onSongUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update mastery.");
    }
  };

  const handleSaveEdits = async (markVerified: boolean) => {
    if (!selectedSong) return;
    setBusyMsg("Saving arrangement and compiling tab events...");
    setErrorMsg(null);
    const preset = tunings.find((t) => t.name === editTuningName);
    try {
      const updated = await updateSong(selectedSong.id, {
        title: editTitle,
        artist: editArtist,
        key: editKey,
        bpm: editBpm,
        time_signature: editTs,
        tuning_name: editTuningName,
        tuning_notes: preset?.notes ?? selectedSong.tuning_notes,
        capo: editCapo,
        strumming_pattern: editStrum,
        tone_notes: editTone,
        notes: editNotes,
        sections: editSections,
        mark_hand_verified: markVerified,
      });
      onSongUpdated(updated);
      setBusyMsg(markVerified ? "Saved & marked hand-verified." : "Saved changes.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save song.");
      setBusyMsg(null);
    }
  };

  const handlePreviewSectionTab = async (sec: SongSection) => {
    if (!selectedSong) return;
    setErrorMsg(null);
    try {
      const res = await parseTabPreview(selectedSong.id, {
        tab_ascii: sec.tab_ascii,
        lyrics_chords: sec.lyrics_chords,
        beats_per_bar: getBeatsPerBar(editTs),
        tuning_notes: selectedSong.tuning_notes,
      });
      setTabPreviewSummary(
        `Compiled "${sec.name}": ${res.events.length} beat events across ${res.bars} bar(s). Chords detected: ${
          res.chords.length > 0 ? res.chords.join(", ") : "none"
        }.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Tab parse preview failed.");
    }
  };

  const handleReanalyze = async () => {
    if (!selectedSong) return;
    setBusyMsg("Re-running DSP & Gemini analysis on stored audio...");
    setErrorMsg(null);
    try {
      const updated = await reanalyzeSong(selectedSong.id, true);
      onSongUpdated(updated);
      setBusyMsg("Audio analysis refreshed.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Re-analysis failed.");
      setBusyMsg(null);
    }
  };

  const handleDeleteSong = async () => {
    if (!selectedSong) return;
    if (!window.confirm(`Delete "${selectedSong.title}" and its local takes/audio?`)) {
      return;
    }
    try {
      await deleteSong(selectedSong.id);
      onSongDeleted(selectedSong.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleAddSection = () => {
    const idx = editSections.length + 1;
    setEditSections((prev) => [
      ...prev,
      {
        id: `section-${Date.now().toString().slice(-4)}`,
        name: `Section ${idx}`,
        kind: "verse",
        bars: 4,
        mastered: false,
        chords: ["Am", "F", "C", "G"],
        strumming: "D - D U - U D U",
        technique_tags: [],
        lyrics_chords: "[Am] [F] [C] [G]",
        tab_ascii:
          "e|----------------|----------------|\n" +
          "B|----------------|----------------|\n" +
          "G|----------------|----------------|\n" +
          "D|----------------|----------------|\n" +
          "A|--0-------------|----------------|\n" +
          "E|----------------|----------------|",
        events: [],
        practice_tip: "",
      },
    ]);
  };

  const updateSectionField = <K extends keyof SongSection>(
    index: number,
    key: K,
    value: SongSection[K],
  ) => {
    setEditSections((prev) =>
      prev.map((sec, idx) => (idx === index ? { ...sec, [key]: value } : sec)),
    );
  };

  const removeSection = (index: number) => {
    setEditSections((prev) => prev.filter((_, idx) => idx !== index));
  };

  return (
    <div className="chronicles-layout">
      {/* Mobile sticky song rail */}
      <div className="chronicles-mobile-rail" aria-label="Song list">
        <button
          type="button"
          className={`mobile-chapter-pill ${showIngest ? "active" : ""}`}
          onClick={() => setShowIngest((v) => !v)}
        >
          <span className="label">New</span>
          <strong>+ Ingest Song</strong>
        </button>
        {filteredSongs.map((song) => (
          <button
            key={`mob-${song.id}`}
            type="button"
            className={`mobile-chapter-pill ${selectedSong?.id === song.id ? "active" : ""}`}
            onClick={() => {
              setShowIngest(false);
              onSelectSong(song.id);
            }}
          >
            <span className="label">
              {song.key} · {Math.round(song.bpm)} BPM
            </span>
            <strong>{song.title}</strong>
          </button>
        ))}
      </div>

      {/* Desktop sticky sidebar */}
      <aside className="chronicles-sidebar" aria-label="Song registry sidebar">
        <div style={{ display: "grid", gap: 8 }}>
          <button
            type="button"
            className={`btn ${showIngest ? "btn-active" : ""}`}
            onClick={() => setShowIngest((v) => !v)}
          >
            <Plus size={14} />
            {showIngest ? "Hide Ingest Panel" : "Ingest / Add Song"}
          </button>

          <search>
            <label htmlFor="registry-search" className="field-label" style={{ display: "block", marginBlockEnd: 4 }}>
              Search Registry
            </label>
            <input
              id="registry-search"
              type="search"
              placeholder="Title, artist, DADGAD..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ inlineSize: "100%" }}
            />
          </search>

          <div className="controls-group" style={{ gap: 5 }}>
            {(["all", "wishlist", "learning", "practicing", "gig_ready"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`btn btn-sm btn-pill ${masteryFilter === lvl ? "btn-active" : "btn-ghost"}`}
                onClick={() => setMasteryFilter(lvl)}
              >
                {lvl === "all" ? "All" : MASTERY_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>

        <div style={{ borderBlockStart: "1px solid var(--hairline)", paddingBlockStart: 10 }}>
          <div className="label" style={{ marginBlockEnd: 6 }}>
            Saved Songs ({filteredSongs.length})
          </div>
          {filteredSongs.length === 0 && (
            <div className="empty-state">No songs match that filter.</div>
          )}
          {filteredSongs.map((song) => {
            const active = selectedSong?.id === song.id;
            return (
              <button
                key={song.id}
                type="button"
                className={`chapter-nav-btn ${active ? "active" : ""}`}
                onClick={() => onSelectSong(song.id)}
              >
                <span className="label" style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                  <span>
                    {song.key} · {Math.round(song.bpm)} BPM
                  </span>
                  <span>{song.mastery_pct}%</span>
                </span>
                <span className="chapter-nav-title">
                  <span>{song.title}</span>
                </span>
                <span className="text-muted" style={{ fontSize: 11.5 }}>
                  {song.artist}
                  {song.capo > 0 ? ` · Capo ${song.capo}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Content Feed */}
      <main className="chronicles-feed">
        {(showIngest || !selectedSong) && (
          <IngestPanel
            tunings={tunings}
            geminiConfigured={geminiConfigured}
            onSongCreated={(created) => {
              onSongCreated(created);
              setShowIngest(false);
            }}
            onClose={selectedSong ? () => setShowIngest(false) : undefined}
          />
        )}

        {selectedSong && (
          <>
            {/* Song Hero Dossier */}
            <article className="sticker">
              <div className="panel-header">
                <div className="controls-group">
                  <span className="chip ink">{selectedSong.guitar_type}</span>
                  <span className="chip">{selectedSong.tuning_name}</span>
                  {selectedSong.capo > 0 && (
                    <span className="chip yellow">Capo {selectedSong.capo}</span>
                  )}
                  <span className="chip">{selectedSong.time_signature}</span>
                </div>

                <div className="controls-group">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenPractice(selectedSong.id)}
                  >
                    <Play size={13} />
                    Practice Lab
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onOpenStudio(selectedSong.id)}
                  >
                    <Music size={13} />
                    Studio ({selectedSong.takes.length})
                  </button>
                  {selectedSong.audio_url && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={handleReanalyze}
                      title="Re-run DSP and Gemini audio analysis"
                    >
                      <RefreshCw size={13} />
                      Re-analyze
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={handleDeleteSong}
                    title="Delete song from registry"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <h2 className="question">
                <span className="marker">{selectedSong.title}</span>
              </h2>
              <p className="text-graphite" style={{ margin: "6px 0 14px", fontSize: 15 }}>
                {selectedSong.artist}
                {selectedSong.album ? ` · ${selectedSong.album}` : ""}
                {selectedSong.year ? ` (${selectedSong.year})` : ""}
              </p>

              {/* Mastery Switch */}
              <div className="controls-bar" style={{ marginBlockEnd: 14 }}>
                <div className="controls-group">
                  <span className="label">Mastery:</span>
                  <div className="switch" role="group" aria-label="Mastery status">
                    {(["wishlist", "learning", "practicing", "gig_ready"] as MasteryLevel[]).map(
                      (lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          aria-pressed={selectedSong.mastery === lvl}
                          onClick={() => handleMasteryChange(lvl)}
                        >
                          {MASTERY_LABELS[lvl]}
                        </button>
                      ),
                    )}
                  </div>
                </div>
                <span className="chip lime">{selectedSong.mastery_pct}% Sections Mastered</span>
              </div>

              <div className="facts-grid">
                <div className="fact-item">
                  <span className="label">Key &amp; Tempo</span>
                  <p className="mono">
                    {selectedSong.key} · {selectedSong.bpm} BPM
                  </p>
                </div>
                <div className="fact-item">
                  <span className="label">Strumming / Feel</span>
                  <p>{selectedSong.strumming_pattern || "Not set yet"}</p>
                </div>
                <div className="fact-item">
                  <span className="label">Tone &amp; Rig Notes</span>
                  <p>{selectedSong.tone_notes || "Clean or acoustic"}</p>
                </div>
                <div className="fact-item">
                  <span className="label">Practice Notes</span>
                  <p>{selectedSong.notes || "Add personal cues below."}</p>
                </div>
              </div>

              {selectedSong.audio_url && (
                <div className="waveform-box" style={{ marginBlockStart: 14, display: "grid", gap: 8 }}>
                  <div className="controls-bar">
                    <span className="label">Source Backing Audio</span>
                    <span className="mono text-muted" style={{ fontSize: 11 }}>
                      {selectedSong.audio_peaks.length} peak bars indexed
                    </span>
                  </div>
                  {selectedSong.audio_peaks.length > 0 && (
                    <svg
                      viewBox={`0 0 ${selectedSong.audio_peaks.length * 4} 42`}
                      style={{ width: "100%", height: 42 }}
                      aria-label="Audio waveform preview"
                    >
                      {selectedSong.audio_peaks.map((pk, idx) => {
                        const h = Math.max(3, pk * 36);
                        return (
                          <rect
                            key={`pk-${idx}`}
                            x={idx * 4}
                            y={(42 - h) / 2}
                            width={2.5}
                            height={h}
                            rx={1}
                            fill="var(--neon-cyan)"
                          />
                        );
                      })}
                    </svg>
                  )}
                  <audio controls preload="none" src={selectedSong.audio_url} style={{ width: "100%" }} />
                </div>
              )}
            </article>

            {/* Research Links & Provenance Log */}
            <section className="panel" aria-labelledby="provenance-heading">
              <div className="panel-header">
                <div>
                  <span className="label">Honest Pipeline Trace</span>
                  <h3 id="provenance-heading" className="panel-title">
                    Research Links &amp; Tab Provenance
                  </h3>
                </div>
              </div>

              <div className="controls-group" style={{ marginBlockEnd: 12 }}>
                {Object.entries(selectedSong.research_links).map(([site, href]) => (
                  <a
                    key={site}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="chip interactive"
                  >
                    <ExternalLink size={11} />
                    {site.replace("_", " ")}
                  </a>
                ))}
                {selectedSong.sources
                  .filter((src) => Boolean(src.url))
                  .map((src, idx) => (
                    <a
                      key={`src-${idx}`}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="chip ink interactive"
                    >
                      <ExternalLink size={11} />
                      Source ({src.platform})
                    </a>
                  ))}
              </div>

              <div className="provenance-list">
                {selectedSong.provenance.map((prov, idx) => (
                  <div key={`prov-${idx}`} className="provenance-row">
                    <span className={statusChipClass(prov.status)}>{prov.status}</span>
                    <span className="mono" style={{ fontWeight: 700, fontSize: 11.5 }}>
                      {prov.stage}
                    </span>
                    <span style={{ flex: "1 1 240px" }}>{prov.detail}</span>
                    {prov.confidence !== null && prov.confidence !== undefined && (
                      <span className="mono text-muted" style={{ fontSize: 11 }}>
                        {Math.round(prov.confidence * 100)}% conf
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Chord Voicings */}
            {selectedSong.chord_voicings.length > 0 && (
              <section className="panel" aria-labelledby="voicings-heading">
                <div className="panel-header">
                  <div>
                    <span className="label">Click any chord to audition</span>
                    <h3 id="voicings-heading" className="panel-title">
                      Chord Voicings ({selectedSong.chord_voicings.length})
                    </h3>
                  </div>
                </div>
                <div className="chord-strip">
                  {selectedSong.chord_voicings.map((voicing) => (
                    <ChordDiagram
                      key={voicing.name}
                      voicing={voicing}
                      tuningNotes={selectedSong.tuning_notes}
                      capo={selectedSong.capo}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Inline Tab & Song Editor */}
            <section className="panel" aria-labelledby="editor-heading">
              <div className="panel-header">
                <div>
                  <span className="label">Registry Editor &amp; Tab Compiler</span>
                  <h3 id="editor-heading" className="panel-title">
                    Edit Song Metadata, Sections &amp; 6-String Tabs
                  </h3>
                </div>
                <button type="button" className="btn btn-sm btn-ghost" onClick={handleAddSection}>
                  <Plus size={13} />
                  Add Section
                </button>
              </div>

              {errorMsg && (
                <div className="warning-banner" style={{ marginBlockEnd: 10 }} role="alert">
                  {errorMsg}
                </div>
              )}
              {busyMsg && (
                <div className="guardrail-box safe" style={{ marginBlockEnd: 10, fontSize: 12.5 }}>
                  {busyMsg}
                </div>
              )}
              {tabPreviewSummary && (
                <div className="guardrail-box caution" style={{ marginBlockEnd: 10, fontSize: 12.5 }}>
                  {tabPreviewSummary}
                </div>
              )}

              <div style={{ display: "grid", gap: 12 }}>
                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="ed-title" className="field-label">Title</label>
                    <input
                      id="ed-title"
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ed-artist" className="field-label">Artist</label>
                    <input
                      id="ed-artist"
                      type="text"
                      value={editArtist}
                      onChange={(e) => setEditArtist(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-grid-3">
                  <div className="field">
                    <label htmlFor="ed-key" className="field-label">Key</label>
                    <input
                      id="ed-key"
                      type="text"
                      value={editKey}
                      onChange={(e) => setEditKey(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ed-bpm" className="field-label">BPM</label>
                    <input
                      id="ed-bpm"
                      type="number"
                      min={20}
                      max={300}
                      value={editBpm}
                      onChange={(e) => setEditBpm(Number(e.target.value) || 100)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ed-ts" className="field-label">Time Signature</label>
                    <select
                      id="ed-ts"
                      value={editTs}
                      onChange={(e) => setEditTs(e.target.value)}
                    >
                      <option value="4/4">4/4</option>
                      <option value="6/8">6/8</option>
                      <option value="3/4">3/4</option>
                    </select>
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="ed-tuning" className="field-label">Tuning Preset</label>
                    <select
                      id="ed-tuning"
                      value={editTuningName}
                      onChange={(e) => setEditTuningName(e.target.value)}
                    >
                      {tunings.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ed-capo" className="field-label">Capo Fret</label>
                    <input
                      id="ed-capo"
                      type="number"
                      min={0}
                      max={12}
                      value={editCapo}
                      onChange={(e) => setEditCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))}
                    />
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="ed-strum" className="field-label">Strumming Pattern</label>
                    <input
                      id="ed-strum"
                      type="text"
                      value={editStrum}
                      onChange={(e) => setEditStrum(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ed-tone" className="field-label">Tone / Rig Notes</label>
                    <input
                      id="ed-tone"
                      type="text"
                      value={editTone}
                      onChange={(e) => setEditTone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="ed-notes" className="field-label">Personal Notes</label>
                  <textarea
                    id="ed-notes"
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </div>

                {editSections.map((sec, idx) => (
                  <fieldset key={sec.id} style={{ display: "grid", gap: 10 }}>
                    <legend>
                      Section {idx + 1}: {sec.name} ({sec.events.length} events)
                    </legend>
                    <div className="controls-bar">
                      <div className="form-grid-2" style={{ flex: "1 1 320px" }}>
                        <div className="field">
                          <label htmlFor={`sec-name-${idx}`} className="field-label">Section Name</label>
                          <input
                            id={`sec-name-${idx}`}
                            type="text"
                            value={sec.name}
                            onChange={(e) => updateSectionField(idx, "name", e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`sec-chords-${idx}`} className="field-label">
                            Chords (comma-separated)
                          </label>
                          <input
                            id={`sec-chords-${idx}`}
                            type="text"
                            value={sec.chords.join(", ")}
                            onChange={(e) =>
                              updateSectionField(
                                idx,
                                "chords",
                                e.target.value
                                  .split(",")
                                  .map((c) => c.trim())
                                  .filter(Boolean),
                              )
                            }
                          />
                        </div>
                      </div>
                      <div className="controls-group">
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => handlePreviewSectionTab(sec)}
                        >
                          <Sparkles size={12} />
                          Test Compile
                        </button>
                        {editSections.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => removeSection(idx)}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor={`sec-lyrics-${idx}`} className="field-label">
                        Lyrics &amp; ChordPro Cues
                      </label>
                      <textarea
                        id={`sec-lyrics-${idx}`}
                        rows={2}
                        className="textarea-mono"
                        value={sec.lyrics_chords}
                        onChange={(e) => updateSectionField(idx, "lyrics_chords", e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor={`sec-tab-${idx}`} className="field-label">
                        6-String ASCII Guitar Tab
                      </label>
                      <textarea
                        id={`sec-tab-${idx}`}
                        rows={7}
                        className="textarea-mono"
                        value={sec.tab_ascii}
                        onChange={(e) => updateSectionField(idx, "tab_ascii", e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor={`sec-tip-${idx}`} className="field-label">Practice Tip</label>
                      <input
                        id={`sec-tip-${idx}`}
                        type="text"
                        value={sec.practice_tip}
                        onChange={(e) => updateSectionField(idx, "practice_tip", e.target.value)}
                      />
                    </div>
                  </fieldset>
                ))}

                <div className="controls-bar">
                  <span className="text-muted" style={{ fontSize: 12 }}>
                    Saving compiles all 6-string ASCII tabs into playable Practice Lab &amp; MIDI beat events.
                  </span>
                  <div className="controls-group">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => handleSaveEdits(false)}
                    >
                      <Save size={14} />
                      Save Changes
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => handleSaveEdits(true)}
                    >
                      <CheckCircle2 size={14} />
                      Save &amp; Mark Hand-Verified
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
