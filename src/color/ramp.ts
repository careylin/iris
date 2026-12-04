import type { Gamut, Oklch } from './oklch'
import { clampToGamut, GAMUT_MAX_CHROMA, MAX_CHROMA } from './oklch'

export type Channel = 'l' | 'c' | 'h'

/**
 * Named easing curves applied across the ramp for each channel.
 *
 * Choosing one sets the channel's shape mathematically *and* materializes it as
 * a control point on every step, so the generated curve is immediately open to
 * small adjustments. The name sticks as a label until a point actually moves.
 *
 * `custom` isn't selectable — a channel flips to it silently the moment one of
 * its control points is edited. Picking a named easing again regenerates the
 * channel from its endpoints, discarding those edits.
 */
export type Easing =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'quadratic-peak'
  | 'quadratic-trough'
  | 'custom'

/** Easings a user can actually choose. */
export const SELECTABLE_EASINGS: Easing[] = [
  'linear',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'quadratic-peak',
  'quadratic-trough',
]

/**
 * The quadratic easings bulge *away* from the straight line between the
 * endpoints, so unlike every other easing here they can't be written as a
 * reparameterization of `t` — no `ease(t)` fed through a lerp can leave the
 * `[from, to]` interval. They're a separate additive term instead; see
 * `parabolicOffset`.
 */
export function isQuadratic(easing: Easing): boolean {
  return easing === 'quadratic-peak' || easing === 'quadratic-trough'
}

/**
 * How far the midpoint bulges off the straight line, as a fraction of the room
 * available between the line's midpoint and the edge of the channel's range.
 *
 * A fraction of the available *room* rather than of the endpoint span, because a
 * channel whose endpoints are equal — a ramp holding one chroma or one hue — is
 * exactly where a bulge is most wanted, and scaling by the span would flatten it
 * to nothing there. Measuring room to the edge instead of taking a flat fraction
 * of the whole range is what keeps a trough off the floor: chroma running
 * 0.03 → 0.07 has almost no room below the line, so a fixed fraction of the
 * range would drive it through zero and hold it there for most of the ramp,
 * turning eight steps into identical grey.
 */
const QUADRATIC_PEAK_FRACTION = 0.35

/**
 * Hue gets its own, much smaller fraction. Its "range" is the entire wheel, so
 * a third of it is a ~120° excursion — that isn't a shaped ramp, it's a
 * different colour family in the middle. This is a rotation in degrees rather
 * than a fraction of anything, since the wheel has no edge to run out of room
 * against.
 */
const QUADRATIC_HUE_DEGREES = 30

/**
 * The parabolic term added on top of the linear baseline: zero at both
 * endpoints, peaking at `t = 0.5`.
 *
 * `4 * t * (1 - t)` is the unit bump — 1 at the midpoint, 0 at either end — so
 * the amplitude *is* the peak height, in channel units. Scaling off
 * `CHANNEL_RANGES` (not `channelRange`) keeps the shape gamut-independent: the
 * curve is an authored value and gamut mapping happens later in `resolveRamp`,
 * so a peak that shifted when the preview gamut changed would be destructive in
 * the same way clamping stored values would be.
 */
function parabolicOffset(
  channel: Channel,
  easing: Easing,
  t: number,
  baselineMid: number,
): number {
  const sign = easing === 'quadratic-trough' ? -1 : 1
  const bump = 4 * t * (1 - t)

  if (channel === 'h') return sign * QUADRATIC_HUE_DEGREES * bump

  // Room between the straight line's midpoint and whichever edge we bulge
  // toward, so the curve approaches the axis without ever flattening onto it.
  const { min, max } = CHANNEL_RANGES[channel]
  const room = sign > 0 ? max - baselineMid : baselineMid - min
  return sign * room * QUADRATIC_PEAK_FRACTION * bump
}

export interface RampStep {
  /** Design-token style name, e.g. 500. */
  name: string
  /**
   * Per-channel control points, which win over the generated curve wherever
   * they exist. A channel absent here falls back to the channel's easing, or —
   * on a `custom` channel, which has no generated shape — to interpolation
   * between the nearest control points above and below.
   *
   * In practice every step carries all three channels, because `applyEasing`
   * materializes the curve (see its docs). A point being present therefore says
   * nothing about whether the user placed it there.
   */
  override: Partial<Oklch>
}

