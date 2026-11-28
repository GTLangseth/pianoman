---
version: alpha
name: Pianoman — Neon Notebook & Catppuccin Macchiato
description: >-
  Tempus's calm graph-paper notebook in light mode (cream canvas, paper stickers, hairline
  dividers, arcade neon metrics) paired with a first-class Catppuccin Macchiato dark theme
  via semantic CSS custom properties.
colors:
  canvas: "#f2efe6"
  paper: "#fbf9f3"
  grid: "#e2ddcf"
  hairline: "#d4cfbf"
  ink: "#1c1b19"
  graphite: "#4a4843"
  pencil: "#6b675e"
  primary: "#ff1f8f"
  neon-orange: "#ff5a1f"
  neon-violet: "#8b3dff"
  neon-cyan: "#00a3e8"
  neon-green: "#00b860"
  highlight-lime: "#b6ff00"
  highlight-yellow: "#fff200"
typography:
  display:
    fontFamily: Space Grotesk
    fontSize: 72px
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: -0.03em
  headline:
    fontFamily: Space Grotesk
    fontSize: 36px
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: -0.03em
  title:
    fontFamily: Space Grotesk
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.01em
  stat:
    fontFamily: JetBrains Mono
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.02em
  body:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.55
  body-sm:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.06em
    fontFeature: '"calt" 0, "liga" 0'
rounded:
  sm: 4px
  md: 8px
  pill: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  xxl: 64px
  grid-cell: 24px
components:
  page:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
  page-grid-line:
    backgroundColor: "{colors.grid}"
  divider:
    backgroundColor: "{colors.hairline}"
  feed-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: 24px
  card-question:
    textColor: "{colors.ink}"
    typography: "{typography.headline}"
  card-eyebrow:
    textColor: "{colors.pencil}"
    typography: "{typography.label}"
  card-notes:
    textColor: "{colors.graphite}"
    typography: "{typography.body-sm}"
  stat-figure:
    textColor: "{colors.primary}"
    typography: "{typography.stat}"
  highlight-mark:
    backgroundColor: "{colors.highlight-lime}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  tag-chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: 4px 10px
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.sm}"
    padding: 10px 18px
  button-primary-hover:
    backgroundColor: "{colors.neon-violet}"
    textColor: "{colors.paper}"
  highlight-mark-alt:
    backgroundColor: "{colors.highlight-yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  chart-series-1:
    textColor: "{colors.primary}"
  chart-series-2:
    textColor: "{colors.neon-cyan}"
  chart-series-3:
    textColor: "{colors.neon-orange}"
  chart-series-4:
    textColor: "{colors.neon-violet}"
  chart-series-5:
    textColor: "{colors.neon-green}"
  chart-axis:
    textColor: "{colors.pencil}"
    typography: "{typography.label}"
---

## Overview

Pianoman uses the **Tempus — Neon Notebook** aesthetic: a calm 24px ruled graph-paper canvas with flat paper sticker cards, crisp `1px` ink edges, a hard `3px 3px 0` offset shadow, monospace lab labels, and restrained arcade-neon accents for active notes, tunings, and audio waveforms. It provides a dual-theme token layer supporting **Catppuccin Macchiato** in dark mode, initialized before React hydration in `frontend/index.html` to eliminate flash-of-unstyled-content (FOUC).

## Colors

All colors live in `frontend/src/styles/index.css` as semantic CSS custom properties. React components must never embed raw hex codes.

- **Light Mode — Tempus Neon Notebook** (`data-theme="light"`):
  - **Neutrals:** Canvas `#f2efe6`, Paper `#fbf9f3`, Grid `#e2ddcf`, Hairline `#d4cfbf`, Ink `#1c1b19`, Graphite `#4a4843`, Pencil `#6b675e`.
  - **Neons & Highlighters:** Primary pink `#ff1f8f`, Neon orange `#ff5a1f`, Neon violet `#8b3dff`, Neon cyan `#00a3e8`, Neon green `#00b860`, Highlight lime `#b6ff00`, Highlight yellow `#fff200`.
- **Dark Mode — Catppuccin Macchiato** (`data-theme="dark"` or OS `prefers-color-scheme: dark` when unset):
  - **Neutrals:** Canvas `#1e2030` (Mantle), Paper `#24273a` (Base), Surface `#363a4f` (Surface0), Grid `#2c3046`, Hairline `#494d64` (Surface1), Card Border `#5b6078` (Surface2), Card Shadow `#181926` (Crust).
  - **Text:** Ink `#cad3f5` (Text), Graphite `#b8c0e0` (Subtext1), Pencil `#939ab7` (Overlay2).
  - **Accents:** Primary `#f5bde6` (Pink), Neon orange `#f5a97f` (Peach), Neon violet `#c6a0f6` (Mauve), Neon cyan `#91d7e3` (Sky), Neon green `#a6da95` (Green), Caution `#eed49f` (Yellow), Danger `#ed8796` (Red), Highlighter Ink `#181926` (Crust).

