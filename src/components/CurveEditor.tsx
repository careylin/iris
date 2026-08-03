import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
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
}

const ROW_HEIGHT = 64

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
      <div className="curve-header">{CHANNEL_LABELS[channel]}</div>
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
            {!isAnchor(i) &&
              (controlPoints[i] ? (
                <button
                  type="button"
                  className="point-action"
                  style={{ color: readableTextOn(color) }}
                  onClick={() => onRemovePoint(i)}
                  title={
                    i === values.length - 1
                      ? 'Release end — follow the point above'
                      : 'Remove control point'
                  }
                  aria-label={`Remove ${CHANNEL_LABELS[channel]} control point at step ${stepNames[i]}`}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  className="point-action"
                  style={{ color: readableTextOn(color) }}
                  onClick={() => onAddPoint(i)}
                  title="Add control point"
                  aria-label={`Add ${CHANNEL_LABELS[channel]} control point at step ${stepNames[i]}`}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 3.5v9M3.5 8h9" />
                  </svg>
                </button>
              ))}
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