export interface Ramp {
  id: string
  name: string
  /** Ramp-level controls: the two endpoints the curve interpolates between. */
  from: Oklch
  to: Oklch
  easing: Record<Channel, Easing>
  steps: RampStep[]
  /**
   * Channels whose *last* control point has been released.
   *
   * A released channel stops honouring `to` and instead holds the last
   * remaining control point's value flat across every step below it, so
   * dragging that one point moves the whole tail at once.
   *
   * This needs its own flag rather than an absent `override`, because the last
   * step's value lives in `to` — outside `steps` entirely — so there is no
   * override to delete. Only the tail is releasable; the first step always
   * anchors the curve.
   */
  releasedTail: Partial<Record<Channel, true>>
}

/**
 * The order in which step names are claimed as the ramp grows.
 *
 * Names are *assigned by count*, not spaced evenly across it: the nth step added
 * always takes the nth name here, and the ramp displays whatever it holds in
 * ascending order. That's what keeps existing steps' names stable when the count
 * changes — spacing them evenly (the old behaviour) renumbered every step on
 * every resize and produced values like 179/307/436 for counts off the scale.
 *
 * Three phases, each subdividing the last:
 *  1. the hundreds, 100–900 — the conventional nine-step token scale;
 *  2. the fifties, starting at the ends (50, 950) then working inward in pairs
 *     (150/850, 250/750, …), so an added step lands as far from its neighbours
 *     as possible rather than crowding one end;
 *  3. the twenty-fives, in the same end-first order (25, 975, 75/925, …).
 *
 * The sequence is exhausted at 39 steps — every multiple of 25 from 25 to 975.
 * Stopping there is a deliberate simplification: subdividing further would mean
 * 12.5, and non-integer token names aren't worth the complexity.
 */
function buildStepNameOrder(): number[] {
  const hundreds = Array.from({ length: 9 }, (_, i) => (i + 1) * 100)

  // Both refinement phases share a shape: the two outermost values first, then
  // inward in low/high pairs that straddle the midpoint.
  const refine = (first: number, stride: number): number[] => {
    const order = [first, 1000 - first]
    for (let low = first + stride; low < 500; low += stride) {
      order.push(low, 1000 - low)
    }
    return order
  }

  return [...hundreds, ...refine(50, 100), ...refine(25, 50)]
}

const STEP_NAME_ORDER = buildStepNameOrder()

/** Fewest steps a ramp can hold: two endpoints with nothing between them. */
export const MIN_STEP_COUNT = 2

/** Most steps a ramp can hold, set by where `STEP_NAME_ORDER` runs out. */
export const MAX_STEP_COUNT = STEP_NAME_ORDER.length

/**
 * Names for a ramp of `count` steps, ascending.
 *
 * Growing the ramp adds names without disturbing the ones already there, and
 * shrinking it removes the most recently added — so dropping from 9 steps to 4
 * leaves 100/200/300/400, and the numbers a palette was authored against don't
 * shift under an unrelated resize.
 */
export function defaultStepNames(count: number): string[] {
  const clamped = Math.min(Math.max(count, 0), MAX_STEP_COUNT)
  return STEP_NAME_ORDER.slice(0, clamped)
    .sort((a, b) => a - b)
    .map(String)
}

function ease(t: number, kind: Easing): number {
  switch (kind) {
    case 'ease-in':
      return t * t
    case 'ease-out':
      return 1 - (1 - t) * (1 - t)
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
    default:
      return t
  }
}

/** Interpolate hue the short way around the wheel, so 350 → 10 crosses 0. */
function lerpHue(from: number, to: number, t: number): number {
  const delta = ((to - from) % 360 + 540) % 360 - 180
  return (from + delta * t + 360) % 360
}

/**
 * A copy of a per-channel map without one channel — used to drop a control
 * point, and to clear a released tail. Generic over the value type so it serves
 * both `override` (numbers) and `releasedTail` (flags).
 */
