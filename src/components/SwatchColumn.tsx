import type { Gamut, Oklch } from '../color/oklch'
import { contrastAgainst, isInGamut, readableTextOn, toCss, toHex } from '../color/oklch'
import { NameInput } from './NameInput'

interface SwatchColumnProps {
  name: string
  colors: Oklch[]
  /** Pre-gamut-mapped values, so we can flag steps that had to be clamped. */
  rawColors: Oklch[]
  stepNames: string[]
  gamut: Gamut
  /** Null when the selected step belongs to a different ramp. */
  selectedIndex: number | null
  /** Marks the ramp whose curves and sidebar settings are on screen. */
  isActive: boolean
  onSelect: (index: number) => void
  onNameChange: (name: string) => void
  /** Omitted for the last remaining ramp — a ramp set is never empty. */
  onRemove?: () => void
}

/** WCAG AA for normal text. */
const AA_THRESHOLD = 4.5

export function SwatchColumn({
  name,
  colors,
  rawColors,
  stepNames,
  gamut,
  selectedIndex,
  isActive,
  onSelect,
  onNameChange,
  onRemove,
}: SwatchColumnProps) {
  return (
    <div className={`swatch-column${isActive ? ' is-active' : ''}`}>
      <div className="swatch-column-header">
        <NameInput value={name} label={`Name for ${name} ramp`} onChange={onNameChange} />
        {onRemove && (
          <button
            type="button"
            className="ramp-remove"
            onClick={onRemove}
            title="Delete ramp"
            aria-label={`Delete ${name} ramp`}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        )}
      </div>
      {colors.map((color, i) => {
        const text = readableTextOn(color)
        const clamped = !isInGamut(rawColors[i], gamut)
        const onWhite = contrastAgainst(color, 'white')
        const onBlack = contrastAgainst(color, 'black')
        const passes = Math.max(onWhite, onBlack) >= AA_THRESHOLD

        return (
          <button
            key={stepNames[i]}
            type="button"
            className={`swatch${selectedIndex === i ? ' is-selected' : ''}`}
            style={{ background: toCss(color), color: text }}
            onClick={() => onSelect(i)}
            title={`${stepNames[i]} — ${toHex(color)}`}
          >
            <span className="swatch-name">{stepNames[i]}</span>
            <span className="swatch-meta">
              {clamped && (
                <span className="badge badge-warn" title={`Out of ${gamut} gamut — chroma reduced`}>
                  ⚠
                </span>
              )}
              <span
                className={`badge${passes ? '' : ' badge-fail'}`}
                title={`Contrast ${Math.max(onWhite, onBlack).toFixed(2)}:1 against ${
                  onWhite > onBlack ? 'white' : 'black'
                }`}
              >
                {Math.max(onWhite, onBlack).toFixed(1)}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
