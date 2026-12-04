import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  Stack,
  Text,
} from '@careylin/crystals'
import { Droplet } from 'lucide-react'
import type { Oklch } from '../color/oklch'
import { parseColor, toCss } from '../color/oklch'
import type { Ramp } from '../color/ramp'
import { closestStepIndex } from '../color/ramp'

interface AddFromColorProps {
  /** The ramp the new one is shaped from; also what a step is suggested against. */
  ramp: Ramp
  stepNames: string[]
  /** While on, the new ramp can't take the color's own lightness; see `seededRamp`. */
  lightnessLinked: boolean
  onAdd: (color: Oklch, index: number) => void
}

/**
 * Read what was pasted. Bare hex ("e44") is what a copy from most tools yields,
 * and CSS itself rejects it without the `#`, so add it before parsing. Anything
 * else — `rgb()`, `oklch()`, names — goes to `parseColor` as typed.
 */
function parseSeed(text: string): Oklch | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  return parseColor(/^[0-9a-f]{3,8}$/i.test(trimmed) ? `#${trimmed}` : trimmed)
}

/**
 * Toolbar button that opens a popover for starting a ramp from a color: paste a
 * hex (or any CSS color) and it lands on one of the ramp's steps.
 *
 * The step defaults to whichever of the source ramp's steps is closest in
 * lightness, since that's where a color most plausibly belongs — a dark brand
 * blue is a 700, not a 100. Until the user picks one themselves it keeps
 * following the pasted color; their choice then sticks.
 */
export function AddFromColor({ ramp, stepNames, lightnessLinked, onAdd }: AddFromColorProps) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [chosenIndex, setChosenIndex] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const color = parseSeed(text)
  const index = chosenIndex ?? (color ? closestStepIndex(ramp, color.l) : 0)

  // Focus lands on the trigger when a popover opens. This one exists to receive
  // a paste, so move straight to the field.
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  const changeOpen = (next: boolean) => {
    setOpen(next)
    // Start blank each time, so a stale color doesn't greet the next paste.
    if (!next) {
      setText('')
      setChosenIndex(null)
    }
  }

  const submit = () => {
    if (!color) return
    onAdd(color, index)
    changeOpen(false)
  }

  const invalid = text.trim() !== '' && color === null

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger>
        <Button size="sm">
          <Droplet />
          From color
        </Button>
      </PopoverTrigger>

      <PopoverContent title="Add ramp from color" side="bottom" align="start">
        <Stack gap={150}>
          <Input
            ref={input}
            size="sm"
            label="Color"
            placeholder="#e44 or oklch(0.6 0.2 25)"
            value={text}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={invalid || undefined}
            helperText={invalid ? 'Iris can’t read that as a color.' : undefined}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
          />

          {color && (
            <Stack direction="row" align="center" gap={100}>
              <span
                className="seed-swatch"
                style={{ background: toCss(color) }}
                aria-hidden="true"
              />
              <Text catalog>{toCss(color)}</Text>
            </Stack>
          )}

          <Select
            size="sm"
            label="Place on step"
            value={index}
            disabled={color === null}
            helperText={
              lightnessLinked
                ? 'Lightness is linked, so this step keeps the ramp’s lightness.'
                : undefined
            }
            onChange={(event) => setChosenIndex(Number(event.target.value))}
          >
            {stepNames.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </Select>

          <Button variant="primary" size="sm" disabled={color === null} onClick={submit}>
            Add ramp
          </Button>
        </Stack>
      </PopoverContent>
    </Popover>
  )
}