## Typography

- **Space Grotesk** (600 / 700): Song headlines, section titles, and studio headers (`-0.03em` to `-0.01em` tracking).
- **JetBrains Mono** (500 / 700, `tabular-nums`, ligatures off): 6-string ASCII guitar tabs, fret numbers, tuning strings, BPM/key badges, provenance tags, and tuner cents readouts.
- **Inter** (400 / 500 / 600): Practice tips, lyrics, tone notes, and provenance descriptions.

## Layout

- **Ruled Grid:** 24px repeating background grid on the app canvas; never bleeds through `.sticker` or `.panel` card surfaces.
- **Responsive Breakpoints & Container Queries:**
  - `overflow-x: clip` prevents sticky headers and horizontal rails from breaking page scrolling.
  - `.panel` and `.sticker` expose `container-type: inline-size` so chord grids, studio track cards, and tuner readouts adapt smoothly.
  - `<= 980px`: Registry switches from the sticky desktop sidebar to a sticky horizontal snap-scroll song rail (`.chronicles-mobile-rail`).
  - `<= 760px` & `<= 520px`: Compact 3-tab header bar, scrollable monospace tab blocks, and stacked studio mixer cards.
- **Pointer Interaction:** `.interactive-svg` (15-fret SVG fretboard, waveform scrubbers, chord diagrams) uses Pointer Events with `touch-action: pan-y`.

## Elevation & Depth

- Stickers and primary panels use a `1px solid var(--border-card)` border paired with a blur-free hard offset shadow (`3px 3px 0 var(--shadow-card)`). No drop-shadow blurs or glassmorphic translucency.

## Shapes

- **Panels / Sticker Cards:** `8px` radius (`--rounded-md`).
- **Buttons, Tab Blocks & Highlighter Marks:** `4px` radius (`--rounded-sm`).
- **Chips / Status Pills:** `9999px` pill radius.
- **SVG Fretboard, Chord Diagrams & Waveforms:** Crisp `1.5px`–`2px` strokes, active note circles ringed with `--dot-ring`, and high-contrast `--highlight-lime` / `--primary` note badges.

## Components

- **Header Bar (`HeaderBar.tsx`):** Sticky top paper bar holding the `pianoman` mark, `01 Registry` / `02 Practice Lab` / `03 Studio` mode tabs, Registry count + Active Song + AI Engine chips, and the `Macchiato` / `Paper` theme toggle.
- **Registry & Ingest (`RegistryView.tsx`, `IngestPanel.tsx`):** Two-pane song dossier browser, 3-tab ingest card (URL, Audio Upload, Paste Tab), honest provenance log, Ultimate Guitar / Songsterr / YouTube research strip, interactive chord diagrams, and inline section/tab compiler.
- **Practice Lab (`PracticeLabView.tsx`, `FretboardSvg.tsx`, `ChordDiagram.tsx`, `ChromaticTuner.tsx`):** Tempo-scalable Karplus-Strong guitar synth, synced 15-fret interactive SVG fretboard with capo/tuning support, monospace beat sheet, section loop + count-in, and live microphone chromatic tuner.
- **Studio (`StudioView.tsx`):** Multi-track recording booth (tab guide synth, metronome click, backing audio waveform, live mic VU meter + MediaRecorder capture), WAV take locker, and macOS GarageBand `.mid` + `.wav` session bundle bridge.
- **Hidden Blueprint (`ArchitectureView.tsx`):** Living backend architecture map accessed via the `pianoman` brand mark, `Shift+?`, or `#architecture`, rendering 4 graph-paper swimlanes, hard-shadow sticker nodes, pipeline spotlight filtering, and live FastAPI endpoint/component tables.

## Do's and Don'ts

- **Do** define every new surface, badge, border, fretboard marker, and waveform bar using CSS custom properties in both `:root` and `:root[data-theme="dark"]` (`index.css`).
- **Do** verify contrast across both warm cream paper and Catppuccin Macchiato dark surfaces (especially highlighter marks, active tab indicators, and warning banners).
- **Don't** hardcode hex colors inside TSX components or SVG attributes.
- **Don't** apply soft blur shadows, gradients across backgrounds, or horizontal page scrolling on mobile.
