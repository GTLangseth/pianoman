import type {
  ArchitectureSnapshot,
  DifficultyLevel,
  ExportGarageBandResponse,
  GuitarType,
  HealthStatus,
  MasteryLevel,
  ParseTabResponse,
  SongEntry,
  SongSection,
  TuningPreset,
} from "./types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) {
        detail = typeof errBody.detail === "string" ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>("/api/health");
}

export function fetchTunings(): Promise<TuningPreset[]> {
  return requestJson<TuningPreset[]>("/api/tunings");
}

export function fetchSongs(): Promise<SongEntry[]> {
  return requestJson<SongEntry[]>("/api/songs");
}

export function createSong(payload: {
  title: string;
  artist: string;
  guitar_type: GuitarType;
  key: string;
  bpm: number;
  time_signature: string;
  tuning_name: string;
  tuning_notes: string[];
  capo: number;
  difficulty: DifficultyLevel;
  strumming_pattern: string;
  tone_notes: string;
  notes: string;
  tab_ascii: string;
  lyrics_chords: string;
  chords: string[];
  source_url: string;
}): Promise<SongEntry> {
  return requestJson<SongEntry>("/api/songs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function updateSong(
  songId: string,
  payload: Partial<{
    title: string;
    artist: string;
    album: string;
    year: number | null;
    guitar_type: GuitarType;
    key: string;
    bpm: number;
    time_signature: string;
    tuning_name: string;
    tuning_notes: string[];
    capo: number;
    difficulty: DifficultyLevel;
    mastery: MasteryLevel;
    tags: string[];
    tone_notes: string;
    strumming_pattern: string;
    notes: string;
    sections: SongSection[];
    mark_hand_verified: boolean;
  }>,
): Promise<SongEntry> {
  return requestJson<SongEntry>(`/api/songs/${encodeURIComponent(songId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deleteSong(songId: string): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(`/api/songs/${encodeURIComponent(songId)}`, {
    method: "DELETE",
  });
}

export function ingestUrl(payload: {
  url: string;
  title_hint: string;
  artist_hint: string;
  download_audio: boolean;
  run_gemini: boolean;
  guitar_type: GuitarType;
  notes: string;
}): Promise<SongEntry> {
  return requestJson<SongEntry>("/api/ingest/url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function ingestAudioFile(payload: {
  file: File;
  title: string;
  artist: string;
  guitar_type: GuitarType;
  run_gemini: boolean;
}): Promise<SongEntry> {
  const form = new FormData();
  form.append("file", payload.file);
  form.append("title", payload.title);
  form.append("artist", payload.artist);
  form.append("guitar_type", payload.guitar_type);
  form.append("run_gemini", String(payload.run_gemini));
  return requestJson<SongEntry>("/api/ingest/audio", {
    method: "POST",
    body: form,
  });
}

export function reanalyzeSong(songId: string, runGemini = true): Promise<SongEntry> {
  return requestJson<SongEntry>(
    `/api/songs/${encodeURIComponent(songId)}/analyze?run_gemini=${runGemini}`,
    { method: "POST" },
  );
}

export function parseTabPreview(
  songId: string,
  payload: {
    tab_ascii: string;
    lyrics_chords: string;
    beats_per_bar: number;
    tuning_notes: string[];
  },
): Promise<ParseTabResponse> {
  return requestJson<ParseTabResponse>(`/api/songs/${encodeURIComponent(songId)}/parse-tab`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function uploadStudioTake(
  songId: string,
  payload: {
    blob: Blob;
    filename: string;
    name: string;
    section_id?: string | null;
    bpm: number;
    notes: string;
  },
): Promise<SongEntry> {
  const form = new FormData();
  form.append("file", payload.blob, payload.filename);
  form.append("name", payload.name);
  if (payload.section_id) {
    form.append("section_id", payload.section_id);
  }
  form.append("bpm", String(payload.bpm));
  form.append("notes", payload.notes);
  return requestJson<SongEntry>(`/api/songs/${encodeURIComponent(songId)}/takes`, {
    method: "POST",
    body: form,
  });
}

export function deleteStudioTake(songId: string, takeId: string): Promise<SongEntry> {
  return requestJson<SongEntry>(
    `/api/songs/${encodeURIComponent(songId)}/takes/${encodeURIComponent(takeId)}`,
    { method: "DELETE" },
  );
}

export function exportGarageBandBundle(
  songId: string,
  payload: {
    take_ids?: string[] | null;
    include_backing: boolean;
    open_in_garageband: boolean;
    reveal_in_finder: boolean;
  },
): Promise<ExportGarageBandResponse> {
  return requestJson<ExportGarageBandResponse>(
    `/api/songs/${encodeURIComponent(songId)}/export/garageband`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export function fetchArchitecture(): Promise<ArchitectureSnapshot> {
  return requestJson<ArchitectureSnapshot>("/api/architecture");
}
