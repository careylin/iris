import { colordx, extend } from '@colordx/core'
import a11y from '@colordx/core/plugins/a11y'
import { clampToGamut } from '@careylin/crystals'
import type { Oklch } from '@careylin/crystals'

// The OKLCH model itself (types, gamut limits and mapping, parsing, `toCss`,
// `toHex`) lives in Crystals. Re-exported so the app has one color import path.
export {
  clampToGamut,
  GAMUT_MAX_CHROMA,
  isInGamut,
  MAX_CHROMA,
  parseColor,
  toCss,
  toHex,
} from '@careylin/crystals'
export type { Gamut, Oklch } from '@careylin/crystals'

// What stays here is the app's own use of colordx: alpha and WCAG contrast.
// Crystals bundles a separate copy of colordx, so the `a11y` plugin that adds
// `.contrast()` has to be registered on this one.
extend([a11y])

/** Decimal places kept when reading values out of colordx; the library default (5) quantizes round-trips. */
const PRECISION = 10

/**
 * Our `Oklch` as a colordx input.
 *
 * `alpha` is set explicitly: colordx's gamut mappers propagate a missing alpha
 * as `NaN` rather than defaulting it to 1.
 */
function input({ l, c, h }: Oklch) {
  return { l, c, h, alpha: 1 }
}

/** Same color at partial opacity — used to back text sitting over the curve line. */
export function toCssAlpha(color: Oklch, alpha: number): string {
  return colordx(input(color)).alpha(alpha).toOklchString(PRECISION)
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
