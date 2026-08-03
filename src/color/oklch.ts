import { colordx, extend, inGamutSrgb } from '@colordx/core'
import a11y from '@colordx/core/plugins/a11y'
import a98rgb from '@colordx/core/plugins/a98rgb'
import hwb from '@colordx/core/plugins/hwb'
import lab from '@colordx/core/plugins/lab'
import lch from '@colordx/core/plugins/lch'
import names from '@colordx/core/plugins/names'
import p3, { inGamutP3 } from '@colordx/core/plugins/p3'
import prophoto from '@colordx/core/plugins/prophoto'
import rec2020, { inGamutRec2020 } from '@colordx/core/plugins/rec2020'

// Wide-gamut support, WCAG contrast, and CSS color names are opt-in plugins.
// Registering here means importing this module is enough — no caller has to
// remember to. `names` is what lets the CSS field accept "red" or "tomato".
//
// The colour-space plugins are registered for their *input* parsing, which is
// what import needs: unregistered, `lch()`, `lab()`, and `hwb()` are all valid
// CSS that `parseColor` would reject. CIE Lab/LCh are a different space from
// this tool's Oklab/OKLCH — they're accepted on the way in and converted, never
// used as the working representation.
extend([p3, rec2020, a11y, names, lch, lab, hwb, a98rgb, prophoto])

/**
 * A single OKLCH color — Oklab's polar form, *not* CIE LCh.
 *
 * l: 0–1, h: 0–360 degrees, c: 0 to roughly 0.47.
 *
 * Chroma has no fixed ceiling in OKLCH; it is bounded only by what a given
 * gamut can represent. See `GAMUT_MAX_CHROMA` for the per-gamut maxima.
 * Beware when comparing against CIE LCh tools (e.g. lch.oklch.com), whose
 * chroma runs 0–145 — a different scale for the same colors.
 */
export interface Oklch {
  l: number
  c: number
  h: number
}

export type Gamut = 'srgb' | 'p3' | 'rec2020'

/**
 * Decimal places kept when reading values back out of colordx. The library
 * defaults to 5, which is enough for display but quantizes values on a
 * round-trip; ramp math re-reads these continuously while dragging, so we ask
 * for more than we need and let the UI do the rounding.
 */
const PRECISION = 10

/**
 * Highest chroma each gamut can represent, across every lightness and hue.
 *
 * Found by mapping a deliberately out-of-gamut chroma into each gamut over a
 * dense L×H sweep and taking the maximum, then rounded up to a clean bound.
 * These are the real limits of the space, so sliders keyed off them can reach
 * every color the gamut allows without wasting range on colors it can't.
 *
 * Note these are not perfectly nested: around orange-red, Rec.2020's boundary
 * sits a hair inside Display-P3's, because their primaries differ. The gap is
 * under 0.002 chroma and matters to nothing here, but it does mean "wider
 * gamut" is a generalization rather than a strict superset relation.
 */
export const GAMUT_MAX_CHROMA: Record<Gamut, number> = {
  srgb: 0.33,
  p3: 0.37,
  rec2020: 0.47,
}

/** Widest chroma any supported gamut can reach — the absolute UI ceiling. */
export const MAX_CHROMA = GAMUT_MAX_CHROMA.rec2020

const GAMUT_TESTS: Record<Gamut, (color: unknown) => boolean> = {
  srgb: inGamutSrgb as (color: unknown) => boolean,
  p3: inGamutP3 as (color: unknown) => boolean,
  rec2020: inGamutRec2020 as (color: unknown) => boolean,
}

/** Bisection steps used to find the gamut boundary. */
const SEARCH_STEPS = 24

/**
 * Our `Oklch` as a colordx input.
 *
 * `alpha` is set explicitly: colordx's gamut mappers propagate a missing alpha
 * as `NaN` rather than defaulting it to 1.
 */
function input({ l, c, h }: Oklch) {
  return { l, c, h, alpha: 1 }
}

export function isInGamut(color: Oklch, gamut: Gamut): boolean {
  return GAMUT_TESTS[gamut](input(color))
}

/**
 * Reduce chroma until the color fits the gamut, holding lightness and hue
 * exactly fixed. This is the OKLCH advantage — clipping RGB would shift hue.
 *
 * Deliberately not colordx's `Colordx.toGamut*`. Those implement the full CSS
 * Color 4 algorithm, whose final local-clip step lets both hue and lightness
 * drift — measured at up to 180° of hue rotation near black, where a tiny
 * chroma difference swings the resulting hue wildly. A ramp's whole premise is
 * that hue is the designer's to control, so we bisect on chroma instead and
 * touch nothing else.
 */
