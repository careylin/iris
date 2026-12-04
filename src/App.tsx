import { useState } from 'react'
import {
  Card,
  ColorPicker,
  PageLayout,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutPane,
  Stack,
} from '@careylin/crystals'
import type { Channel, Easing, Ramp } from './color/ramp'
import {
  addedRamp,
  applyEasing,
  copyChannel,
  createRamp,
  isControlPoint,
  pinStepColor,
  rawRamp,
  removeControlPoint,
  resolveRamp,
  seededRamp,
  setControlPoint,
  setStepCount,
  simplifyChannel,
} from './color/ramp'
import type { Gamut, Oklch } from './color/oklch'
import { CurveEditor } from './components/CurveEditor'
import { SwatchColumn } from './components/SwatchColumn'
import { AppHeader } from './components/AppHeader'
import { EasingControls } from './components/EasingControls'
import { ExportDialog } from './components/ExportDialog'
import './App.css'

const CHANNELS: Channel[] = ['h', 'c', 'l']

const INITIAL_RAMPS = [
  createRamp('Green', { l: 0.975, c: 0.025, h: 142 }, { l: 0.2, c: 0.055, h: 142 }),
]

/**
 * Which step is being edited, and which ramp it belongs to.
 *
 * The ramp id — not its index — is what's stored, so deleting or reordering a
 * ramp can't silently repoint the selection at a different one.
 */
interface Selection {
  rampId: string
  index: number
}

