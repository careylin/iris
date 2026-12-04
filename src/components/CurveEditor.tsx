import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { IconButton } from '@careylin/crystals'
import { BrushCleaning, Link, Plus, X } from 'lucide-react'
import type { Channel } from '../color/ramp'
import { CHANNEL_LABELS, channelRange, displayValue } from '../color/ramp'
import type { Gamut, Oklch } from '../color/oklch'
import { readableTextOn, toCss, toCssAlpha } from '../color/oklch'
import { ValueInput } from './ValueInput'

interface CurveEditorProps {
  channel: Channel
  /** Pre-gamut-mapped curve values — what the points represent. */
  values: number[]
  /** Gamut-mapped colors, used to tint each row. */
  colors: Oklch[]
  /** Scales the chroma axis to what this gamut can represent. */
  gamut: Gamut
  stepNames: string[]
  selectedIndex: number | null
  /** Which steps are control points for this channel; the rest interpolate. */
  controlPoints: boolean[]
  onSelect: (index: number) => void
  onChange: (index: number, value: number) => void
  onRemovePoint: (index: number) => void
  onAddPoint: (index: number) => void
  /** Strip the curve back to its simplest shape; see `simplifyChannel`. */
  onSimplify: () => void
  /**
   * Whether this channel is linked across every ramp. Only lightness offers
   * linking, so the header shows the toggle only when `onLinkToggle` is given.
   */
  linked?: boolean
  onLinkToggle?: () => void
}

const ROW_HEIGHT = 64

/** What the header's sweep button does to each channel, shown as its tooltip. */
const SIMPLIFY_TOOLTIPS: Record<Channel, string> = {
  h: 'Simplify hue curve to a single value to make it easier to sculpt',
  c: 'Remove the points between the first and last to straighten the chroma curve',
  l: 'Remove the points between the first and last to straighten the lightness curve',
}