export function clampToGamut(color: Oklch, gamut: Gamut): Oklch {
  if (isInGamut(color, gamut)) return color

  const { l, h } = color
  let inside = 0
  let outside = color.c
  for (let i = 0; i < SEARCH_STEPS; i++) {
    const mid = (inside + outside) / 2
    if (GAMUT_TESTS[gamut](input({ l, c: mid, h }))) inside = mid
    else outside = mid
  }
  return { l, c: inside, h }
}

/** Highest chroma that still fits the gamut at this lightness and hue. */
export function maxChroma(l: number, h: number, gamut: Gamut): number {
  return clampToGamut({ l, c: MAX_CHROMA, h }, gamut).c
}

/** `oklch(...)` CSS string — the authoritative representation. */
export function toCss(color: Oklch): string {
  return colordx(input(color)).toOklchString(PRECISION)
}

/** Same color at partial opacity — used to back text sitting over the curve line. */
export function toCssAlpha(color: Oklch, alpha: number): string {
  return colordx(input(color)).alpha(alpha).toOklchString(PRECISION)
}

/**
 * Hex fallback. Always gamut-maps to sRGB first so out-of-gamut colors
 * degrade by losing chroma rather than by shifting hue.
 */
export function toHex(color: Oklch): string {
  return colordx(input(clampToGamut(color, 'srgb'))).toHex()
}

/**
 * Parse any CSS color string into OKLCH. Returns null if unparseable.
 *
 * The registered plugins cover hex, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`,
 * `oklab()`, `oklch()`, named colors, and every `color(<space> ...)` form except
 * plain `color(srgb ...)`. That last one — plus any syntax a future CSS level
 * adds — falls back to the browser's own engine, so a pasted palette isn't
 * rejected for a color the platform itself understands.
 */
export function parseColor(text: string): Oklch | null {
  const trimmed = text.trim()
  const parsed = colordx(trimmed)
  if (parsed.isValid()) {
    const { l, c, h } = parsed.toOklch(PRECISION)
    return { l, c, h }
  }

  const viaCss = cssToOklchString(trimmed)
  if (viaCss) {
    const reparsed = colordx(viaCss)
    if (reparsed.isValid()) {
      const { l, c, h } = reparsed.toOklch(PRECISION)
      return { l, c, h }
    }
  }

  return null
}

/**
 * Convert a CSS color to an `oklch()` string using the browser's parser.
 *
 * `CSSStyleValue.parse` normalizes to a form colordx accepts. It's only
 * available in Chromium, so a `getComputedStyle` round-trip backs it up:
 * assigning an invalid color leaves the property untouched, which is how an
 * unparseable value is detected. Returns null outside a DOM (SSR, tests).
 */
function cssToOklchString(text: string): string | null {
  if (typeof document === 'undefined') return null

  // Assigning an invalid color is a no-op, so the probe keeps whatever it had.
  // Testing against two different starting values distinguishes "rejected" from
  // "happened to equal the sentinel": a real color overwrites both, an invalid
  // one overwrites neither.
  const probe = document.createElement('span')
  probe.style.color = 'rgb(1, 2, 3)'
  probe.style.color = text
  const first = probe.style.color
  probe.style.color = 'rgb(4, 5, 6)'
  probe.style.color = text
  if (first === 'rgb(1, 2, 3)' && probe.style.color === 'rgb(4, 5, 6)') return null
  if (probe.style.color === '') return null

  document.body.appendChild(probe)
  try {
    // Chromium returns `oklch(...)` for wide-gamut inputs and `rgb(...)` for
    // legacy ones; either is something colordx can read.
    return getComputedStyle(probe).color || null
  } finally {
    probe.remove()
  }
}

/** WCAG 2.1 contrast ratio against white and black, for legibility badges. */
export function contrastAgainst(color: Oklch, background: 'white' | 'black'): number {
  return colordx(input(clampToGamut(color, 'srgb'))).contrast(
    background === 'white' ? '#ffffff' : '#000000',
  )
}

/** Relative luminance, used to pick readable text over a swatch. */
export function readableTextOn(color: Oklch): string {
  return contrastAgainst(color, 'black') >= contrastAgainst(color, 'white')
    ? '#000000'
    : '#ffffff'
}
