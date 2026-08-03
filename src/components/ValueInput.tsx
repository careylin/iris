import { useState } from 'react'
import type { Channel } from '../color/ramp'
import { CHANNEL_RANGES, displayValue } from '../color/ramp'

interface ValueInputProps {
  channel: Channel
  value: number
  /** Text colour picked for contrast against the swatch behind it. */
  color: string
  label: string
  onChange: (value: number) => void
  onFocus?: () => void
}

/**
 * The numeric value shown inside a curve row, editable in place.
 *
 * This is a real <input> at all times rather than a div that swaps to an input
 * on click: no lost first keystroke, stable tab order, and the accessible name
 * and role come for free.
 *
 * Typing is held in local draft state so intermediate values ("0.", "-") don't
 * get parsed and clamped mid-edit; the draft is committed on blur or Enter and
 * abandoned on Escape.
 */
export function ValueInput({
  channel,
  value,
  color,
  label,
  onChange,
  onFocus,
}: ValueInputProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [lastValue, setLastValue] = useState(value)
  // Deliberately the absolute range, not the active gamut's: a typed chroma is
  // an authored value, and clamping it to the previewing gamut would silently
  // destroy a wider-gamut color the ramp is meant to hold onto.
  const { min, max } = CHANNEL_RANGES[channel]

  // Lightness reads as 0–100 in the UI but is stored 0–1.
  const scale = channel === 'l' ? 100 : 1
  const displayed = displayValue(channel, value)

  // Drop a stale draft if the value changed underneath us (curve drag, reset).
  // Adjusting during render rather than in an effect avoids a wasted pass.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(null)
  }

  const commit = (text: string) => {
    const parsed = Number(text)
    if (text.trim() === '' || Number.isNaN(parsed)) {
      setDraft(null)
      return
    }
    const clamped = Math.min(Math.max(parsed / scale, min), max)
    onChange(clamped)
    setDraft(null)
  }

  return (
    <input
      className="curve-value"
      style={{ color }}
      value={draft ?? displayed}
      inputMode="decimal"
      aria-label={label}
      onFocus={onFocus}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          setDraft(null)
          event.currentTarget.blur()
        }
        // Arrow keys belong to the input here, not the curve handle.
        event.stopPropagation()
      }}
    />
  )
}