function withoutChannel<T>(
  map: Partial<Record<Channel, T>>,
  channel: Channel,
): Partial<Record<Channel, T>> {
  const next = { ...map }
  delete next[channel]
  return next
}

/**
 * Is this step a control point for this channel?
 *
 * The first step always is — it anchors the curve. The last step is too, unless
 * its channel's tail has been released, in which case it follows the last
 * remaining point above it like any other unpinned step.
 */
export function isControlPoint(ramp: Ramp, index: number, channel: Channel): boolean {
  if (index === 0) return true
  if (index === ramp.steps.length - 1) return !ramp.releasedTail[channel]
  return ramp.steps[index]?.override[channel] !== undefined
}

/** The shape a named easing generates from the endpoints alone. */
function easedChannel(ramp: Ramp, channel: Channel): number[] {
  const { steps, from, to, easing } = ramp
  const divisor = Math.max(steps.length - 1, 1)
  const lerp = channel === 'h' ? lerpHue : (a: number, b: number, t: number) => a + (b - a) * t
  const kind = easing[channel]

  // The quadratic easings add a bump to the *linear* baseline rather than
  // warping `t`, so they don't compose with the monotonic easings above.
  if (isQuadratic(kind)) {
    const { min, max } = CHANNEL_RANGES[channel]
    // The bulge is measured from the straight line's own midpoint, so the peak
    // scales with the headroom this particular pair of endpoints leaves.
    const baselineMid = lerp(from[channel], to[channel], 0.5)
    return steps.map((_, i) => {
      const t = i / divisor
      const value =
        lerp(from[channel], to[channel], t) + parabolicOffset(channel, kind, t, baselineMid)
      // Hue wraps. Lightness and chroma still clamp as a backstop — the headroom
      // scaling keeps them in range, but the endpoints themselves are only
      // clamped elsewhere, so a stored out-of-range endpoint shouldn't escape.
      return channel === 'h' ? ((value % 360) + 360) % 360 : Math.min(Math.max(value, min), max)
    })
  }

  return steps.map((_, i) => lerp(from[channel], to[channel], ease(i / divisor, kind)))
}

/**
 * Resolve one channel across every step.
 *
 * Control points win wherever they exist, whatever the easing. A named easing
 * supplies the shape for everything else, so selecting one both sets the curve
 * mathematically and leaves every step adjustable — nudging one point doesn't
 * discard the rest of the shape.
 *
 * `custom` has no generated shape of its own, so its unpinned steps interpolate
 * linearly between the nearest control points on either side.
 */
function resolveChannel(ramp: Ramp, channel: Channel): number[] {
  const { steps, from, to, easing } = ramp
  const count = steps.length
  const released = ramp.releasedTail[channel] === true
  const lerp = channel === 'h' ? lerpHue : (a: number, b: number, t: number) => a + (b - a) * t

  // The first step anchors the curve even with no explicit override. The last
  // does too, unless its tail is released — then it's just another free step.
  const pinned = steps.map((step, i) => {
    if (i === 0) return from[channel]
    if (i === count - 1 && !released) return to[channel]
    return step.override[channel]
  })

  // A released tail has no generated shape to fall back on past its last point,
  // so it resolves through the interpolation path below even on a named easing.
  if (easing[channel] !== 'custom' && !released) {
    const eased = easedChannel(ramp, channel)
    return pinned.map((value, i) => value ?? eased[i])
  }

  const indices = pinned
    .map((value, i) => (value === undefined ? -1 : i))
    .filter((i) => i >= 0)

  return pinned.map((value, i) => {
    if (value !== undefined) return value

    const after = indices.find((candidate) => candidate > i)
    const before = [...indices].reverse().find((candidate) => candidate < i)!

    // Past the last remaining point — hold its value flat rather than
    // extrapolating, so dragging that point moves the whole tail together.
    if (after === undefined) return pinned[before]!

    // Otherwise interpolate between the nearest points on either side.
    return lerp(pinned[before]!, pinned[after]!, (i - before) / (after - before))
  })
}

