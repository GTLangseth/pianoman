export type AppMode = "registry" | "practice" | "studio" | "architecture";

export type PlatformType =
  | "youtube"
  | "spotify"
  | "instagram"
  | "local_audio"
  | "ultimate_guitar"
  | "songsterr"
  | "manual";

export type ProvenanceStage =
  | "metadata"
  | "audio_dsp"
  | "gemini_audio"
  | "web_research"
  | "hand_verified"
  | "seed_arrangement";

export type ProvenanceStatus = "completed" | "estimated" | "fallback" | "skipped";

export type MasteryLevel = "wishlist" | "learning" | "practicing" | "gig_ready";
export type DifficultyLevel = "beginner" | "intermediate" | "advanced";
export type GuitarType = "acoustic" | "electric" | "classical" | "any";

export interface SourceLink {
  platform: PlatformType;
  url: string;
  title: string;
  thumbnail_url?: string | null;
  fetched_at: string;
}

export interface ProvenanceRecord {
  stage: ProvenanceStage;
  status: ProvenanceStatus;
  detail: string;
  confidence?: number | null;
  timestamp: string;
}

export interface ChordVoicing {
  name: string;
  frets: number[]; // length 6 [E, A, D, G, B, e]; -1 = muted, 0 = open
  fingers: number[];
  base_fret: number;
  barres: number[];
}

export interface TabNote {
  string: number; // 1 = high e .. 6 = low E
  fret: number; // -1 = muted 'x'
  technique?: string | null;
}

export interface TabEvent {
  beat: number;
  duration: number;
  notes: TabNote[];
  chord?: string | null;
  lyric?: string | null;
}

export interface SongSection {
  id: string;
  name: string;
  kind: string;
  bars: number;
  mastered: boolean;
  chords: string[];
  strumming: string;
  technique_tags: string[];
  lyrics_chords: string;
  tab_ascii: string;
  events: TabEvent[];
  practice_tip: string;
}

export interface StudioTake {
  id: string;
  name: string;
  created_at: string;
  duration_sec: number;
  bpm: number;
  section_id?: string | null;
  audio_url: string;
  wav_path: string;
  peaks: number[];
  notes: string;
  favorite: boolean;
}

export interface SongEntry {
  id: string;
  title: string;
  artist: string;
  album: string;
  year?: number | null;
  instrument: string;
  guitar_type: GuitarType;
  key: string;
  bpm: number;
  time_signature: string;
  tuning_name: string;
  tuning_notes: string[]; // [low E .. high e]
  capo: number;
  difficulty: DifficultyLevel;
  mastery: MasteryLevel;
  mastery_pct: number;
  tags: string[];
  sources: SourceLink[];
  provenance: ProvenanceRecord[];
  audio_url?: string | null;
  audio_peaks: number[];
  tone_notes: string;
  strumming_pattern: string;
  notes: string;
  chord_voicings: ChordVoicing[];
  sections: SongSection[];
  takes: StudioTake[];
  research_links: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface TuningPreset {
  id: string;
  name: string;
  short_label: string;
  notes: string[];
}

export interface HealthStatus {
  status: string;
  gemini_configured: boolean;
  gemini_model: string;
  ffmpeg_available: boolean;
  ytdlp_available: boolean;
  garageband_installed: boolean;
  song_count: number;
}

export interface ParseTabResponse {
  events: TabEvent[];
  bars: number;
  chords: string[];
  chord_voicings: ChordVoicing[];
}

export interface ExportGarageBandResponse {
  export_dir: string;
  midi_path: string;
  midi_download_url: string;
  wav_files: string[];
  session_notes_path: string;
  opened_garageband: boolean;
  revealed_in_finder: boolean;
  message: string;
}

export type ArchLane = "sources" | "ingest" | "core" | "outputs";
export type ArchNodeStatus = "active" | "standby" | "detected" | "local";
export type ArchAccent = "primary" | "cyan" | "violet" | "orange" | "green" | "lime";

export interface ArchNode {
  id: string;
  lane: ArchLane;
  title: string;
  subtitle: string;
  file_path: string;
  status: ArchNodeStatus;
  status_label: string;
  summary: string;
  pipelines: string[];
  route_prefixes: string[];
  accent: ArchAccent;
}

export interface ArchEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  pipelines: string[];
  dashed: boolean;
}

export interface ArchRouteInfo {
  methods: string[];
  path: string;
  name: string;
  group: string;
}

export interface ArchComponentRow {
  component: string;
  status: string;
  lives_in: string;
  role: string;
}

export interface ArchDecision {
  date: string;
  title: string;
  detail: string;
}

export interface ArchLiveStats {
  song_count: number;
  section_count: number;
  tab_event_count: number;
  take_count: number;
  media_file_count: number;
  export_bundle_count: number;
  gemini_configured: boolean;
  gemini_model: string;
  ffmpeg_available: boolean;
  ytdlp_available: boolean;
  garageband_installed: boolean;
}

export interface ArchitectureSnapshot {
  generated_at: string;
  doc_updated_at?: string | null;
  stats: ArchLiveStats;
  pipelines: Array<{ id: string; label: string }>;
  nodes: ArchNode[];
  edges: ArchEdge[];
  routes: ArchRouteInfo[];
  components: ArchComponentRow[];
  decisions: ArchDecision[];
}
