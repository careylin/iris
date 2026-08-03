import type { Gamut } from '../color/oklch'

interface RampControlsProps {
  /** Step count is global: every ramp shares one scale. */
  stepCount: number
  gamut: Gamut
  onStepCountChange: (count: number) => void
  onGamutChange: (gamut: Gamut) => void
  onAddRamp: () => void
  onOpenExport: () => void
}

const GAMUTS: Gamut[] = ['srgb', 'p3', 'rec2020']

/**
 * Settings that apply to the whole set of ramps. Anything scoped to a single
 * ramp — its name, its per-channel easings — lives on the ramp column or in the
 * sidebar instead, so this section stays global.
 */
export function RampControls({
  stepCount,
  gamut,
  onStepCountChange,
  onGamutChange,
  onAddRamp,
  onOpenExport,
}: RampControlsProps) {
  return (
    <section className="ramp-controls">
      <label className="control">
        <span>Steps</span>
        <input
          type="number"
          min={2}
          max={24}
          value={stepCount}
          onChange={(event) => {
            const count = Number(event.target.value)
            if (count >= 2 && count <= 24) onStepCountChange(count)
          }}
        />
      </label>

      <label className="control">
        <span>Gamut</span>
        <select value={gamut} onChange={(event) => onGamutChange(event.target.value as Gamut)}>
          {GAMUTS.map((option) => (
            <option key={option} value={option}>
              {option === 'srgb' ? 'sRGB' : option === 'p3' ? 'Display P3' : 'Rec. 2020'}
            </option>
          ))}
        </select>
      </label>

      <button type="button" className="add-ramp" onClick={onAddRamp}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
        Add ramp
      </button>

      {/* Acts on the whole palette, so it belongs with the global settings. */}
      <button type="button" className="add-ramp" onClick={onOpenExport}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 10.5V2.5M4.5 6L8 2.5 11.5 6M2.5 11.5v2h11v-2" />
        </svg>
        Export / Import
      </button>
    </section>
  )
}
