import {
  Download,
  ExternalLink,
  FolderOpen,
  Mic,
  Play,
  Save,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { deleteStudioTake, exportGarageBandBundle, uploadStudioTake } from "../api";
import { guitarSynth } from "../audio/guitarSynth";
import type { ExportGarageBandResponse, SongEntry } from "../types";

interface StudioViewProps {
  songs: SongEntry[];
  selectedSongId: string | null;
  garagebandInstalled: boolean;
  onSelectSong: (songId: string) => void;
  onSongUpdated: (song: SongEntry) => void;
}

function getBeatsPerBar(ts: string): number {
  const n = parseInt(ts.split("/")[0] || "4", 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "", ext: ".webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: ".webm" },
    { mimeType: "audio/webm", ext: ".webm" },
    { mimeType: "audio/mp4", ext: ".m4a" },
  ];
  for (const item of candidates) {
    if (MediaRecorder.isTypeSupported(item.mimeType)) {
      return item;
    }
  }
  return { mimeType: "", ext: ".webm" };
}

export function StudioView({
  songs,
  selectedSongId,
  garagebandInstalled,
  onSelectSong,
  onSongUpdated,
}: StudioViewProps) {
  const song = songs.find((s) => s.id === selectedSongId) ?? songs[0] ?? null;

  // Input & recording state
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [micArmed, setMicArmed] = useState<boolean>(false);
  const [recording, setRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [vuLevel, setVuLevel] = useState<number>(0);
  const [studioError, setStudioError] = useState<string | null>(null);

  // Guide tracks while recording / auditioning
  const [guideClickOn, setGuideClickOn] = useState<boolean>(true);
  const [guideSynthOn, setGuideSynthOn] = useState<boolean>(true);
  const [guideBackingOn, setGuideBackingOn] = useState<boolean>(false);

  // Newly captured take awaiting save
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [pendingExt, setPendingExt] = useState<string>(".webm");
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [takeName, setTakeName] = useState<string>("Guitar Take 1");
  const [takeSectionId, setTakeSectionId] = useState<string>("");
  const [takeNotes, setTakeNotes] = useState<string>("");
  const [savingTake, setSavingTake] = useState<boolean>(false);

  // GarageBand export state
  const [selectedTakeIds, setSelectedTakeIds] = useState<string[]>([]);
  const [includeBackingWav, setIncludeBackingWav] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportResult, setExportResult] = useState<ExportGarageBandResponse | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const vuRafRef = useRef<number | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const guideLoopRef = useRef<number | null>(null);
  const backingAudioRef = useRef<HTMLAudioElement | null>(null);

  const cleanupMic = () => {
    if (vuRafRef.current !== null) {
      cancelAnimationFrame(vuRafRef.current);
      vuRafRef.current = null;
    }
    if (analyserCtxRef.current) {
      void analyserCtxRef.current.close();
      analyserCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        t.stop();
      }
      streamRef.current = null;
    }
    setMicArmed(false);
    setVuLevel(0);
  };

  const stopGuideLoops = () => {
    if (guideLoopRef.current !== null) {
      clearInterval(guideLoopRef.current);
      guideLoopRef.current = null;
    }
    if (recTimerRef.current !== null) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
      backingAudioRef.current.currentTime = 0;
    }
  };

  useEffect(() => {
    return () => {
      cleanupMic();
      stopGuideLoops();
    };
  }, []);

  useEffect(() => {
    if (!song) return;
    setTakeName(`Take ${song.takes.length + 1}`);
    setTakeSectionId(song.sections[0]?.id ?? "");
    setSelectedTakeIds(song.takes.map((t) => t.id));
    setExportResult(null);
  }, [song?.id, song?.takes.length]);

  useEffect(() => {
    return () => {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
    };
  }, [pendingUrl]);

  const armMicrophone = async () => {
    setStudioError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setStudioError("Audio recording requires navigator.mediaDevices.getUserMedia.");
      return;
    }
    cleanupMic();
    try {
      const constraints: MediaStreamConstraints = {
        audio: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, echoCancellation: false, noiseSuppression: false }
          : { echoCancellation: false, noiseSuppression: false },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === "audioinput"));

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyserCtxRef.current = ctx;

      const buf = new Float32Array(analyser.fftSize);
      const updateVu = () => {
        analyser.getFloatTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const abs = Math.abs(buf[i]);
          if (abs > peak) peak = abs;
        }
        setVuLevel(Math.min(100, Math.round(peak * 140)));
        vuRafRef.current = requestAnimationFrame(updateVu);
      };
      vuRafRef.current = requestAnimationFrame(updateVu);
      setMicArmed(true);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Could not open audio input.");
      cleanupMic();
    }
  };

  const startGuideScheduler = () => {
    if (!song) return;
    guitarSynth.ensureContext();
    const beatsPerBar = getBeatsPerBar(song.time_signature);
    const secPerBeat = 60 / Math.max(25, song.bpm);
    const section = song.sections.find((s) => s.id === takeSectionId) ?? song.sections[0];
    const totalBeats = section ? Math.max(beatsPerBar, section.bars * beatsPerBar) : beatsPerBar * 4;
    let prevBeat = -0.05;
    let lastTick = performance.now();

    if (guideBackingOn && backingAudioRef.current) {
      backingAudioRef.current.currentTime = 0;
      void backingAudioRef.current.play().catch(() => undefined);
    }

    guideLoopRef.current = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      let nextBeat = prevBeat + dt / secPerBeat;

      if (guideClickOn && Math.floor(nextBeat) > Math.floor(prevBeat)) {
        guitarSynth.clickMetronome(Math.floor(nextBeat) % beatsPerBar === 0, 0.45);
      }
      if (guideSynthOn && section) {
        for (const ev of section.events) {
          if (ev.beat > prevBeat && ev.beat <= nextBeat) {
            ev.notes.forEach((n) =>
              guitarSynth.pluckGuitarNote(n.string, n.fret, song.tuning_notes, song.capo, {
                durationSec: Math.max(0.35, ev.duration * secPerBeat * 1.25),
                technique: n.technique,
                volume: 0.42,
              }),
            );
          }
        }
      }
      if (nextBeat >= totalBeats) {
        nextBeat -= totalBeats;
      }
      prevBeat = nextBeat;
    }, 25);
  };

  const startRecording = async () => {
    if (!song) return;
    setStudioError(null);
    if (!streamRef.current) {
      await armMicrophone();
    }
    if (!streamRef.current) return;

    const { mimeType, ext } = pickSupportedRecorderMime();
    chunksRef.current = [];
    setPendingExt(ext);
    if (pendingUrl) {
      URL.revokeObjectURL(pendingUrl);
      setPendingUrl(null);
    }
    setPendingBlob(null);

    try {
      const recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType })
        : new MediaRecorder(streamRef.current);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopGuideLoops();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        setPendingBlob(blob);
        setPendingUrl(URL.createObjectURL(blob));
        setRecording(false);
      };
      recorderRef.current = recorder;
      recorder.start(200);
      setRecordSeconds(0);
      setRecording(true);
      startGuideScheduler();
      recTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "MediaRecorder could not start.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      stopGuideLoops();
      setRecording(false);
    }
  };

  const handleSaveTake = async () => {
    if (!song || !pendingBlob) return;
    setSavingTake(true);
    setStudioError(null);
    try {
      const updated = await uploadStudioTake(song.id, {
        blob: pendingBlob,
        filename: `recording${pendingExt}`,
        name: takeName.trim() || `Take ${song.takes.length + 1}`,
        section_id: takeSectionId || null,
        bpm: song.bpm,
        notes: takeNotes,
      });
      onSongUpdated(updated);
      if (pendingUrl) URL.revokeObjectURL(pendingUrl);
      setPendingBlob(null);
      setPendingUrl(null);
      setTakeNotes("");
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Could not upload take.");
    } finally {
      setSavingTake(false);
    }
  };

  const handleDeleteTake = async (takeId: string) => {
    if (!song) return;
    try {
      const updated = await deleteStudioTake(song.id, takeId);
      onSongUpdated(updated);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Could not delete take.");
    }
  };

  const toggleTakeExportSelection = (takeId: string) => {
    setSelectedTakeIds((prev) =>
      prev.includes(takeId) ? prev.filter((id) => id !== takeId) : [...prev, takeId],
    );
  };

  const handleGarageBandExport = async (openInGb: boolean, revealInFinder: boolean) => {
    if (!song) return;
    setExporting(true);
    setStudioError(null);
    try {
      const res = await exportGarageBandBundle(song.id, {
        take_ids: selectedTakeIds,
        include_backing: includeBackingWav,
        open_in_garageband: openInGb,
        reveal_in_finder: revealInFinder,
      });
      setExportResult(res);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "GarageBand export failed.");
    } finally {
      setExporting(false);
    }
  };

  if (!song) {
    return (
      <main className="main-workspace">
        <div className="panel empty-state">Add or select a song in 01 Registry first.</div>
      </main>
    );
  }

  return (
    <main className="main-workspace">
      {/* Studio Banner */}
      <div className="mission-banner">
        <div className="controls-group">
          <label htmlFor="studio-song-select" className="label">
            Recording Project:
          </label>
          <select
            id="studio-song-select"
            value={song.id}
            onChange={(e) => onSelectSong(e.target.value)}
          >
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} — {s.artist}
              </option>
            ))}
          </select>
          <span className="chip lime">
            {song.bpm} BPM · {song.time_signature}
          </span>
          <span className="chip">{song.key}</span>
          <span className="chip">{song.tuning_name}</span>
        </div>

        <span className="chip ink">
          {song.takes.length} {song.takes.length === 1 ? "Take" : "Takes"} Recorded
        </span>
      </div>

      {studioError && (
        <div className="warning-banner" role="alert">
          {studioError}
        </div>
      )}

      <div className="studio-grid">
        {/* Left: Multi-Track Recording Booth & Takes Locker */}
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <section className="sticker" aria-label="Multi-track recording booth">
            <div className="panel-header">
              <div>
                <span className="label">4-Track Sketchpad</span>
                <h2 className="panel-title">Personal Recording Booth</h2>
              </div>
              <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                {recording ? `REC 0:${String(recordSeconds).padStart(2, "0")}` : micArmed ? "MIC ARMED" : "STANDBY"}
              </span>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              {/* Guide Tracks */}
              <div className="studio-track">
                <div className="controls-bar">
                  <span className="label">Guide Playback While Recording</span>
                  <div className="controls-group">
                    <button
                      type="button"
                      className={`btn btn-sm ${guideClickOn ? "btn-active" : "btn-ghost"}`}
                      onClick={() => setGuideClickOn((v) => !v)}
                    >
                      Metronome Click
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${guideSynthOn ? "btn-active" : "btn-ghost"}`}
                      onClick={() => setGuideSynthOn((v) => !v)}
                    >
                      Tab Synth Guide
                    </button>
                    {song.audio_url && (
                      <button
                        type="button"
                        className={`btn btn-sm ${guideBackingOn ? "btn-active" : "btn-ghost"}`}
                        onClick={() => setGuideBackingOn((v) => !v)}
                      >
                        Backing Audio
                      </button>
                    )}
                  </div>
                </div>
                {song.audio_url && (
                  <audio ref={backingAudioRef} src={song.audio_url} controls style={{ width: "100%" }} />
                )}
              </div>

              {/* Input Device & VU Meter */}
              <div className="studio-track">
                <div className="controls-bar">
                  <div className="controls-group">
                    <label htmlFor="audio-input-select" className="label">
                      Mic / Interface:
                    </label>
                    <select
                      id="audio-input-select"
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                    >
                      <option value="">Default Mac Input</option>
                      {devices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Audio Input ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="controls-group">
                    <button
                      type="button"
                      className={`btn btn-sm ${micArmed ? "btn-active" : "btn-ghost"}`}
                      onClick={micArmed ? cleanupMic : armMicrophone}
                      disabled={recording}
                    >
                      <Mic size={13} />
                      {micArmed ? "Disarm Mic" : "Arm Input"}
                    </button>
                    {!recording ? (
                      <button type="button" className="btn btn-sm" onClick={startRecording}>
                        <Mic size={13} />
                        Record Take
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-danger" onClick={stopRecording}>
                        <Square size={13} />
                        Stop Recording
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="controls-bar" style={{ marginBlockEnd: 4 }}>
                    <span className="label">Input Level (VU)</span>
                    <span className="mono text-muted" style={{ fontSize: 11 }}>{vuLevel}%</span>
                  </div>
                  <div className="vu-track">
                    <div className="vu-fill" style={{ inlineSize: `${vuLevel}%` }} />
                  </div>
                </div>
              </div>

              {/* New Take Preview & Save */}
              {pendingUrl && (
                <div className="guardrail-box safe" style={{ display: "grid", gap: 10 }}>
                  <div className="controls-bar">
                    <strong>New Recorded Take Ready</strong>
                    <span className="chip lime">Transcodes to 44.1 kHz WAV on save</span>
                  </div>
                  <audio controls src={pendingUrl} style={{ width: "100%" }} />

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="take-name-input" className="field-label">Take Name</label>
                      <input
                        id="take-name-input"
                        type="text"
                        value={takeName}
                        onChange={(e) => setTakeName(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="take-sec-select" className="field-label">Section Tag</label>
                      <select
                        id="take-sec-select"
                        value={takeSectionId}
                        onChange={(e) => setTakeSectionId(e.target.value)}
                      >
                        <option value="">Full Song / Free Jam</option>
                        {song.sections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="take-notes-input" className="field-label">Take Notes (mic, pickup, pedal)</label>
                    <input
                      id="take-notes-input"
                      type="text"
                      placeholder="e.g. Strat neck pickup, room mic 18 inches back"
                      value={takeNotes}
                      onChange={(e) => setTakeNotes(e.target.value)}
                    />
                  </div>

                  <div className="controls-group">
                    <button
                      type="button"
                      className="btn"
                      onClick={handleSaveTake}
                      disabled={savingTake}
                    >
                      <Save size={14} />
                      {savingTake ? "Converting to WAV..." : "Save Take to Song"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        if (pendingUrl) URL.revokeObjectURL(pendingUrl);
                        setPendingUrl(null);
                        setPendingBlob(null);
                      }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Saved Takes Locker */}
          <section className="panel" aria-label="Recorded takes locker">
            <div className="panel-header">
              <div>
                <span className="label">Stored in library/media/{song.id}/</span>
                <h3 className="panel-title">Takes Locker ({song.takes.length})</h3>
              </div>
            </div>

            {song.takes.length === 0 ? (
              <div className="empty-state">
                No guitar takes recorded yet. Arm your mic or audio interface above and hit Record Take.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 10 }}>
                {song.takes.map((take) => (
                  <div key={take.id} className="take-row">
                    <div className="controls-bar">
                      <div className="controls-group">
                        <input
                          type="checkbox"
                          aria-label={`Include ${take.name} in GarageBand export`}
                          checked={selectedTakeIds.includes(take.id)}
                          onChange={() => toggleTakeExportSelection(take.id)}
                        />
                        <strong>{take.name}</strong>
                        <span className="chip">{take.duration_sec.toFixed(1)}s</span>
                        <span className="chip">{Math.round(take.bpm)} BPM</span>
                        {take.wav_path && <span className="chip lime">WAV</span>}
                      </div>

                      <div className="controls-group">
                        <a
                          href={take.audio_url}
                          download={`${take.id}.wav`}
                          className="btn btn-sm btn-ghost"
                        >
                          <Download size={12} />
                          WAV
                        </a>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => handleDeleteTake(take.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {take.peaks.length > 0 && (
                      <svg
                        viewBox={`0 0 ${take.peaks.length * 4} 32`}
                        style={{ width: "100%", height: 32 }}
                        aria-label={`${take.name} waveform`}
                      >
                        {take.peaks.map((pk, idx) => {
                          const h = Math.max(2, pk * 28);
                          return (
                            <rect
                              key={`tk-${take.id}-${idx}`}
                              x={idx * 4}
                              y={(32 - h) / 2}
                              width={2.5}
                              height={h}
                              rx={1}
                              fill="var(--primary)"
                            />
                          );
                        })}
                      </svg>
                    )}

                    <audio controls preload="none" src={take.audio_url} style={{ width: "100%" }} />
                    {take.notes && (
                      <span className="text-muted" style={{ fontSize: 12 }}>
                        {take.notes}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: GarageBand & DAW Bridge */}
        <aside className="panel" aria-label="GarageBand and DAW export bridge">
          <div className="panel-header">
            <div>
              <span className="label">DAW Session Bridge</span>
              <h3 className="panel-title">GarageBand &amp; Logic Handoff</h3>
            </div>
            <span className={`chip ${garagebandInstalled ? "lime" : "yellow"}`}>
              {garagebandInstalled ? "GarageBand Detected" : "MIDI + WAV Ready"}
            </span>
          </div>

          <p className="text-graphite" style={{ fontSize: 13, marginTop: 0 }}>
            Exports a 4-track Type 1 MIDI file (<strong>Tempo &amp; Section Markers</strong>,{" "}
            <strong>Guitar Tab</strong>, <strong>Chord Guide</strong>, and{" "}
            <strong>Click Track</strong>) alongside your selected 44.1 kHz PCM <code>.wav</code>{" "}
            takes.
          </p>

          <div style={{ display: "grid", gap: 10 }}>
            {song.audio_url && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeBackingWav}
                  onChange={(e) => setIncludeBackingWav(e.target.checked)}
                />
                Include <code>backing.wav</code> in bundle
              </label>
            )}

            <a
              href={`/api/songs/${encodeURIComponent(song.id)}/export/midi`}
              download={`${song.id}.mid`}
              className="btn btn-ghost"
            >
              <Download size={14} />
              Download 4-Track MIDI ({song.id}.mid)
            </a>

            <button
              type="button"
              className="btn"
              disabled={exporting}
              onClick={() => handleGarageBandExport(false, false)}
            >
              <Volume2 size={14} />
              {exporting ? "Exporting..." : "Export GarageBand Bundle (.mid + .wav)"}
            </button>

            {garagebandInstalled && (
              <button
                type="button"
                className="btn btn-active"
                disabled={exporting}
                onClick={() => handleGarageBandExport(true, false)}
              >
                <Play size={14} />
                Open MIDI in GarageBand
              </button>
            )}

            <button
              type="button"
              className="btn btn-ghost"
              disabled={exporting}
              onClick={() => handleGarageBandExport(false, true)}
            >
              <FolderOpen size={14} />
              Export &amp; Reveal in Finder
            </button>
          </div>

          {exportResult && (
            <div className="guardrail-box safe" style={{ marginBlockStart: 14, display: "grid", gap: 6, fontSize: 12.5 }}>
              <strong>{exportResult.message}</strong>
              <span className="mono" style={{ wordBreak: "break-all" }}>
                Folder: {exportResult.export_dir}
              </span>
              <span className="mono" style={{ wordBreak: "break-all" }}>
                MIDI: {exportResult.midi_path}
              </span>
              {exportResult.wav_files.length > 0 && (
                <span>WAV tracks: {exportResult.wav_files.join(", ")}</span>
              )}
              <span>
                Tip: Open the <code>.mid</code> file first in GarageBand to lock BPM ({song.bpm})
                and markers, then drag in your <code>.wav</code> takes at Bar 1.
              </span>
            </div>
          )}

          <div style={{ marginBlockStart: 16, borderBlockStart: "1px solid var(--hairline)", paddingBlockStart: 12 }}>
            <span className="label">Quick Research Links</span>
            <div className="controls-group" style={{ marginBlockStart: 6 }}>
              {Object.entries(song.research_links).map(([k, href]) => (
                <a
                  key={k}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="chip interactive"
                >
                  <ExternalLink size={11} />
                  {k.replace("_", " ")}
                </a>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