/** The curve values before gamut mapping — what the curve editor draws. */
export function rawRamp(ramp: Ramp): Oklch[] {
  const l = resolveChannel(ramp, 'l')
  const c = resolveChannel(ramp, 'c')
  const h = resolveChannel(ramp, 'h')
  return ramp.steps.map((_, i) => ({ l: l[i], c: c[i], h: h[i] }))
}

/**
 * Resolve a ramp into displayable colors. Gamut mapping happens last so the
 * stored values stay stable even when the display gamut changes.
 */
export function resolveRamp(ramp: Ramp, gamut: Gamut): Oklch[] {
  return rawRamp(ramp).map((color) => clampToGamut(color, gamut))
}

/**
 * Ramp ids must be unique across the whole set and stable for React keys, so
 * they can't be derived from the name — renaming a ramp would remount its
 * column, and two ramps could collide on the same slug. A module-level counter
 * sidesteps both.
 */
let nextRampId = 0

export function createRamp(name: string, from: Oklch, to: Oklch, count = 11): Ramp {
  const ramp: Ramp = {
    id: `ramp-${nextRampId++}`,
    name,
    from,
    to,
    easing: { l: 'linear', c: 'linear', h: 'linear' },
    releasedTail: {},
    steps: defaultStepNames(count).map((stepName) => ({
      name: stepName,
      override: {},
    })),
  }

  // Materialize the starting easing, so a new ramp opens with a draggable point
  // on every step rather than only gaining them once a dropdown is touched.
  return (['l', 'c', 'h'] as Channel[]).reduce(
    (next, channel) => applyEasing(next, channel, next.easing[channel]),
    ramp,
  )
}

/**
 * Switch a channel to a named easing, replacing whatever shape it had.
 *
 * The easing sets the curve mathematically and is then materialized as a
 * control point on every step, so the generated shape is immediately available
 * for small adjustments instead of being a black box you have to overwrite.
 * Existing points for the channel are dropped first — the new easing defines
 * the shape outright, so keeping them would fight it.
 *
 * The channel keeps its named easing as a label until a point actually moves;
 * `setControlPoint` is what flips it to `custom`.
 */
export function applyEasing(ramp: Ramp, channel: Channel, easing: Easing): Ramp {
  // A named easing spans both endpoints, so choosing one re-anchors a released
  // tail — otherwise the curve would be eased but still flat at the bottom.
  const rebased: Ramp = {
    ...ramp,
    easing: { ...ramp.easing, [channel]: easing },
    releasedTail: withoutChannel(ramp.releasedTail, channel),
  }

  // `custom` has no generated shape, so there is nothing to lay down; drop the
  // channel's points and let the endpoints anchor whatever comes next.
  if (easing === 'custom') {
    return {
      ...rebased,
      steps: rebased.steps.map((step) => ({
        ...step,
        override: withoutChannel(step.override, channel),
      })),
    }
  }

  // Read the shape off the rebased ramp so it reflects the new easing.
  const shape = easedChannel(rebased, channel)
  return {
    ...rebased,
    steps: rebased.steps.map((step, i) => ({
      ...step,
      override: { ...step.override, [channel]: shape[i] },
    })),
  }
}

/**
 * Pin a channel's value at one step, flipping the channel to `custom`.
 *
 * No shape-capture step is needed: every step is already a control point (see
 * `applyEasing`), so the rest of the curve keeps its values through the switch.
 *
 * Pinning the last step re-anchors a released tail, and writes through to `to`
 * rather than to the step's `override` — that endpoint's value lives on the ramp
 * itself, so an override there would be ignored by `resolveChannel`.
 */
export function setControlPoint(
  ramp: Ramp,
  index: number,
  channel: Channel,
  value: number,
): Ramp {
  const base: Ramp = {
    ...ramp,
    easing: { ...ramp.easing, [channel]: 'custom' },
  }

  if (index === ramp.steps.length - 1) {
    return {
      ...base,
      to: { ...ramp.to, [channel]: value },
      releasedTail: withoutChannel(ramp.releasedTail, channel),
    }
  }

  return {
    ...base,
    steps: ramp.steps.map((step, i) =>
      i === index ? { ...step, override: { ...step.override, [channel]: value } } : step,
    ),
  }
}

