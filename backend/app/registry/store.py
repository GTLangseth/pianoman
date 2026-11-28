from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

from app.models import SongEntry, utc_now_iso
from app.registry.seeds import build_seed_songs

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,80}$")


def slugify_song_id(title: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    slug = slug[:64].strip("-")
    if not slug:
        slug = "untitled-song"
    if not slug[0].isalnum():
        slug = f"s-{slug}"
    return slug


def validate_song_id(song_id: str) -> str:
    if not SLUG_RE.match(song_id):
        raise ValueError(f"Invalid song ID: {song_id!r}")
    return song_id


class SongRegistryStore:
    """File-backed song registry stored under <root>/songs/<id>/song.json."""

    def __init__(self, library_root: Path | None = None) -> None:
        if library_root is None:
            repo_root = Path(__file__).resolve().parents[3]
            library_root = repo_root / "library"
        self.library_root = library_root.resolve()
        self.songs_dir = self.library_root / "songs"
        self.media_dir = self.library_root / "media"
        self.exports_dir = self.library_root / "exports"
        self.songs_dir.mkdir(parents=True, exist_ok=True)
        self.media_dir.mkdir(parents=True, exist_ok=True)
        self.exports_dir.mkdir(parents=True, exist_ok=True)
        self.ensure_seeded()

    def ensure_seeded(self) -> None:
        existing_dirs = [
            p for p in self.songs_dir.iterdir() if p.is_dir() and (p / "song.json").exists()
        ]
        if existing_dirs:
            return
        for song in build_seed_songs():
            self.save_song(song)

    def _song_json_path(self, song_id: str) -> Path:
        safe_id = validate_song_id(song_id)
        target = (self.songs_dir / safe_id / "song.json").resolve()
        if not str(target).startswith(str(self.songs_dir.resolve())):
            raise ValueError("Path escapes songs directory")
        return target

    def song_media_dir(self, song_id: str) -> Path:
        safe_id = validate_song_id(song_id)
        target = (self.media_dir / safe_id).resolve()
        if not str(target).startswith(str(self.media_dir.resolve())):
            raise ValueError("Path escapes media directory")
        target.mkdir(parents=True, exist_ok=True)
        return target

    def resolve_media_file(self, song_id: str, filename: str) -> Path:
        safe_dir = self.song_media_dir(song_id)
        candidate = (safe_dir / filename).resolve()
        if not str(candidate).startswith(str(safe_dir)):
            raise ValueError("Invalid media path")
        return candidate

    def allocate_song_id(self, title: str) -> str:
        base = slugify_song_id(title)
        candidate = base
        counter = 2
        while (self.songs_dir / candidate / "song.json").exists():
            candidate = f"{base[:58]}-{counter}"
            counter += 1
        return validate_song_id(candidate)

    def list_songs(self) -> list[SongEntry]:
        songs: list[SongEntry] = []
        for song_dir in sorted(self.songs_dir.iterdir()):
            json_path = song_dir / "song.json"
            if song_dir.is_dir() and json_path.exists():
                try:
                    data = json.loads(json_path.read_text(encoding="utf-8"))
                    songs.append(SongEntry.model_validate(data))
                except Exception:
                    continue
        songs.sort(key=lambda s: s.updated_at, reverse=True)
        return songs

    def get_song(self, song_id: str) -> SongEntry | None:
        try:
            json_path = self._song_json_path(song_id)
        except ValueError:
            return None
        if not json_path.exists():
            return None
        data = json.loads(json_path.read_text(encoding="utf-8"))
        return SongEntry.model_validate(data)

    def save_song(self, song: SongEntry) -> SongEntry:
        json_path = self._song_json_path(song.id)
        json_path.parent.mkdir(parents=True, exist_ok=True)
        song.updated_at = utc_now_iso()
        # Recalculate mastery_pct cleanly if sections exist
        if song.sections:
            mastered_count = sum(1 for sec in song.sections if sec.mastered)
            pct = round((mastered_count / len(song.sections)) * 100)
            song.mastery_pct = pct
            if pct == 100 and song.mastery == "learning":
                song.mastery = "gig_ready"
        json_path.write_text(
            json.dumps(song.model_dump(mode="json"), indent=2) + "\n",
            encoding="utf-8",
        )
        return song

    def delete_song(self, song_id: str) -> bool:
        safe_id = validate_song_id(song_id)
        song_dir = (self.songs_dir / safe_id).resolve()
        media_dir = (self.media_dir / safe_id).resolve()
        existed = song_dir.exists()
        if song_dir.exists() and str(song_dir).startswith(str(self.songs_dir.resolve())):
            shutil.rmtree(song_dir)
        if media_dir.exists() and str(media_dir).startswith(str(self.media_dir.resolve())):
            shutil.rmtree(media_dir)
        return existed
