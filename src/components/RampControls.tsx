import type { Gamut } from '../color/oklch'
import { MAX_STEP_COUNT, MIN_STEP_COUNT } from '../color/ramp'
import { NumberStepper } from './NumberStepper'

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
 * Settings that apply to the whole set of ramps, plus the app title — the two
 * are consolidated into one toolbar rather than a heading stacked above a
 * separate card. Anything scoped to a single ramp — its name, its per-channel
 * easings — lives on the ramp column or in the sidebar instead, so this section
 * stays global.
 *
 * The controls split into two groups: the ones that *build* the palette (step
 * count, add ramp) lead, and the ones that concern its *output* (display gamut,
 * export) trail. The title sits with the leading group as the first item.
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
      <div className="ramp-controls-group">
        {/* The app's only h1. It reads as part of the toolbar but is still the
            document's top-level heading, so it stays an h1 rather than becoming
            a styled span. Type comes entirely from the base `h1` rules in
            `index.css` — no local override. */}
        <h1>OKLCH Ramp Tool</h1>

        <label className="control control-inline">
          <span>Steps</span>
          {/* Bounds come from the model: the ceiling is where the step-name
              sequence runs out of multiples of 25, not an arbitrary UI limit. */}
          <NumberStepper
            value={stepCount}
            min={MIN_STEP_COUNT}
            max={MAX_STEP_COUNT}
            label="Steps"
            onChange={onStepCountChange}
          />
        </label>

        <button type="button" className="add-ramp" onClick={onAddRamp}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
          Add ramp
        </button>
      </div>

      <div className="ramp-controls-group">
        <label className="control control-inline">
          <span>Gamut</span>
          <select value={gamut} onChange={(event) => onGamutChange(event.target.value as Gamut)}>
            {GAMUTS.map((option) => (
              <option key={option} value={option}>
                {option === 'srgb' ? 'sRGB' : option === 'p3' ? 'Display P3' : 'Rec. 2020'}
              </option>
            ))}
          </select>
        </label>

        {/* Acts on the whole palette, so it belongs with the global settings. */}
        <button type="button" className="add-ramp" onClick={onOpenExport}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 10.5V2.5M4.5 6L8 2.5 11.5 6M2.5 11.5v2h11v-2" />
          </svg>
          Export / Import
        </button>
      </div>
    </section>
  )
}