/**
 * Drop a channel's control point at one step, letting it follow its neighbours.
 *
 * Interior steps interpolate between the nearest points on either side. The last
 * step instead releases the channel's tail: every step below the last remaining
 * point holds that point's value, so dragging it moves them all at once. The
 * first step can't be removed — it anchors the curve.
 */
export function removeControlPoint(ramp: Ramp, index: number, channel: Channel): Ramp {
  if (index === 0) return ramp

  if (index === ramp.steps.length - 1) {
    return {
      ...ramp,
      easing: { ...ramp.easing, [channel]: 'custom' },
      releasedTail: { ...ramp.releasedTail, [channel]: true },
      // The tail is released by the flag, not by dropping an override — but the
      // last step may still carry one from `applyEasing` materializing a curve,
      // and that would out-rank the flag in `resolveChannel`.
      steps: ramp.steps.map((step, i) =>
        i === index ? { ...step, override: withoutChannel(step.override, channel) } : step,
      ),
    }
  }

  return {
    ...ramp,
    easing: { ...ramp.easing, [channel]: 'custom' },
    steps: ramp.steps.map((step, i) =>
      i === index ? { ...step, override: withoutChannel(step.override, channel) } : step,
    ),
  }
}

/**
 * Make one channel of `target` identical to `source`'s: both endpoints, the
 * easing, a released tail, and every control point. The other two channels are
 * left alone, which is what lets ramps share a lightness curve while keeping
 * their own hue and chroma.
 *
 * Steps are matched by index — step count is global, so every ramp has the same
 * rows in the same order.
 */
export function copyChannel(target: Ramp, source: Ramp, channel: Channel): Ramp {
  return {
    ...target,
    from: { ...target.from, [channel]: source.from[channel] },
    to: { ...target.to, [channel]: source.to[channel] },
    easing: { ...target.easing, [channel]: source.easing[channel] },
    releasedTail: source.releasedTail[channel]
      ? { ...target.releasedTail, [channel]: true }
      : withoutChannel(target.releasedTail, channel),
    steps: target.steps.map((step, i) => {
      const value = source.steps[i]?.override[channel]
      return {
        ...step,
        override:
          value === undefined
            ? withoutChannel(step.override, channel)
            : { ...step.override, [channel]: value },
      }
    }),
  }
}

/**
 * Strip a channel's curve back to its simplest shape, so it's easy to sculpt
 * from scratch.
 *
 * Hue collapses to a single point at the top: only the first step stays a
 * control point and the tail is released, so every step below holds that one
 * value and dragging the point moves the whole column.
 *
 * Lightness and chroma keep their first and last control points and lose
 * everything between them. "Last" means the last point the channel actually
 * has, so a released tail stays released: the curve runs straight from the
 * first point to that one and holds flat below it. The channel goes `custom` so
 * the freed steps interpolate between the two rather than snapping back to a
 * named easing's shape.
 *
 * Step 0 and the last step are never given an `override` here: their values
 * live in `from` and `to`, so there is nothing on them to clear.
 */
export function simplifyChannel(ramp: Ramp, channel: Channel): Ramp {
  const last = ramp.steps.length - 1

  // Steps strictly below `keepUntil` lose their points. Hue keeps only the first
  // point, so every interior step goes (the last is released below); the other
  // channels clear everything short of their last point.
  const keepUntil =
    channel === 'h'
      ? ramp.steps.length
      : ramp.steps.reduce((found, _, i) => (isControlPoint(ramp, i, channel) ? i : found), 0)

  const base: Ramp = {
    ...ramp,
    easing: { ...ramp.easing, [channel]: 'custom' },
    steps: ramp.steps.map((step, i) =>
      i > 0 && i < last && i < keepUntil
        ? { ...step, override: withoutChannel(step.override, channel) }
        : step,
    ),
  }

  return channel === 'h' ? removeControlPoint(base, last, channel) : base
}

