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
 * How much one arrow-key press moves each channel.
 *
 * These match `ChannelSlider`'s `step` in the sidebar, so nudging a swatch value
 * and nudging the same channel in the step sidebar move by the same amount.
 * They're in *display* units — lightness reads 0–100 here but is stored 0–1.
 *
 * Fixed per channel rather than a fraction of the range (which is what the curve
 * *handle* uses) so the increment lines up with the digits `displayValue`
 * renders: chroma shows 3 decimals, and a proportional step of range/200 would
 * be 0.0024 and make those digits jump unevenly.
 */
const NUDGE: Record<Channel, number> = { l: 0.1, c: 0.001, h: 1 }

/** Shift takes a coarser step, as it does on the curve handles. */
const COARSE_NUDGE_FACTOR = 10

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
 *
 * Up/down arrows nudge the value by `NUDGE`. It stays `type="text"` rather than
 * `type="number"`: a number input would render spinners over the swatch, and its
 * native `min`/`max` would clamp to the browser's idea of the range instead of
 * the deliberate absolute-range choice below.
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

  /**
   * Nudge by one step, in display units so the rendered digits move predictably.
   *
   * The starting point is any in-progress draft rather than the committed value,
   * so typing "0.2" and then pressing up nudges from 0.2 instead of throwing the
   * typing away. An unparseable draft falls back to the committed value.
   */
  const nudge = (direction: 1 | -1, coarse: boolean) => {
    const step = NUDGE[channel] * (coarse ? COARSE_NUDGE_FACTOR : 1)

    // A trailing-decimal draft has to be rejected explicitly: `Number("0.")` is 0,
    // not NaN, so trusting the parse alone would nudge from 0 and send the value
    // to 0.001 instead of stepping from where the swatch actually sits.
    const typed = draft !== null && /^-?\d+(\.\d+)?$/.test(draft.trim())
      ? Number(draft)
      : NaN
    const base = Number.isNaN(typed) ? value * scale : typed

    // Round in *display* units before scaling back, or floating-point drift
    // accumulates into the rendered digits over a run of presses (0.1 + 0.1 + 0.1
    // reaching 0.30000000000000004). `NUDGE` never has more than 3 decimals, so
    // rounding there is lossless for any value the steps can produce.
    const stepped = Number((base + direction * step).toFixed(3))

    // Hue wraps rather than clamping — it's a wheel, so nudging past 360 should
    // come round to 0 instead of sticking at the top of the range.
    if (channel === 'h') {
      onChange(((stepped % 360) + 360) % 360)
    } else {
      onChange(Math.min(Math.max(stepped / scale, min), max))
    }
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
        } else if (event.key === 'ArrowUp') {
          // preventDefault stops the caret jumping to the start of the text,
          // which is the browser default for up/down in a text input.
          event.preventDefault()
          nudge(1, event.shiftKey)
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          nudge(-1, event.shiftKey)
        }
        // Arrow keys belong to the input here, not the curve handle.
        event.stopPropagation()
      }}
    />
  )
}
