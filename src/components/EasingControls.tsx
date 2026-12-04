import type { CSSProperties } from 'react'
import { Card, FieldRow, Heading, Select, Stack } from '@careylin/crystals'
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
    <Card>
      <Stack gap={150}>
        <Heading as="h3" size={300} family='sans'>
          {ramp.name} easing
        </Heading>

        {CHANNELS.map((channel) => (
          <FieldRow
            key={channel}
            label={CHANNEL_LABELS[channel]}
            size="sm"
            style={{ '--cry-fieldrow-label-width': '72px' } as CSSProperties}
          >
            <Select
              aria-label={CHANNEL_LABELS[channel]}
              size="sm"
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
            </Select>
          </FieldRow>
        ))}
      </Stack>
    </Card>
  )
}