/**
 * Resize a ramp, preserving overrides on steps that survive the change.
 *
 * Channels still on a named easing are then re-materialized, both to pin the
 * steps that didn't exist before and because the surviving points were spaced
 * for the old count — regenerating re-spaces them across the new one. A
 * `custom` channel is left alone: its points are hand-placed, so keeping them
 * where they are beats re-spacing them onto a curve the user never chose.
 *
 * A released tail carries over untouched, because releasing one also flips its
 * channel to `custom` — so the re-materializing branch never sees it. Were that
 * coupling broken, `applyEasing` would clear the flag and the tail would snap
 * back to `to` on every resize.
 */
export function setStepCount(ramp: Ramp, count: number): Ramp {
  const names = defaultStepNames(count)

  // Overrides follow the step *name*, not its index. Names are claimed in a
  // fixed order (see `STEP_NAME_ORDER`), so a new step can appear anywhere in the
  // ramp — growing 9→10 inserts 50 at the top — and index-matching would slide
  // every hand-placed point one row along. A `custom` channel never
  // re-materializes below, so that shift would be permanent.
  const byName = new Map(ramp.steps.map((step) => [step.name, step.override]))

  const resized: Ramp = {
    ...ramp,
    steps: names.map((name) => ({
      name,
      override: { ...(byName.get(name) ?? {}) },
    })),
  }

  return (['l', 'c', 'h'] as Channel[]).reduce(
    (next, channel) =>
      next.easing[channel] === 'custom' ? next : applyEasing(next, channel, next.easing[channel]),
    resized,
  )
}

/** Hue offset between a ramp and the sibling `addedRamp` derives from it. */
const SIBLING_HUE_SHIFT = 60

/**
 * Copy a ramp under a new id and name, rotating its hue and scaling its chroma.
 *
 * The whole ramp is copied — endpoints, easings, and every control point — and
 * then hue is rotated and chroma scaled on the endpoints *and* on each pinned
 * point. Touching only the endpoints would leave a hand-shaped curve pointing at
 * the old values, so a `custom` channel would come back unchanged.
 *
 * Scaling chroma multiplies every value by one factor, so the curve keeps its
 * shape and only its height changes.
 */
function deriveRamp(
  source: Ramp,
  name: string,
  { hueShift, chromaScale }: { hueShift: number; chromaScale: number },
): Ramp {
  const rotate = (h: number) => (((h + hueShift) % 360) + 360) % 360
  const scale = (c: number) => Math.min(c * chromaScale, MAX_CHROMA)

  return {
    ...source,
    id: `ramp-${nextRampId++}`,
    name,
    from: { ...source.from, h: rotate(source.from.h), c: scale(source.from.c) },
    to: { ...source.to, h: rotate(source.to.h), c: scale(source.to.c) },
    easing: { ...source.easing },
    releasedTail: { ...source.releasedTail },
    steps: source.steps.map((step) => ({
      name: step.name,
      override: {
        ...step.override,
        ...(step.override.h === undefined ? {} : { h: rotate(step.override.h) }),
        ...(step.override.c === undefined ? {} : { c: scale(step.override.c) }),
      },
    })),
  }
}

/**
 * Build a new ramp as a sibling of an existing one: same lightness and chroma
 * shape, hue rotated so it reads as a distinct but related color.
 */
export function addedRamp(source: Ramp, name: string): Ramp {
  return deriveRamp(source, name, { hueShift: SIBLING_HUE_SHIFT, chromaScale: 1 })
}

/**
 * Set all three channels of one step at once.
 *
 * Interior steps pin each channel through `setControlPoint` rather than writing
 * `override` directly: a channel still on a named easing is generated from the
 * endpoints and ignores overrides entirely, so a direct write would be silently
 * discarded. Folding over the channels flips each to `custom` and freezes the
 * existing shape, exactly as dragging the curve does. The first step is the
 * curve's anchor, so it just moves `from`.
 */
export function pinStepColor(ramp: Ramp, index: number, color: Oklch): Ramp {
  if (index === 0) return { ...ramp, from: { ...color } }
  // Includes the last step: `setControlPoint` writes through to `to` and
  // re-anchors a released tail, which a direct `to` assignment would skip.
  return (['l', 'c', 'h'] as Channel[]).reduce(
    (next, channel) => setControlPoint(next, index, channel, color[channel]),
    ramp,
  )
}

