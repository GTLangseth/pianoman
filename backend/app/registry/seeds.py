from __future__ import annotations

from app.ingest.research import build_research_links
from app.models import ProvenanceRecord, SongEntry, SongSection, SourceLink
from app.registry.music_theory import get_tuning_preset, resolve_chord_voicings
from app.registry.tab_parser import parse_ascii_tab


def _compile_section(
    section_id: str,
    name: str,
    kind: str,
    chords: list[str],
    strumming: str,
    technique_tags: list[str],
    lyrics_chords: str,
    tab_ascii: str,
    practice_tip: str,
    beats_per_bar: int = 4,
    mastered: bool = False,
) -> SongSection:
    events, bars = parse_ascii_tab(tab_ascii, beats_per_bar=beats_per_bar)
    return SongSection(
        id=section_id,
        name=name,
        kind=kind,
        bars=max(1, bars),
        mastered=mastered,
        chords=chords,
        strumming=strumming,
        technique_tags=technique_tags,
        lyrics_chords=lyrics_chords,
        tab_ascii=tab_ascii.strip("\n"),
        events=events,
        practice_tip=practice_tip,
    )


def build_seed_songs() -> list[SongEntry]:
    """Build 4 balanced guitar study songs covering arpeggio, electric lead, DADGAD, and Capo."""
    standard = get_tuning_preset("standard")
    dadgad = get_tuning_preset("dadgad")

    # 1. House of the Rising Sun (6/8 classic arpeggio)
    rising_intro_tab = """
  Am                C                 D                 F
e|------0-----------|------0-----------|------2-----------|------1-----------|
B|----1---1---1-----|----1---1---1-----|----3---3---3-----|----1---1---1-----|
G|--2-------2-------|--0-------0-------|--2-------2-------|--2-------2-------|
D|------------------|------------------|--0---------------|------------------|
A|--0---------------|--3---------------|------------------|------------------|
E|------------------|------------------|------------------|--1---------------|
""".strip("\n")

    rising_turnaround_tab = """
  Am                E7                Am                E7
e|------0-----------|------0-----------|------0-----------|------0-----------|
B|----1---1---1-----|----0---0---0-----|----1---1---1-----|----0---0---0-----|
G|--2-------2-------|--1-------1-------|--2-------2-------|--1-------1-------|
D|------------------|------------------|------------------|------------------|
A|--0---------------|------------------|--0---------------|------------------|
E|------------------|--0---------------|------------------|--0---------------|
""".strip("\n")

    rising_sun = SongEntry(
        id="house-of-the-rising-sun",
        title="House of the Rising Sun",
        artist="Traditional (6/8 Arpeggio Study)",
        album="Folk & Acoustic Repertoire",
        year=1964,
        guitar_type="electric",
        key="A minor",
        bpm=116.0,
        time_signature="6/8",
        tuning_name=standard.name,
        tuning_notes=standard.notes,
        capo=0,
        difficulty="beginner",
        mastery="practicing",
        mastery_pct=50,
        tags=["6/8", "arpeggio", "classic", "alternate-picking"],
        sources=[
            SourceLink(
                platform="manual",
                title="Curated 6/8 Arpeggio Seed Arrangement",
                url="",
            )
        ],
        provenance=[
            ProvenanceRecord(
                stage="seed_arrangement",
                status="completed",
                detail="Verified 6/8 cross-picking guitar arrangement seeded on first run.",
                confidence=1.0,
            )
        ],
        tone_notes="Clean neck pickup, light spring reverb, subtle slapback or warm Vox crunch.",
        strumming_pattern="Bass - D - D - D - U - D (6/8 sweeping arpeggio)",
        notes="Keep the fretting hand anchored in full chord shapes so each string rings out across all six eighth notes.",
        chord_voicings=resolve_chord_voicings(["Am", "C", "D", "F", "E7"]),
        sections=[
            _compile_section(
                section_id="verse-main",
                name="Main Verse Arpeggio (Am - C - D - F)",
                kind="verse",
                chords=["Am", "C", "D", "F"],
                strumming="Bass(1) D(2) D(3) D(4) U(5) D(6)",
                technique_tags=["arpeggio", "let_ring"],
                lyrics_chords="[Am]There is a [C]house in [D]New Or[F]leans\n[Am]They call the [C]Rising [E7]Sun",
                tab_ascii=rising_intro_tab,
                practice_tip="Use downstrokes on beats 1–4 (thumb/pick sweep), upstroke on beat 5 (high e), downstroke on beat 6 (B string).",
                beats_per_bar=6,
                mastered=True,
            ),
            _compile_section(
                section_id="verse-turnaround",
                name="Cadence & Turnaround (Am - E7)",
                kind="chorus",
                chords=["Am", "E7"],
                strumming="Bass(1) D(2) D(3) D(4) U(5) D(6)",
                technique_tags=["arpeggio", "let_ring"],
                lyrics_chords="[Am]And it's been the [E7]ruin of many a poor boy\n[Am]And God I know I'm [E7]one",
                tab_ascii=rising_turnaround_tab,
                practice_tip="Pivot smoothly from Am to E7 by lifting your ring finger and shifting index/middle up one string.",
                beats_per_bar=6,
                mastered=False,
            ),
        ],
        research_links=build_research_links("House of the Rising Sun", "The Animals"),
    )

    # 2. Midnight Blues Turnaround (Electric lead + bends/slides/hammer-ons)
    blues_riff_tab = """
  E7                                  A7
e|----------------|----------------|----------------|----------------|
B|----------------|----------------|----------------|----------------|
G|----------------|----------------|----2---4---2---|----------------|
D|----------------|----0h2---------|----2---2---2---|----0h2---------|
A|--2-2-4-2-5-2---|--------2-------|--0---0---0---0-|--------0-------|
E|--0-0-0-0-0-0---|--0-------3b4---|----------------|----------3-0---|
""".strip("\n")

    blues_turnaround_tab = """
  B7               A7               E7               B7
e|----------------|----------------|----3/4-0-------|----------------|
B|----------------|----------------|----------3-----|----------------|
G|----2---4-2-----|----2---0-------|------------1---|----------------|
D|----1---1-1-----|----2---2-------|--------------2-|----------------|
A|--2---2-----2---|--0---0---0-----|--2-------------|--2-1-0---------|
E|----------------|------------3b4-|--0-------------|--------2-------|
""".strip("\n")

    midnight_blues = SongEntry(
        id="midnight-blues-turnaround",
        title="Midnight Blues Turnaround",
        artist="Electric 12-Bar Study",
        album="Lead & Rhythm Etudes",
        year=2025,
        guitar_type="electric",
        key="E minor",
        bpm=92.0,
        time_signature="4/4",
        tuning_name=standard.name,
        tuning_notes=standard.notes,
        capo=0,
        difficulty="intermediate",
        mastery="learning",
        mastery_pct=0,
        tags=["blues", "electric", "bends", "hammer-on", "palm-mute"],
        sources=[
            SourceLink(
                platform="manual",
                title="Curated 12-Bar Electric Lead & Boogie Seed",
                url="",
            )
        ],
        provenance=[
            ProvenanceRecord(
                stage="seed_arrangement",
                status="completed",
                detail="Verified electric 12-bar rhythm and turnaround lead study seeded on first run.",
                confidence=1.0,
            )
        ],
        tone_notes="Bridge or neck+middle single-coil into edge-of-breakup tube overdrive (gain 4/10, treble 6/10).",
        strumming_pattern="Swung 8ths shuffle with light right-hand palm mute on E5/A5 boogie.",
        notes="Watch the quarter-step blues curl (3b4) on the low E string and the slide into the G# major third on the E7 turnaround.",
        chord_voicings=resolve_chord_voicings(["E7", "A7", "B7", "E5", "A5"]),
        sections=[
            _compile_section(
                section_id="boogie-verse",
                name="I - IV Shuffle & Lick",
                kind="verse",
                chords=["E7", "A7"],
                strumming="Swung eighth-note boogie",
                technique_tags=["pm", "h", "b"],
                lyrics_chords="[E7]Shuffle on the low strings [A7]walk up to the four chord",
                tab_ascii=blues_riff_tab,
                practice_tip="Rest the edge of your picking palm gently near the bridge saddles on the A/E boogie notes.",
                beats_per_bar=4,
                mastered=False,
            ),
            _compile_section(
                section_id="turnaround",
                name="V - IV - I Classic Turnaround",
                kind="solo",
                chords=["B7", "A7", "E7"],
                strumming="Pick + hybrid pinch on turnaround",
                technique_tags=["/", "b", "vibrato"],
                lyrics_chords="[B7]Step down to [A7]then resolve [E7]home to [B7]turn",
                tab_ascii=blues_turnaround_tab,
                practice_tip="Slide cleanly from fret 3 to 4 on the high e (G to G#) right over the open low E bass note.",
                beats_per_bar=4,
                mastered=False,
            ),
        ],
        research_links=build_research_links("12 Bar Blues Turnaround in E", "Guitar Lesson"),
    )

    # 3. Rain Over Kyoto (DADGAD alternate tuning modal fingerstyle)
    kyoto_tab = """
  Dsus2/A
e|----0-------0---|----0-------0---|----4-------2---|----0-----------|
B|------0-------0-|------0-------0-|------0-------0-|------0---0-----|
G|--2-------2-----|--4-------4-----|--2-------2-----|--0-------2-----|
D|----0-------0---|----0-------0---|----0-------0---|----4-------0---|
A|----------------|----------------|----------------|----------------|
D|--0-------------|--0-------------|--0-------------|--0-------------|
""".strip("\n")

    rain_kyoto = SongEntry(
        id="rain-over-kyoto",
        title="Rain Over Kyoto",
        artist="DADGAD Fingerstyle Etude",
        album="Alternate Tuning Notebook",
        year=2025,
        guitar_type="acoustic",
        key="D major",
        bpm=86.0,
        time_signature="4/4",
        tuning_name=dadgad.name,
        tuning_notes=dadgad.notes,
        capo=0,
        difficulty="intermediate",
        mastery="learning",
        mastery_pct=0,
        tags=["dadgad", "fingerstyle", "acoustic", "modal"],
        sources=[
            SourceLink(
                platform="manual",
                title="Curated DADGAD Modal Fingerstyle Seed",
                url="",
            )
        ],
        provenance=[
            ProvenanceRecord(
                stage="seed_arrangement",
                status="completed",
                detail="Verified DADGAD tuning fingerstyle etude seeded on first run.",
                confidence=1.0,
            )
        ],
        tone_notes="Warm dreadnought or OM acoustic, thumb pick or flesh + nails, subtle room mic.",
        strumming_pattern="Thumb alternates low D & middle D while index/middle pluck G, A, and high D.",
        notes="In DADGAD, dropping strings 6, 2, and 1 down a whole step gives lush open-string overtones. Use the Practice Lab tuner to dial in D2-A2-D3-G3-A3-D4 first.",
        chord_voicings=resolve_chord_voicings(["Dsus2", "Dsus4", "D", "G", "A"]),
        sections=[
            _compile_section(
                section_id="theme-a",
                name="Open Drone Theme (DADGAD)",
                kind="intro",
                chords=["Dsus2", "Dsus4"],
                strumming="Thumb-index-middle travis roll",
                technique_tags=["fingerstyle", "let_ring"],
                lyrics_chords="Open D drone underneath shifting modal thirds on the G and high D strings.",
                tab_ascii=kyoto_tab,
                practice_tip="Let the open A (string 2 in DADGAD) and high D (string 1) ring continuously like a koto harp.",
                beats_per_bar=4,
                mastered=False,
            ),
        ],
        research_links=build_research_links("DADGAD Fingerstyle Celtic Guitar", "DADGAD"),
    )

    # 4. Campfire Capo Hook (Capo 2 acoustic rhythm + intro hook)
    capo_hook_tab = """
  G                D/F#             Em7              Cadd9
e|------3---------|------2---------|------3---------|------3---------|
B|------3---------|------3---------|------3---------|------3---------|
G|----0---0---0---|----2---2---2---|----0---0---0---|----0---0---0---|
D|--0-------0-----|--0-------0-----|--2-------2-----|--2-------------|
A|----------------|----------------|--2-------------|--3-------------|
E|--3-------------|--2-------------|--0-------------|----------------|
""".strip("\n")

    campfire_capo = SongEntry(
        id="campfire-capo-hook",
        title="Campfire Capo Hook",
        artist="Capo 2 Acoustic Progression",
        album="Rhythm & Strumming Essentials",
        year=2025,
        guitar_type="acoustic",
        key="A major",
        bpm=104.0,
        time_signature="4/4",
        tuning_name=standard.name,
        tuning_notes=standard.notes,
        capo=2,
        difficulty="beginner",
        mastery="gig_ready",
        mastery_pct=100,
        tags=["capo-2", "strumming", "acoustic", "campfire"],
        sources=[
            SourceLink(
                platform="manual",
                title="Curated Capo 2 Rhythm & Anchor-Finger Seed",
                url="",
            )
        ],
        provenance=[
            ProvenanceRecord(
                stage="seed_arrangement",
                status="completed",
                detail="Verified Capo 2 acoustic chord/hook study seeded on first run.",
                confidence=1.0,
            )
        ],
        tone_notes="Capo at fret 2 (sounds in A major using G-family shapes). Medium 0.73mm nylon pick.",
        strumming_pattern="D - D U - U D U",
        notes="Keep your ring finger planted on fret 3 of the B string and pinky on fret 3 of the high e across G, Em7, and Cadd9.",
        chord_voicings=resolve_chord_voicings(["G", "D/F#", "Em7", "Cadd9"]),
        sections=[
            _compile_section(
                section_id="intro-hook",
                name="Anchor-Finger Intro & Chorus",
                kind="chorus",
                chords=["G", "D/F#", "Em7", "Cadd9"],
                strumming="D - D U - U D U",
                technique_tags=["capo", "strumming", "let_ring"],
                lyrics_chords="[G]Capo on two, [D/F#]ring finger stays down\n[Em7]Ring out bright in [Cadd9]A major sound",
                tab_ascii=capo_hook_tab,
                practice_tip="Use your thumb or index finger on the 2nd fret of low E for the D/F# walkdown.",
                beats_per_bar=4,
                mastered=True,
            ),
        ],
        research_links=build_research_links("Capo 2 G D Em C Acoustic", "Guitar"),
    )

    return [rising_sun, midnight_blues, rain_kyoto, campfire_capo]
