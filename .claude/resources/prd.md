# lch-tool — PRD

## Overview

An OKLCH color ramp editor. Users build a color ramp and adjust its Lightness, Chroma, and Hue independently across the ramp, seeing the result live as swatches.

The problem: color ramps built in HSL/RGB have unpredictable perceptual lightness and shift hue when chroma changes, so designers hand-tune every step to make a scale feel even. OKLCH is perceptually uniform, so a ramp can be defined by curves across the scale rather than eleven separately-picked colors.

Inspiration: [inclusivecolors.com](https://inclusivecolors.com) (the per-channel curve panels next to a swatch grid) and [oklch.com](https://oklch.com) by Evil Martians (the picker's visual language and gamut treatment).

## Target Users

**Primary user: the author.** A personal tool, scoped by real design-system work at AllTrails — that work is the source of requirements.

**Publicly accessible, but not a product.** It will be deployed to GitHub Pages, so others may find and use it. That sets a floor (it shouldn't be broken or confusing for a stranger) but not a mandate — features are prioritized by the author's own needs, not by hypothetical users. No accounts, no backend, no support burden.

Implication: session continuity matters more than onboarding or export. The core loop is *work → leave → come back and resume*.

## Core Features

Built:

- [x] Single ramp defined by two endpoint colors (`from`/`to`) interpolated across N steps (2–24, default 11)
- [x] Per-channel curve editors (Hue / Chroma / Lightness) with draggable points
- [x] Per-channel easing: `linear`, `ease-in`, `ease-out`, `ease-in-out` — plus an implicit `custom` state
- [x] **Sparse control points** — remove a point and the steps between its neighbours interpolate linearly; add one back to re-pin a step. Per channel, so Lightness and Chroma can have different point sets. Endpoints can't be removed.
- [x] **Editable values in place** — every channel value in every curve row is a click-to-edit input
- [x] Swatch column with token-style step names (50–950) and per-step selection
- [x] OKLCH picker for the selected step — canvas L/C/H sliders, CSS + hex text entry
- [x] Gamut selection (sRGB / Display P3 / Rec. 2020) with out-of-gamut steps flagged
- [x] WCAG contrast ratio shown per swatch, against whichever of black/white scores higher
- [x] Clear individual step overrides ("reset to curve") or all at once

**P1 — next up:**

- [ ] **State persistence via localStorage** — a single auto-restored workspace. Auto-save on change, auto-restore on load. No save button, no palette manager. Required for the tool to be usable across sessions.
- [ ] Multiple named ramps side by side (the full inclusivecolors grid) — real palette work means comparing ramps, not tuning one in isolation.
- [ ] Deploy to GitHub Pages.

**P2 — later:**

- [ ] **URL-hash state sharing** — encode a palette in the URL for sharing and bookmarking. Deferred because MVP use is local and single-device; only becomes valuable once the tool is public and worth sending to someone.
- [ ] **Named saved palettes** — switch between multiple stored palettes. Deferred in favor of the single auto-restored workspace; only worth building if switching becomes real friction.
- [ ] **Nudge arrows on curve rows** — `<` and `>` glyphs beside the add/remove control, stepping the value by 1. Same hover-reveal treatment as the existing `＋`/`✕`.
- [ ] **Deletable end control point** — removing the last point lets the ramp inherit the value from the next control point above it, continuing that segment's line rather than anchoring to a fixed endpoint. Currently endpoints are undeletable.
- [ ] **Dark-mode value for `--curve-line-outer`** — the casing is `#000` with no dark override, so against dark swatches it disappears and leaves a bare white line.
- [ ] Export (CSS / JSON / other formats). Explicitly deferred: the author can read values off the UI in the meantime.
- [ ] Accessibility features beyond the existing contrast badges — color-blindness simulation, APCA.

## UI / UX Decisions

- Three-column layout: swatch column (150px) | curve editors (flex) | picker sidebar (360px). Collapses to single column under 1200px.
- Curve editors are ordered **Hue, Chroma, Lightness** left-to-right, matching the inclusivecolors reference screenshot.
- Each curve row is tinted with that step's resolved color; its value renders in black or white — whichever contrasts better.
- Channel values are displayed scaled for legibility: lightness as 0–100 (not 0–1), chroma to 3 decimals, hue to 1 decimal.
- Channel sliders **hatch the out-of-gamut region** of the gradient track, so users see where color stops being representable *before* dragging into it.
- Out-of-gamut steps get a ⚠ badge; every swatch shows its contrast ratio, dimmed when below WCAG AA (4.5:1).
- Curve handles are keyboard-operable (`role="slider"`, arrow keys nudge, shift+arrow takes a coarser step).
- **Sidebar shows only the selected step's picker.** The separate "ramp start"/"ramp end" pickers were removed once every value became editable in place — editing row 0 or the last row *is* editing the endpoint.
- **Values are always real `<input>`s styled as text**, not divs that swap to inputs on click. Avoids losing the first keystroke, keeps tab order stable, and gets the accessible name and role for free. Transparent until hover/focus; commit on blur or Enter, abandon on Escape.
- **Add/remove control affordances are bare glyphs**, not button boxes — `＋` on interpolated rows, `✕` on control points, right-aligned. 24px hit target, top-aligned with a 4px margin so they sit level with the value input. Hidden at rest, 70% on row hover, full on direct hover, always visible on keyboard focus.
- **Curve line is two stacked strokes** — a 7px dark casing under a 3px white line — since SVG has no stroke-outline property. The line traces control points only; interpolated steps fall on the segments between them.
- **Curve handles centre via `transform: translate(-50%, -50%)`** rather than negative margins, so centring is independent of handle size. Rest scale `0.8`, `1` on hover or when selected.
- Hover/focus tints derive from `currentColor` via `color-mix`, so affordances stay legible against both light and dark swatches.
- Motion is wrapped in `prefers-reduced-motion` guards.

## Technical Decisions

- **React 19 + TypeScript + Vite**, with the React Compiler enabled — so no manual `useMemo`/`useCallback`.
- **[culori](https://culorijs.org) 4.0.2** for all color math, plus `@types/culori` (culori ships no types of its own).
- **The Evil Martians picker is not a dependency.** `evilmartians/oklch-picker` is a `private: true` Vite app built on Pug templates, nanostores, and Three.js WebGL — no npm package, no exported component. The picker here is our own React implementation that borrows its ideas, not its code.
- **Gamut mapping always reduces chroma**, holding lightness and hue fixed. Out-of-gamut colors desaturate rather than shift hue — this is the whole reason for working in OKLCH, so RGB clipping would defeat the point.
- **Raw and resolved ramps are deliberately separate.** `rawRamp()` returns pre-gamut values (what curves draw and drag); `resolveRamp()` gamut-maps them for display. Editing operates on raw values so switching sRGB → P3 *recovers* chroma instead of having destroyed it.
- **Hue interpolates the short way** around the wheel (350° → 10° crosses 0°, not the long way through 180°).
- **Per-step overrides are `Partial<Oklch>`** — a channel present pins that step as a control point; absent means it interpolates. Per channel, so lightness can be pinned on a step while hue and chroma still follow the ramp. Overrides survive a step-count change.
- **Easing and control points coexist via an implicit `custom` state.** A channel on a named easing is generated from its endpoints. Editing or deleting any point flips that channel to `custom` — but *freezes the current generated shape into control points on every step first*, otherwise untouched steps would collapse onto a straight line and look like the curve was discarded. Re-picking a named easing discards all points and regenerates. `custom` is never selectable, only reachable; it renders as a disabled option so the select doesn't go blank.
- **Editing the first or last row moves the ramp endpoint**, not an override. Otherwise the endpoint and the pinned row disagree and the ramp visibly kinks — editing row 0 to L=85 left row 1 at 89.3, brighter than the row above it.
- **Endpoints anchor the curve** and can't be removed, so interpolation always has a control point on both sides to work between.
- All ramp state lives in `src/App.tsx`; components are controlled and stateless apart from local drag state.
- **Persistence is localStorage-only for the MVP**, as a **single auto-restored workspace** — one stored key holding the whole editor state (all ramps, gamut, selection), not a library of named palettes. Auto-save on change, auto-restore on load, no save button. Once multi-ramp lands, the ramp grid *is* the palette. Named palettes and URL-hash sharing are both P2.
- **Serialization goes through a versioned schema** even though only localStorage reads it today. Two reasons: stored state must survive changes to the ramp model (a stale payload should degrade to defaults, never crash the app on load), and the P2 URL encoder should reuse the same serializer rather than inventing a second format. Persist raw pre-gamut values, consistent with the raw/resolved split above.
- No test runner configured. Color math was verified with throwaway scripts, not a committed suite.

## Open Questions

**P1 — blocking the next build:**

- **What does success look like?** Still undefined. Plausible bar: the author uses it for a real AllTrails palette task end-to-end without dropping back to another tool.
- **Is a single workspace destructive in practice?** With no named palettes, starting a new exploration means overwriting the current one. If that starts to bite, the cheapest fixes are undo/redo or a "duplicate ramp" action — likely before a full palette manager.

**P2 / later:**

- **Does `custom` need an escape hatch?** Re-picking an easing discards every control point with no undo and no warning. Fine while ramps are quick to rebuild; less fine after detailed tuning.
- **Should curve segments be curved?** Gaps between control points interpolate linearly. Per-segment easing would be more expressive but adds a second curve-shape model on top of the ramp-wide easing.
- **Export formats** — CSS custom properties, JSON, Tailwind config, Figma variables, DTCG tokens. Which matter for AllTrails/Denali work?
- **Contrast model** — currently WCAG 2.1. APCA suits perceptual palettes better but isn't the compliance standard. One, or both?
- **Is contrast-vs-white/black the right check?** Real use is often one step against another in the same ramp (e.g. 700 text on 100 background).
- **Color-blindness simulation** — the inclusivecolors reference shows per-swatch indicators (the smiley icons).
- **Step naming** — currently fixed 50–950. Editable, or other conventions (1–12, T-shirt sizes)?
- **Should the tool lint ramps** (flag uneven perceptual steps, weak contrast between adjacent steps), or purely reflect what's built?

## Changelog

- 2026-08-01: Initial PRD created from the first build session — core loop implemented (single ramp, curve editors, picker, gamut + contrast indicators).
- 2026-08-01: Target users defined — personal tool, publicly hosted on GitHub Pages, scoped by the author's AllTrails design-system work. Prioritized: persistence + multi-ramp + deploy are P1; export and deeper accessibility are P2. Persistence approach (URL hash vs. localStorage) raised as the blocking P1 design question.
- 2026-08-01: Persistence decided — **localStorage only for MVP** (auto-save/auto-restore, no save button), since MVP use is local and single-device. URL-hash sharing moved to P2. Serialization will use a versioned schema regardless, so stored state survives model changes and the P2 URL encoder can reuse it.
- 2026-08-01: Persistence shape decided — **a single auto-restored workspace**, one stored key for the whole editor state. Named palettes moved to P2. Noted the tradeoff: without named palettes, new explorations overwrite the current one; undo/redo or duplicate-ramp are the likely cheaper answers if that bites.
- 2026-08-01: Curve line and handle styling reworked — thicker white line inside a dark casing, handles centred by transform and scaled 0.8 → 1 on hover, wired to the new `--curve-line-*` / `--bdr-handle-*` tokens.
- 2026-08-01: **Values became editable in place** (persistent inputs styled as text). Ramp start/end sidebar pickers removed as redundant; editing an endpoint row now moves the endpoint, fixing a kink where row 0 could end up darker than row 1.
- 2026-08-01: **Sparse control points shipped** — per-channel add/remove with linear interpolation across gaps, and the implicit `custom` easing state. Logged as P2: nudge arrows, deletable end point, and a dark-mode value for `--curve-line-outer`.