/** The step whose lightness is nearest to `lightness` — where a color most naturally sits. */
export function closestStepIndex(ramp: Ramp, lightness: number): number {
  return rawRamp(ramp).reduce(
    (best, color, i, all) =>
      Math.abs(color.l - lightness) < Math.abs(all[best].l - lightness) ? i : best,
    0,
  )
}

/**
 * A chroma below this is treated as grey: its hue is noise, and a source ramp
 * this flat has no chroma shape worth scaling.
 */
const ACHROMATIC_CHROMA = 0.005

/**
 * Build a new ramp from a color, with that color exactly on step `index`.
 *
 * It starts from `source`'s lightness and chroma shape — so the new ramp feels
 * like a sibling — then rotates the hue so the ramp passes through the color's
 * hue, and scales chroma so the curve meets the color's chroma at that step.
 * Pinning the step afterwards only has to correct what's left over, which keeps
 * the curve from kinking at the pinned step.
 *
 * A grey color (or a grey source, whose chroma can't be scaled up from nothing)
 * skips the part that would be meaningless: grey keeps the source hue and
 * scales chroma to zero, a grey source keeps its chroma and relies on the pin.
 *
 * `keepLightness` leaves the step at the source's lightness instead of the
 * color's. While lightness is linked across ramps the new ramp has to share the
 * source's curve exactly; a pinned point would be copied onto every ramp on the
 * next edit.
 */
export function seededRamp(
  source: Ramp,
  name: string,
  color: Oklch,
  index: number,
  { keepLightness = false }: { keepLightness?: boolean } = {},
): Ramp {
  const at = rawRamp(source)[index]
  const chromatic = color.c >= ACHROMATIC_CHROMA && Number.isFinite(color.h)

  const derived = deriveRamp(source, name, {
    hueShift: chromatic ? color.h - at.h : 0,
    chromaScale: at.c >= ACHROMATIC_CHROMA ? color.c / at.c : 1,
  })

  return pinStepColor(derived, index, {
    l: keepLightness ? at.l : color.l,
    c: color.c,
    h: chromatic ? color.h : at.h,
  })
}

/**
 * Editable range per channel, at the widest gamut we support.
 *
 * Chroma's ceiling is a property of the gamut, not of OKLCH — prefer
 * `channelRange(channel, gamut)` so the axis matches the gamut in play.
 */
export const CHANNEL_RANGES: Record<Channel, { min: number; max: number }> = {
  l: { min: 0, max: 1 },
  c: { min: 0, max: MAX_CHROMA },
  h: { min: 0, max: 360 },
}

/**
 * Editable range for a channel within a specific gamut.
 *
 * Only chroma varies: scaling its axis to the active gamut spends the full
 * slider and curve height on colors that gamut can actually show, instead of
 * on a dead zone past its limit.
 */
export function channelRange(
  channel: Channel,
  gamut: Gamut,
): { min: number; max: number } {
  if (channel !== 'c') return CHANNEL_RANGES[channel]
  return { min: 0, max: GAMUT_MAX_CHROMA[gamut] }
}

/**
 * Menu labels. The easing *values* stay machine-ish because they're persisted in
 * the model, but "quadratic-peak" is opaque in a dropdown — the label says what
 * the curve does.
 */
export const EASING_LABELS: Record<Easing, string> = {
  linear: 'linear',
  'ease-in': 'ease-in',
  'ease-out': 'ease-out',
  'ease-in-out': 'ease-in-out',
  'quadratic-peak': 'parabola (peak)',
  'quadratic-trough': 'parabola (trough)',
  custom: 'custom',
}

export const CHANNEL_LABELS: Record<Channel, string> = {
  l: 'Lightness',
  c: 'Chroma',
  h: 'Hue',
}

/** Human-facing value: lightness and chroma read better scaled up. */
export function displayValue(channel: Channel, value: number): string {
  if (channel === 'l') return (value * 100).toFixed(1)
  if (channel === 'c') return value.toFixed(3)
  return value.toFixed(1)
}
