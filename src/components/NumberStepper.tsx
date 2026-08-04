import { useState } from 'react'

interface NumberStepperProps {
  value: number
  min: number
  max: number
  /** Accessible name for the text field; the buttons derive theirs from it. */
  label: string
  onChange: (value: number) => void
}

/**
 * A number field with decrement/increment buttons beside it.
 *
 * The field is `type="text"` with `inputMode="numeric"` rather than
 * `type="number"`: a number input would render the browser's own spinners next to
 * these buttons, and its silent scroll-wheel stepping is a hazard on a control
 * that resizes every ramp in the palette.
 *
 * Typing is held in local draft state so a half-typed value ("1" on the way to
 * "12") isn't committed and clamped mid-edit — the same reason `ValueInput` keeps
 * a draft. It commits on blur or Enter and reverts on Escape.
 */
export function NumberStepper({ value, min, max, label, onChange }: NumberStepperProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [lastValue, setLastValue] = useState(value)

  // Drop a stale draft if the value changed underneath us, so the field can't
  // keep showing a typo after the count moved for another reason. Adjusting
  // during render rather than in an effect avoids a wasted pass, as in
  // `ValueInput`.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(null)
  }

  const clamp = (next: number) => Math.min(Math.max(next, min), max)

  const commit = (text: string) => {
    const parsed = Number(text)
    // Integers only, and a bare "" or "-" must not read as 0 — `Number("")` is 0,
    // which would snap the count to `min` on an empty blur.
    if (!/^-?\d+$/.test(text.trim()) || Number.isNaN(parsed)) {
      setDraft(null)
      return
    }
    onChange(clamp(parsed))
    setDraft(null)
  }

  /** Step from the committed value, so a rejected draft can't shift the base. */
  const step = (direction: 1 | -1) => {
    setDraft(null)
    const next = clamp(value + direction)
    if (next !== value) onChange(next)
  }

  return (
    <div className="number-stepper">
      <input
        className="number-stepper-field"
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            setDraft(null)
          } else if (event.key === 'ArrowUp') {
            // Match the arrow-key nudging a number input would have given, and
            // stop the caret jumping to the start of the text.
            event.preventDefault()
            step(1)
          } else if (event.key === 'ArrowDown') {
            event.preventDefault()
            step(-1)
          }
        }}
      />

      {/* Disabled at the ends rather than hidden, so the control doesn't change
          width and slide the other button out from under the pointer. */}
      <button
        type="button"
        className="number-stepper-button"
        onClick={() => step(-1)}
        disabled={value <= min}
        aria-label={`Decrease ${label}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8h9" />
        </svg>
      </button>
      <button
        type="button"
        className="number-stepper-button"
        onClick={() => step(1)}
        disabled={value >= max}
        aria-label={`Increase ${label}`}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
      </button>
    </div>
  )
}
