import type { Channel, Easing, Ramp } from '../color/ramp'
import { CHANNEL_LABELS, EASING_LABELS, SELECTABLE_EASINGS } from '../color/ramp'

interface EasingControlsProps {
  ramp: Ramp
  onEasingChange: (channel: Channel, easing: Easing) => void
}

const CHANNELS: Channel[] = ['l', 'c', 'h']

/**
 * Per-channel easings for one ramp. Scoped to the selected ramp, so the header
 * names it — with several ramps on screen, an unlabelled easing card would be
 * ambiguous about which one it's shaping.
 */
export function EasingControls({ ramp, onEasingChange }: EasingControlsProps) {
  return (
    <section className="easing-controls">
      <header className="card-header">
        <h3>{ramp.name} easing</h3>
      </header>

      <div className="easing-rows">
        {CHANNELS.map((channel) => (
          <label key={channel} className="control control-row">
            <span>{CHANNEL_LABELS[channel]}</span>
            <select
              value={ramp.easing[channel]}
              onChange={(event) => onEasingChange(channel, event.target.value as Easing)}
            >
              {/* Reachable by editing control points, not by choosing it. */}
              {ramp.easing[channel] === 'custom' && (
                <option value="custom" disabled>
                  {EASING_LABELS.custom}
                </option>
              )}
              {SELECTABLE_EASINGS.map((easing) => (
                <option key={easing} value={easing}>
                  {EASING_LABELS[easing]}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </section>
  )
}
