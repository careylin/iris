import { useState } from 'react'
import type { Gamut, Oklch } from '../color/oklch'
import { isInGamut, parseColor, toCss, toHex } from '../color/oklch'
import { ChannelSlider } from './ChannelSlider'

interface ColorPickerProps {
  title: string
  color: Oklch
  gamut: Gamut
  /**
   * Which step is being edited. Changing it discards any in-progress text, so
   * one step's half-typed value can't carry over to the next.
   */
  stepKey: string | number
  onChange: (color: Oklch) => void
  /** Shown when the picker is editing a step rather than a ramp endpoint. */
  onReset?: () => void
}

/**
 * Accept what people actually paste into a hex field: with or without `#`, and
 * in 3-, 4-, 6-, or 8-digit form. Bare digits are ambiguous to a general CSS
 * color parser ("abc" is not a color), so the `#` is added back before parsing.
 */
function normalizeHex(text: string): string {
  const trimmed = text.trim()
  if (/^[0-9a-f]{3,8}$/i.test(trimmed)) return `#${trimmed}`
  return trimmed
}

export function ColorPicker({
  title,
  color,
  gamut,
  stepKey,
  onChange,
  onReset,
}: ColorPickerProps) {
  // Each text field keeps its own draft: they display different notations, so a
  // value that's mid-edit or invalid in one must not overwrite the other.
  const [cssDraft, setCssDraft] = useState<string | null>(null)
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const [lastStepKey, setLastStepKey] = useState(stepKey)
  const outOfGamut = !isInGamut(color, gamut)

  // Selecting a different step must not leave a rejected draft behind, or the
  // new step would show the old step's typo. Adjusting during render rather
  // than in an effect avoids a wasted pass, as in `ValueInput`.
  if (stepKey !== lastStepKey) {
    setLastStepKey(stepKey)
    setCssDraft(null)
    setHexDraft(null)
  }

  /**
   * Parse and apply, holding the raw text if it isn't a color yet.
   *
   * Committing on every keystroke is what makes a paste land immediately, and
   * keeping the draft on failure means a half-typed value stays on screen
   * instead of snapping back.
   */
  const commit = (
    text: string,
    setDraft: (value: string | null) => void,
    normalize: (value: string) => string = (value) => value,
  ) => {
    const parsed = parseColor(normalize(text))
    if (parsed) {
      onChange(parsed)
      setDraft(null)
    } else {
      setDraft(text)
    }
  }

  return (
    <section className="color-picker">
      <header className="color-picker-header">
        <h3>{title}</h3>
        {onReset && (
          <button type="button" className="link-button" onClick={onReset}>
            Reset to curve
          </button>
        )}
      </header>

      <div className="color-preview" style={{ background: toCss(color) }}>
        {outOfGamut && <span className="preview-warning">outside {gamut}</span>}
      </div>

      <ChannelSlider
        channel="l"
        color={color}
        gamut={gamut}
        onChange={(l) => onChange({ ...color, l })}
      />
      <ChannelSlider
        channel="c"
        color={color}
        gamut={gamut}
        onChange={(c) => onChange({ ...color, c })}
      />
      <ChannelSlider
        channel="h"
        color={color}
        gamut={gamut}
        onChange={(h) => onChange({ ...color, h })}
      />

      <div className="color-inputs">
        <label>
          <span>CSS</span>
          <input
            value={cssDraft ?? toCss(color)}
            onChange={(event) => commit(event.target.value, setCssDraft)}
            onBlur={() => setCssDraft(null)}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={cssDraft !== null}
          />
        </label>
        <label>
          <span>Hex</span>
          <input
            value={hexDraft ?? toHex(color)}
            onChange={(event) => commit(event.target.value, setHexDraft, normalizeHex)}
            onBlur={() => setHexDraft(null)}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={hexDraft !== null}
          />
        </label>
      </div>
    </section>
  )
}