function App() {
  const [ramps, setRamps] = useState<Ramp[]>(INITIAL_RAMPS)
  const [gamut, setGamut] = useState<Gamut>('srgb')
  const [selected, setSelected] = useState<Selection | null>({
    rampId: INITIAL_RAMPS[0].id,
    index: 5,
  })
  const [exportOpen, setExportOpen] = useState(false)
  /** While on, every ramp shares one lightness curve; see `toggleLightnessLink`. */
  const [lightnessLinked, setLightnessLinked] = useState(false)

  // Step count is a global setting, so every ramp shares one scale.
  const stepCount = ramps[0].steps.length
  const stepNames = ramps[0].steps.map((step) => step.name)

  /**
   * The ramp the curves and sidebar act on. Selection always names a live ramp
   * (deleting one re-points it), but fall back to the first ramp so a null
   * selection still leaves a ramp to shape rather than blanking the curves.
   */
  const activeRamp = ramps.find((ramp) => ramp.id === selected?.rampId) ?? ramps[0]
  const activeRaw = rawRamp(activeRamp)
  const activeColors = resolveRamp(activeRamp, gamut)

  /**
   * Apply a transform to one ramp, leaving the others untouched — except that
   * while lightness is linked, whatever the edited ramp's lightness ends up as is
   * copied onto every other ramp. Syncing after *any* edit, rather than only
   * lightness ones, is harmless: the ramps already agree on it, so the copy is a
   * no-op unless lightness actually changed.
   */
  const updateRamp = (rampId: string, transform: (ramp: Ramp) => Ramp) => {
    setRamps((current) => {
      const next = current.map((ramp) => (ramp.id === rampId ? transform(ramp) : ramp))
      if (!lightnessLinked) return next

      const edited = next.find((ramp) => ramp.id === rampId)
      if (!edited) return next
      return next.map((ramp) => (ramp === edited ? ramp : copyChannel(ramp, edited, 'l')))
    })
  }

  /**
   * Linking pegs every ramp's lightness to the selected ramp's, so the others
   * jump to match it; from then on an edit to any ramp's lightness moves them
   * all. Unlinking just stops the syncing — each ramp keeps the lightness it has
   * and can be shaped on its own again.
   */
  const toggleLightnessLink = () => {
    if (!lightnessLinked) {
      setRamps((current) => {
        const source = current.find((ramp) => ramp.id === activeRamp.id)
        if (!source) return current
        return current.map((ramp) => (ramp === source ? ramp : copyChannel(ramp, source, 'l')))
      })
    }
    setLightnessLinked(!lightnessLinked)
  }

  /**
   * Editing the first or last row moves that ramp endpoint, so the whole curve
   * follows. Interior rows become control points — otherwise dragging an end
   * point would kink the ramp against an endpoint it no longer matches.
   */
  const setOverride = (rampId: string, index: number, channel: Channel, value: number) => {
    updateRamp(rampId, (current) => {
      if (index === 0) {
        return { ...current, from: { ...current.from, [channel]: value } }
      }
      // The last row goes through `setControlPoint` too, not straight to `to`:
      // it writes through to the endpoint *and* re-anchors a released tail, so
      // dragging that handle back brings the end point with it.
      return setControlPoint(current, index, channel, value)
    })
  }

  /**
   * Set all three channels of one step at once — the picker's sliders and its
   * CSS/hex fields both land here.
   *
   * Interior steps pin each channel through `setControlPoint` rather than
   * writing `override` directly: a channel still on a named easing is generated
   * from the endpoints and ignores overrides entirely, so a direct write would
   * be silently discarded. Folding over the channels flips each to `custom` and
   * freezes the existing shape, exactly as dragging the curve does.
   */
  const setStepColor = (rampId: string, index: number, color: Oklch) => {
    updateRamp(rampId, (current) => pinStepColor(current, index, color))
  }

  /**
   * Hand a step back to the curve. For the last step that means releasing all
   * three channels' tails — clearing its `override` would be a no-op, since its
   * values live in `to` rather than on the step.
   */
  const resetStep = (rampId: string, index: number) => {
    updateRamp(rampId, (current) => {
      if (index === current.steps.length - 1) {
        return CHANNELS.reduce(
          (next, channel) => removeControlPoint(next, index, channel),
          current,
        )
      }
      return {
        ...current,
        steps: current.steps.map((step, i) => (i === index ? { ...step, override: {} } : step)),
      }
    })
  }

  /** Step count is global, so resizing one ramp resizes all of them. */
  const changeStepCount = (count: number) => {
    setRamps((current) => current.map((ramp) => setStepCount(ramp, count)))
    setSelected((current) =>
      current === null ? null : { ...current, index: Math.min(current.index, count - 1) },
    )
  }

  /**
   * Add a sibling of the active ramp — same lightness and chroma shape, hue
   * rotated — and select the new ramp's matching step so the sidebar and curves
   * follow the ramp that was just created.
   */
  const addRamp = () => {
    const sibling = addedRamp(activeRamp, `Ramp ${ramps.length + 1}`)
    setRamps((current) => [...current, sibling])
    setSelected((current) => ({ rampId: sibling.id, index: current?.index ?? 0 }))
  }

  /**
   * Add a ramp built around a pasted color, with that color on the chosen step,
   * and select the step so the picker opens on it. Shaped from the active ramp,
   * like `addRamp`. While lightness is linked the color can't bring its own
   * (see `seededRamp`), so the step keeps the shared curve's lightness.
   */
  const addRampFromColor = (color: Oklch, index: number) => {
    const seeded = seededRamp(activeRamp, `Ramp ${ramps.length + 1}`, color, index, {
      keepLightness: lightnessLinked,
    })
    setRamps((current) => [...current, seeded])
    setSelected({ rampId: seeded.id, index })
  }

  /**
   * Delete a ramp, keeping at least one. If the selection pointed into the
   * deleted ramp it moves to a neighbour at the same step rather than clearing,
   * so the sidebar doesn't empty out from under a delete click.
   */
  const removeRamp = (rampId: string) => {
    if (ramps.length <= 1) return

    const index = ramps.findIndex((ramp) => ramp.id === rampId)
    const fallback = ramps[index + 1] ?? ramps[index - 1]

    setRamps((current) => current.filter((ramp) => ramp.id !== rampId))
    setSelected((current) =>
      current?.rampId === rampId ? { rampId: fallback.id, index: current.index } : current,
    )
  }

  /**
   * Replace the palette with an imported one.
   *
   * Step count is a global setting but a file can hold ramps of differing
   * lengths, so the longest wins and shorter ramps are resized up to match —
   * padding rather than truncating, so no imported color is silently dropped.
   * Selection moves to the first imported ramp, since the old ids are gone.
   */
  const importPalette = (imported: Ramp[]) => {
    const longest = Math.max(...imported.map((ramp) => ramp.steps.length))
    const normalized = imported.map((ramp) =>
      ramp.steps.length === longest ? ramp : setStepCount(ramp, longest),
    )

    setRamps(normalized)
    // An imported palette brings its own lightness, which needn't agree across ramps.
    setLightnessLinked(false)
    setSelected({ rampId: normalized[0].id, index: 0 })
  }

  /**
   * The first step *is* the curve's anchor, so there's nothing to reset it back
   * to. Every other step — the last included — can be reset.
   */
  const isAnchor = selected?.index === 0

  return (
    <PageLayout variant="app-shell" className="app-shell">
      {/* The title lives in the toolbar, so there's no separate header block. */}
      <PageLayoutHeader padded className="app-header">
        <AppHeader
          stepCount={stepCount}
          stepNames={stepNames}
          activeRamp={activeRamp}
          lightnessLinked={lightnessLinked}
          gamut={gamut}
          onStepCountChange={changeStepCount}
          onGamutChange={setGamut}
          onAddRamp={addRamp}
          onAddRampFromColor={addRampFromColor}
          onOpenExport={() => setExportOpen(true)}
        />
      </PageLayoutHeader>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        ramps={ramps}
        gamut={gamut}
        onImport={importPalette}
      />

      <PageLayoutContent className="app-content">
        <div className="workspace">
          <div className="ramp-columns">
            {ramps.map((ramp) => (
              <SwatchColumn
                key={ramp.id}
                name={ramp.name}
                colors={resolveRamp(ramp, gamut)}
                rawColors={rawRamp(ramp)}
                stepNames={stepNames}
                gamut={gamut}
                selectedIndex={selected?.rampId === ramp.id ? selected.index : null}
                isActive={ramp.id === activeRamp.id}
                onSelect={(index) => setSelected({ rampId: ramp.id, index })}
                onNameChange={(name) => updateRamp(ramp.id, (current) => ({ ...current, name }))}
                // Withheld at one ramp: the set is never allowed to be empty.
                onRemove={ramps.length > 1 ? () => removeRamp(ramp.id) : undefined}
              />
            ))}
          </div>

          <div className="curves">
            {CHANNELS.map((channel) => (
              <CurveEditor
                key={channel}
                channel={channel}
                values={activeRaw.map((color) => color[channel])}
                colors={activeColors}
                gamut={gamut}
                stepNames={stepNames}
                selectedIndex={selected?.rampId === activeRamp.id ? selected.index : null}
                controlPoints={activeRaw.map((_, i) => isControlPoint(activeRamp, i, channel))}
                onSelect={(index) => setSelected({ rampId: activeRamp.id, index })}
                onChange={(index, value) => setOverride(activeRamp.id, index, channel, value)}
                onRemovePoint={(index) =>
                  updateRamp(activeRamp.id, (current) =>
                    removeControlPoint(current, index, channel),
                  )
                }
                // Promote an interpolated step back to a control point at its
                // current value, so it can be dragged from where it already sits.
                onAddPoint={(index) =>
                  updateRamp(activeRamp.id, (current) =>
                    setControlPoint(current, index, channel, rawRamp(current)[index][channel]),
                  )
                }
                linked={channel === 'l' ? lightnessLinked : undefined}
                onLinkToggle={channel === 'l' ? toggleLightnessLink : undefined}
                onSimplify={() =>
                  updateRamp(activeRamp.id, (current) => simplifyChannel(current, channel))
                }
              />
            ))}
          </div>
        </div>
      </PageLayoutContent>

      <PageLayoutPane position="end" width="md" sticky padded>
        {/* Vertical spacing lives on the Stack, not the pane: a sticky pane caps its
            own height at the viewport, and padding on it would push past that. */}
        <Stack gap={200} className="app-pane-body">
          <EasingControls
            ramp={activeRamp}
            onEasingChange={(channel, easing: Easing) =>
              updateRamp(activeRamp.id, (current) => applyEasing(current, channel, easing))
            }
          />

          {selected !== null && (
            <Card>
              <ColorPicker
                title={`${activeRamp.name} ${stepNames[selected.index]}`}
                color={activeRaw[selected.index]}
                size='sm'
                gamut={gamut}
                editKey={`${selected.rampId}-${selected.index}`}
                onChange={(color) => setStepColor(activeRamp.id, selected.index, color)}
                onReset={isAnchor ? undefined : () => resetStep(activeRamp.id, selected.index)}
                resetLabel="Reset to curve"
              />
            </Card>
          )}
        </Stack>
      </PageLayoutPane>
    </PageLayout>
  )
}

export default App
