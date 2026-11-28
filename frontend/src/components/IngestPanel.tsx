import { FileAudio, Link2, Sparkles, Upload, Wrench } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createSong, ingestAudioFile, ingestUrl } from "../api";
import type { GuitarType, SongEntry, TuningPreset } from "../types";

interface IngestPanelProps {
  tunings: TuningPreset[];
  geminiConfigured: boolean;
  onSongCreated: (song: SongEntry) => void;
  onClose?: () => void;
}

type IngestTab = "url" | "audio" | "manual";

function detectUrlBadge(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "YouTube";
  if (lower.includes("spotify.com")) return "Spotify";
  if (lower.includes("instagram.com") || lower.includes("instagr.am")) return "Instagram";
  return "Link";
}

export function IngestPanel({
  tunings,
  geminiConfigured,
  onSongCreated,
  onClose,
}: IngestPanelProps) {
  const [tab, setTab] = useState<IngestTab>("url");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // URL tab state
  const [url, setUrl] = useState("");
  const [titleHint, setTitleHint] = useState("");
  const [artistHint, setArtistHint] = useState("");
  const [guitarType, setGuitarType] = useState<GuitarType>("any");
  const [downloadAudio, setDownloadAudio] = useState(true);
  const [runGemini, setRunGemini] = useState(true);
  const [urlNotes, setUrlNotes] = useState("");

  // Audio upload state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioTitle, setAudioTitle] = useState("");
  const [audioArtist, setAudioArtist] = useState("");

  // Manual tab paste state
  const [manualTitle, setManualTitle] = useState("");
  const [manualArtist, setManualArtist] = useState("");
  const [manualKey, setManualKey] = useState("G major");
  const [manualBpm, setManualBpm] = useState(100);
  const [manualTs, setManualTs] = useState("4/4");
  const [manualTuningId, setManualTuningId] = useState("standard");
  const [manualCapo, setManualCapo] = useState(0);
  const [manualLyrics, setManualLyrics] = useState("[G]Verse line [D/F#]chord cue [Em7]here [Cadd9]now");
  const [manualTab, setManualTab] = useState(
    "e|------3---------|------2---------|\n" +
      "B|------3---------|------3---------|\n" +
      "G|----0---0---0---|----2---2---2---|\n" +
      "D|--0-------0-----|--0-------0-----|\n" +
      "A|----------------|----------------|\n" +
      "E|--3-------------|--2-------------|",
  );

  const handleUrlSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    setStatusMessage("Fetching metadata, extracting audio (if accessible), and running DSP/AI...");
    try {
      const song = await ingestUrl({
        url: url.trim(),
        title_hint: titleHint,
        artist_hint: artistHint,
        download_audio: downloadAudio,
        run_gemini: runGemini,
        guitar_type: guitarType,
        notes: urlNotes,
      });
      setStatusMessage(`Added "${song.title}" to your tab registry.`);
      setUrl("");
      setTitleHint("");
      setArtistHint("");
      setUrlNotes("");
      onSongCreated(song);
    } catch (err) {
      setError(err instanceof Error ? err.message : "URL ingest failed.");
      setStatusMessage(null);
    } finally {
      setBusy(false);
    }
  };

  const handleAudioSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setError("Choose an audio file (.mp3, .wav, .m4a, .ogg, .flac) first.");
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMessage("Analyzing waveform peaks, BPM, key, and chords...");
    try {
      const song = await ingestAudioFile({
        file: audioFile,
        title: audioTitle,
        artist: audioArtist,
        guitar_type: guitarType,
        run_gemini: runGemini,
      });
      setStatusMessage(`Analyzed "${song.title}" and saved to your registry.`);
      setAudioFile(null);
      setAudioTitle("");
      setAudioArtist("");
      onSongCreated(song);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio ingest failed.");
      setStatusMessage(null);
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) {
      setError("Please enter a song title.");
      return;
    }
    setBusy(true);
    setError(null);
    const preset = tunings.find((t) => t.id === manualTuningId) ?? tunings[0];
    try {
      const song = await createSong({
        title: manualTitle.trim(),
        artist: manualArtist.trim() || "Unknown Artist",
        guitar_type: guitarType,
        key: manualKey,
        bpm: manualBpm,
        time_signature: manualTs,
        tuning_name: preset?.name ?? "Standard (EADGBE)",
        tuning_notes: preset?.notes ?? ["E2", "A2", "D3", "G3", "B3", "E4"],
        capo: manualCapo,
        difficulty: "intermediate",
        strumming_pattern: "",
        tone_notes: "",
        notes: "",
        tab_ascii: manualTab,
        lyrics_chords: manualLyrics,
        chords: [],
        source_url: "",
      });
      setStatusMessage(`Compiled and saved "${song.title}".`);
      setManualTitle("");
      setManualArtist("");
      onSongCreated(song);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save song.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sticker" aria-labelledby="ingest-panel-heading">
      <div className="panel-header">
        <div>
          <span className="label">Add Song to Registry</span>
          <h2 id="ingest-panel-heading" className="panel-title">
            Ingest Song Link, Audio Bounce, or Guitar Tab
          </h2>
        </div>
        {onClose && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            Collapse
          </button>
        )}
      </div>

      <div className="ingest-tablist" role="tablist" aria-label="Song ingest methods">
        <button
          type="button"
          role="tab"
          id="tab-url"
          className="ingest-tab"
          aria-selected={tab === "url"}
          onClick={() => setTab("url")}
        >
          <Link2 size={13} style={{ display: "inline", marginInlineEnd: 5 }} />
          YouTube / Spotify / IG URL
        </button>
        <button
          type="button"
          role="tab"
          id="tab-audio"
          className="ingest-tab"
          aria-selected={tab === "audio"}
          onClick={() => setTab("audio")}
        >
          <FileAudio size={13} style={{ display: "inline", marginInlineEnd: 5 }} />
          Upload Audio
        </button>
        <button
          type="button"
          role="tab"
          id="tab-manual"
          className="ingest-tab"
          aria-selected={tab === "manual"}
          onClick={() => setTab("manual")}
        >
          <Wrench size={13} style={{ display: "inline", marginInlineEnd: 5 }} />
          Paste Tab / Chords
        </button>
      </div>

      {error && (
        <div className="warning-banner" style={{ marginBlockEnd: 12 }} role="alert">
          {error}
        </div>
      )}
      {statusMessage && (
        <div
          className="guardrail-box safe"
          style={{ marginBlockEnd: 12, fontSize: 13 }}
          aria-live="polite"
        >
          {statusMessage}
        </div>
      )}

      {/* TAB 1: URL Ingest */}
      <div role="tabpanel" aria-labelledby="tab-url" hidden={tab !== "url"}>
        <form onSubmit={handleUrlSubmit} aria-labelledby="tab-url" style={{ display: "grid", gap: 12 }}>
          <div className="field">
            <label htmlFor="ingest-url-input" className="field-label">
              Song URL {url.trim() ? `(${detectUrlBadge(url)})` : "(YouTube, Spotify, or Instagram)"}
            </label>
            <input
              id="ingest-url-input"
              name="url"
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=... or open.spotify.com/track/... or instagram.com/reel/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>

          <div className="form-grid-3">
            <div className="field">
              <label htmlFor="url-title-hint" className="field-label">
                Title Hint (optional)
              </label>
              <input
                id="url-title-hint"
                name="title_hint"
                type="text"
                placeholder="Useful for IG reels"
                value={titleHint}
                onChange={(e) => setTitleHint(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="url-artist-hint" className="field-label">
                Artist Hint (optional)
              </label>
              <input
                id="url-artist-hint"
                name="artist_hint"
                type="text"
                placeholder="Artist or guitarist"
                value={artistHint}
                onChange={(e) => setArtistHint(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="url-guitar-type" className="field-label">
                Guitar Style
              </label>
              <select
                id="url-guitar-type"
                name="guitar_type"
                value={guitarType}
                onChange={(e) => setGuitarType(e.target.value as GuitarType)}
              >
                <option value="any">Balanced / Any</option>
                <option value="acoustic">Acoustic</option>
                <option value="electric">Electric</option>
                <option value="classical">Classical</option>
              </select>
            </div>
          </div>

          <fieldset>
            <legend>Analysis Pipeline Options</legend>
            <div className="controls-group">
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  name="download_audio"
                  checked={downloadAudio}
                  onChange={(e) => setDownloadAudio(e.target.checked)}
                />
                Extract audio via yt-dlp + run local DSP (BPM, Key, Chords)
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  name="run_gemini"
                  checked={runGemini}
                  onChange={(e) => setRunGemini(e.target.checked)}
                />
                Draft sections &amp; tab via Gemini Audio{" "}
                <span className="chip" style={{ fontSize: 10 }}>
                  {geminiConfigured ? "API Ready" : "Skips cleanly if no key"}
                </span>
              </label>
            </div>
          </fieldset>

          <div className="field">
            <label htmlFor="url-notes" className="field-label">
              Personal Notes (optional)
            </label>
            <input
              id="url-notes"
              name="notes"
              type="text"
              placeholder="e.g. Want to learn the chorus riff + clean tone"
              value={urlNotes}
              onChange={(e) => setUrlNotes(e.target.value)}
            />
          </div>

          <div className="controls-bar">
            <span className="text-muted" style={{ fontSize: 12 }}>
              Always generates direct Ultimate Guitar, Songsterr &amp; YouTube research links alongside audio analysis.
            </span>
            <button type="submit" className="btn" disabled={busy}>
              <Sparkles size={14} />
              {busy ? "Ingesting..." : "Ingest & Analyze Song"}
            </button>
          </div>
        </form>
      </div>

      {/* TAB 2: Upload Audio */}
      <div role="tabpanel" aria-labelledby="tab-audio" hidden={tab !== "audio"}>
        <form onSubmit={handleAudioSubmit} aria-labelledby="tab-audio" style={{ display: "grid", gap: 12 }}>
          <div className="field">
            <label htmlFor="audio-file-input" className="field-label">
              Audio File (.mp3, .wav, .m4a, .ogg, .flac)
            </label>
            <input
              id="audio-file-input"
              name="file"
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
              onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="audio-title" className="field-label">
                Song Title (optional)
              </label>
              <input
                id="audio-title"
                name="title"
                type="text"
                placeholder="Defaults to filename"
                value={audioTitle}
                onChange={(e) => setAudioTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="audio-artist" className="field-label">
                Artist (optional)
              </label>
              <input
                id="audio-artist"
                name="artist"
                type="text"
                placeholder="Original artist or 'My Idea'"
                value={audioArtist}
                onChange={(e) => setAudioArtist(e.target.value)}
              />
            </div>
          </div>

          <div className="controls-bar">
            <span className="text-muted" style={{ fontSize: 12 }}>
              Local DSP computes 120-bar waveform peaks, BPM, Krumhansl key, and chord skeleton offline.
            </span>
            <button type="submit" className="btn" disabled={busy || !audioFile}>
              <Upload size={14} />
              {busy ? "Analyzing..." : "Upload & Analyze Audio"}
            </button>
          </div>
        </form>
      </div>

      {/* TAB 3: Manual Paste */}
      <div role="tabpanel" aria-labelledby="tab-manual" hidden={tab !== "manual"}>
        <form onSubmit={handleManualSubmit} aria-labelledby="tab-manual" style={{ display: "grid", gap: 12 }}>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="manual-title" className="field-label">
                Song Title
              </label>
              <input
                id="manual-title"
                name="title"
                type="text"
                required
                placeholder="e.g. Blackbird / Personal Riff"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="manual-artist" className="field-label">
                Artist
              </label>
              <input
                id="manual-artist"
                name="artist"
                type="text"
                placeholder="Artist name"
                value={manualArtist}
                onChange={(e) => setManualArtist(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="field">
              <label htmlFor="manual-key" className="field-label">
                Key
              </label>
              <input
                id="manual-key"
                name="key"
                type="text"
                value={manualKey}
                onChange={(e) => setManualKey(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="manual-bpm" className="field-label">
                BPM
              </label>
              <input
                id="manual-bpm"
                name="bpm"
                type="number"
                min={30}
                max={260}
                value={manualBpm}
                onChange={(e) => setManualBpm(Number(e.target.value) || 100)}
              />
            </div>
            <div className="field">
              <label htmlFor="manual-ts" className="field-label">
                Time Signature
              </label>
              <select
                id="manual-ts"
                name="time_signature"
                value={manualTs}
                onChange={(e) => setManualTs(e.target.value)}
              >
                <option value="4/4">4/4</option>
                <option value="6/8">6/8</option>
                <option value="3/4">3/4</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="manual-tuning" className="field-label">
                Tuning
              </label>
              <select
                id="manual-tuning"
                name="tuning"
                value={manualTuningId}
                onChange={(e) => setManualTuningId(e.target.value)}
              >
                {tunings.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="manual-capo" className="field-label">
                Capo Fret
              </label>
              <input
                id="manual-capo"
                name="capo"
                type="number"
                min={0}
                max={12}
                value={manualCapo}
                onChange={(e) => setManualCapo(Math.max(0, Math.min(12, Number(e.target.value) || 0)))}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="manual-lyrics" className="field-label">
              ChordPro Chords / Lyrics
            </label>
            <input
              id="manual-lyrics"
              name="lyrics_chords"
              type="text"
              value={manualLyrics}
              onChange={(e) => setManualLyrics(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="manual-tab" className="field-label">
              6-String ASCII Guitar Tab
            </label>
            <textarea
              id="manual-tab"
              name="tab_ascii"
              rows={7}
              className="textarea-mono"
              value={manualTab}
              onChange={(e) => setManualTab(e.target.value)}
            />
          </div>

          <div className="controls-bar">
            <span className="text-muted" style={{ fontSize: 12 }}>
              Compiles ASCII tab lines into playable fretboard beats &amp; GarageBand MIDI automatically.
            </span>
            <button type="submit" className="btn" disabled={busy}>
              Save &amp; Compile Tab
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