export function CurveEditor({
  channel,
  values,
  colors,
  gamut,
  stepNames,
  selectedIndex,
  controlPoints,
  onSelect,
  onChange,
  onRemovePoint,
  onAddPoint,
  onSimplify,
  linked = false,
  onLinkToggle,
}: CurveEditorProps) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const { min, max } = channelRange(channel, gamut)

  const height = values.length * ROW_HEIGHT

  /**
   * Only the first step is fixed — it anchors the curve. The last offers the
   * same add/remove as an interior step: removing it releases the tail to
   * follow the nearest point above, so one drag moves every trailing step.
   */
  const isAnchor = (index: number) => index === 0

  /**
   * Disabled once the curve is already as simple as it gets, so the button
   * doesn't look like it does something when it wouldn't. Hue is simplest with
   * only the first point left; the other channels with nothing between their
   * first and last points (the last being the final step, or the last point
   * above a released tail).
   */
  const lastPoint = controlPoints.lastIndexOf(true)
  const hasInteriorPoints = controlPoints.slice(1, lastPoint).some(Boolean)
  const isSimplified = channel === 'h' ? lastPoint <= 0 : !hasInteriorPoints

  /** Map a channel value to a horizontal position (0–100%). */
  const toX = (value: number) => ((value - min) / (max - min)) * 100

  /** Map a pointer position back to a channel value, clamped to range. */
  const fromClientX = (clientX: number) => {
    const surface = surfaceRef.current
    if (!surface) return min
    const rect = surface.getBoundingClientRect()
    const ratio = (clientX - rect.left) / rect.width
    return min + Math.min(Math.max(ratio, 0), 1) * (max - min)
  }

  const handlePointerDown = (index: number) => (event: ReactPointerEvent) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(index)
    onSelect(index)
    onChange(index, fromClientX(event.clientX))
  }

  const handlePointerMove = (index: number) => (event: ReactPointerEvent) => {
    if (dragging !== index) return
    onChange(index, fromClientX(event.clientX))
  }

  const handlePointerUp = (event: ReactPointerEvent) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setDragging(null)
  }

  /** Arrow keys nudge; shift takes a coarser step. */
  const handleKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    const coarse = (max - min) / 20
    const fine = (max - min) / 200
    const delta = event.shiftKey ? coarse : fine
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onChange(index, Math.max(min, values[index] - delta))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      onChange(index, Math.min(max, values[index] + delta))
    }
  }

  // The line traces control points only; interpolated steps fall on the
  // straight segments between them, so drawing them would be redundant.
  const points = values
    .map((value, i) => ({ value, i }))
    .filter(({ i }) => controlPoints[i])
    .map(({ value, i }) => `${toX(value)},${(i + 0.5) * ROW_HEIGHT}`)
    .join(' ')

  return (
    <div className="curve-editor">
      <div className="curve-header">
        {CHANNEL_LABELS[channel]}
        <span className="curve-header-actions">
          {onLinkToggle && (
            <IconButton
              className="curve-link"
              variant="ghost"
              size="xs"
              onClick={onLinkToggle}
              // `selected` sets aria-pressed and the selected look, so the label
              // stays the same in both states and the tooltip carries the action.
              selected={linked}
              tooltip={
                linked
                  ? `Unlink ${CHANNEL_LABELS[channel].toLowerCase()} so each ramp can differ again`
                  : `Link ${CHANNEL_LABELS[channel].toLowerCase()} across all ramps, matching the selected ramp`
              }
              aria-label={`Link ${CHANNEL_LABELS[channel]} across ramps`}
            >
              <Link />
            </IconButton>
          )}
          <IconButton
            className="curve-simplify"
            variant="ghost"
            size="xs"
            onClick={onSimplify}
            disabled={isSimplified}
            tooltip={SIMPLIFY_TOOLTIPS[channel]}
            aria-label={`Simplify ${CHANNEL_LABELS[channel]} curve`}
          >
            <BrushCleaning />
          </IconButton>
        </span>
      </div>
      <div className="curve-surface" ref={surfaceRef} style={{ height }}>
        {colors.map((color, i) => (
          <div
            key={stepNames[i]}
            className={`curve-row${selectedIndex === i ? ' is-selected' : ''}`}
            style={
              {
                background: toCss(color),
                height: ROW_HEIGHT,
                // Inherited by the value input and action button so both back
                // themselves with this row's colour where the curve line crosses.
                '--field-bg': toCssAlpha(color, 0.7),
              } as React.CSSProperties
            }
          >
            <ValueInput
              channel={channel}
              value={values[i]}
              color={readableTextOn(color)}
              label={`${CHANNEL_LABELS[channel]} for step ${stepNames[i]}`}
              onChange={(next) => onChange(i, next)}
              onFocus={() => onSelect(i)}
            />

            {/* The first step anchors the curve, so it offers neither action. */}
            {!isAnchor(i) && (
              <IconButton
                className="point-action"
                variant="ghost"
                size="xs"
                // IconButton reads its colors from these variables, so pointing them
                // at the row keeps it legible on whatever swatch it sits on.
                style={
                  {
                    '--cry-ctrl-fgcolor': readableTextOn(color),
                    '--cry-ctrl-bgcolor': 'var(--field-bg)',
                    '--cry-ctrl-bgcolor-hover': 'var(--field-fill-hover)',
                    '--cry-ctrl-bgcolor-active': 'var(--field-fill-focus)',
                    '--cry-ctrl-bdrcolor': 'color-mix(in oklch, currentColor 40%, transparent)',
                  } as React.CSSProperties
                }
                onClick={() => (controlPoints[i] ? onRemovePoint(i) : onAddPoint(i))}
                tooltip={
                  controlPoints[i]
                    ? i === values.length - 1
                      ? 'Release end — follow the point above'
                      : 'Remove control point'
                    : 'Add control point'
                }
                aria-label={`${controlPoints[i] ? 'Remove' : 'Add'} ${CHANNEL_LABELS[channel]} control point at step ${stepNames[i]}`}
              >
                {controlPoints[i] ? <X /> : <Plus />}
              </IconButton>
            )}
          </div>
        ))}

        {/* Two stacked strokes: the wider dark one reads as a casing around the white line. */}
        <svg className="curve-overlay" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
          <polyline className="curve-line-outer" points={points} vectorEffect="non-scaling-stroke" />
          <polyline className="curve-line-inner" points={points} vectorEffect="non-scaling-stroke" />
        </svg>

        {values.map((value, i) =>
          !controlPoints[i] ? null : (
          <button
            key={stepNames[i]}
            type="button"
            className={`curve-handle${selectedIndex === i ? ' is-selected' : ''}`}
            style={{ left: `${toX(value)}%`, top: (i + 0.5) * ROW_HEIGHT }}
            onPointerDown={handlePointerDown(i)}
            onPointerMove={handlePointerMove(i)}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleKeyDown(i)}
            aria-label={`${CHANNEL_LABELS[channel]} for step ${stepNames[i]}`}
            role="slider"
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={displayValue(channel, value)}
          />
          ),
        )}
      </div>
    </div>
  )
}
