import { useState } from 'react'
import { Input } from '@careylin/crystals'

interface NameInputProps {
  value: string
  label: string
  onChange: (value: string) => void
}

/**
 * The ramp name, editable in place in the column header.
 *
 * Text sibling of `ValueInput`: a real `<input>` at all times rather than a div
 * that swaps on click, and typing is held in a local draft so the name isn't
 * rewritten on every keystroke.
 *
 * An all-whitespace name is abandoned on commit rather than saved — a ramp with
 * a blank header would be unidentifiable and there'd be nothing left to click
 * to fix it.
 */
export function NameInput({ value, label, onChange }: NameInputProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [lastValue, setLastValue] = useState(value)

  // Drop a stale draft if the name changed underneath us. Adjusting during
  // render rather than in an effect avoids a wasted pass, as in `ValueInput`.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(null)
  }

  const commit = (text: string) => {
    if (text.trim() !== '') onChange(text.trim())
    setDraft(null)
  }

  return (
    <Input
      className="ramp-name"
      variant="ghost"
      size="sm"
      value={draft ?? value}
      aria-label={label}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          setDraft(null)
          event.currentTarget.blur()
        }
      }}
    />
  )
}
