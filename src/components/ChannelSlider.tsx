import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Channel } from '../color/ramp'
import { CHANNEL_LABELS, channelRange, displayValue } from '../color/ramp'
import type { Gamut, Oklch } from '../color/oklch'
import { isInGamut, toCss } from '../color/oklch'

interface ChannelSliderProps {
  channel: Channel
  color: Oklch
  gamut: Gamut
  onChange: (value: number) => void
}

const TRACK_WIDTH = 320
const TRACK_HEIGHT = 28

/**
 * A gradient track showing every value of one channel with the other two held
 * constant. Out-of-gamut regions are drawn with a hatch so you can see where
 * the color stops being representable before you drag into it.
 */
export function ChannelSlider({ channel, color, gamut, onChange }: ChannelSliderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const draggingRef = useRef(false)
  const { min, max } = channelRange(channel, gamut)
  const value = color[channel]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // A 2D context is sRGB unless asked otherwise, which would clip the very
    // wide-gamut region this track is meant to show. Browsers that don't know
    // the option ignore it and hand back the sRGB context.
    const ctx =
      canvas.getContext('2d', { colorSpace: 'display-p3' }) ?? canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    canvas.width = TRACK_WIDTH * dpr
    canvas.height = TRACK_HEIGHT * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, TRACK_WIDTH, TRACK_HEIGHT)

    for (let x = 0; x < TRACK_WIDTH; x++) {
      const channelValue = min + (x / (TRACK_WIDTH - 1)) * (max - min)
      const sample: Oklch = { ...color, [channel]: channelValue }
      const displayable = isInGamut(sample, gamut)

      // An `oklch()` string, not hex: hex would clip the track to sRGB and
      // flatten the wide-gamut region this slider exists to expose. On a P3
      // canvas the browser renders it natively.
      ctx.fillStyle = toCss(sample)
      ctx.fillRect(x, 0, 1, TRACK_HEIGHT)

      if (!displayable) {
        // Diagonal hatch marks the clamped region.
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        for (let y = (x * 2) % 8; y < TRACK_HEIGHT; y += 8) {
          ctx.fillRect(x, y, 1, 2)
        }
      }
    }
  }, [channel, color, gamut, min, max])

  const fromClientX = (clientX: number) => {
    const canvas = canvasRef.current
    if (!canvas) return value
    const rect = canvas.getBoundingClientRect()
    const ratio = (clientX - rect.left) / rect.width
    return min + Math.min(Math.max(ratio, 0), 1) * (max - min)
  }

  const handlePointerDown = (event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    draggingRef.current = true
    onChange(fromClientX(event.clientX))
  }

  const handlePointerMove = (event: ReactPointerEvent) => {
    if (!draggingRef.current) return
    onChange(fromClientX(event.clientX))
  }

  const handlePointerUp = (event: ReactPointerEvent) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    draggingRef.current = false
  }

  const percent = ((value - min) / (max - min)) * 100

  return (
    <label className="channel-slider">
      <span className="channel-slider-label">
        {CHANNEL_LABELS[channel]}
        <input
          className="channel-slider-input"
          type="number"
          value={displayValue(channel, value)}
          step={channel === 'c' ? 0.001 : channel === 'l' ? 0.1 : 1}
          min={channel === 'l' ? 0 : min}
          max={channel === 'l' ? 100 : max}
          onChange={(event) => {
            const next = Number(event.target.value)
            if (Number.isNaN(next)) return
            onChange(channel === 'l' ? next / 100 : next)
          }}
        />
      </span>
      <div
        className="channel-slider-track"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <canvas
          ref={canvasRef}
          style={{ width: TRACK_WIDTH, height: TRACK_HEIGHT }}
        />
        <span className="channel-slider-thumb" style={{ left: `${percent}%` }} />
      </div>
    </label>
  )
}
