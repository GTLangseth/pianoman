from __future__ import annotations

from urllib.parse import quote_plus


def build_research_links(title: str, artist: str) -> dict[str, str]:
    """Build clean user-facing search links across Ultimate Guitar, Songsterr, YouTube, and MusicBrainz."""
    parts = [p.strip() for p in (artist, title) if p and p.strip() and "unknown" not in p.lower()]
    query = " ".join(parts) if parts else (title.strip() or "guitar tab")
    q_enc = quote_plus(query)
    return {
        "ultimate_guitar": f"https://www.ultimate-guitar.com/search.php?search_type=title&value={q_enc}",
        "songsterr": f"https://www.songsterr.com/?pattern={q_enc}",
        "youtube": f"https://www.youtube.com/results?search_query={quote_plus(query + ' guitar lesson tab')}",
        "musicbrainz": f"https://musicbrainz.org/search?query={q_enc}&type=recording",
    }
