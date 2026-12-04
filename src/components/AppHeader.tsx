import {
  Button,
  Heading,
  NumberInput,
  SegmentedControl,
  Stack,
} from "@careylin/crystals";
import { Plus, Upload } from "lucide-react";
import type { Gamut, Oklch } from "../color/oklch";
import type { Ramp } from "../color/ramp";
import { MAX_STEP_COUNT, MIN_STEP_COUNT } from "../color/ramp";
import { AddFromColor } from "./AddFromColor";

interface AppHeaderProps {
  /** Step count is global: every ramp shares one scale. */
  stepCount: number;
  stepNames: string[];
  /** The ramp a color-seeded ramp is shaped from. */
  activeRamp: Ramp;
  lightnessLinked: boolean;
  gamut: Gamut;
  onStepCountChange: (count: number) => void;
  onGamutChange: (gamut: Gamut) => void;
  onAddRamp: () => void;
  onAddRampFromColor: (color: Oklch, index: number) => void;
  onOpenExport: () => void;
}

const GAMUT_OPTIONS: { value: Gamut; label: string }[] = [
  { value: "srgb", label: "sRGB" },
  { value: "p3", label: "P3" },
  { value: "rec2020", label: "Rec. 2020" },
];

/**
 * The step-count field. Resizing rebuilds every ramp, so `commitOnBlur` holds
 * typing back until blur or Enter — "2" on the way to "20" must not resize the
 * palette to 2 steps first.
 */
function StepCountInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (count: number) => void;
}) {
  return (
    <NumberInput
      label="Steps"
      labelPosition="left"
      size="sm"
      stepper="inline"
      commitOnBlur
      // Bounds come from the model: the ceiling is where the step-name sequence
      // runs out of multiples of 25, not an arbitrary UI limit.
      min={MIN_STEP_COUNT}
      max={MAX_STEP_COUNT}
      step={1}
      value={value}
      onChange={(event) => {
        const text = event.target.value.trim();
        // Integers only. A number input reports an unparsable entry as "", and
        // `Number("")` is 0, which would snap the count to the minimum.
        if (!/^-?\d+$/.test(text)) return;
        onChange(
          Math.min(Math.max(Number(text), MIN_STEP_COUNT), MAX_STEP_COUNT),
        );
      }}
    />
  );
}

/**
 * The app's global toolbar: the title plus settings that apply to the whole set
 * of ramps. Anything scoped to a single ramp — its name, its per-channel
 * easings — lives on the ramp column or in the sidebar instead, so this stays
 * global.
 *
 * The controls split into two groups: the ones that *build* the palette (step
 * count, add ramp) lead, and the ones that concern its *output* (display gamut,
 * export) trail. The title sits with the leading group as the first item.
 */
export function AppHeader({
  stepCount,
  stepNames,
  activeRamp,
  lightnessLinked,
  gamut,
  onStepCountChange,
  onGamutChange,
  onAddRamp,
  onAddRampFromColor,
  onOpenExport,
}: AppHeaderProps) {
  return (
    <Stack
      className="app-toolbar"
      direction="row"
      justify="between"
      align="center"
      wrap
      gap={200}
    >
      <Stack direction="row" align="start" wrap gap={300}>
        <Heading as="h1" size={500}>
          Iris ✽
        </Heading>
        <Stack direction="row" align="center" wrap gap={100}>
          <StepCountInput value={stepCount} onChange={onStepCountChange} />
          <Button size="sm" onClick={onAddRamp}>
            <Plus />
            Add ramp
          </Button>
          <AddFromColor
            ramp={activeRamp}
            stepNames={stepNames}
            lightnessLinked={lightnessLinked}
            onAdd={onAddRampFromColor}
          />
        </Stack>
      </Stack>

      <Stack direction="row" align="center" wrap gap={150}>
        <SegmentedControl
          aria-label="Gamut"
          size="sm"
          options={GAMUT_OPTIONS}
          value={gamut}
          onChange={onGamutChange}
        />
        {/* Acts on the whole palette, so it belongs with the global settings. */}
        <Button variant="primary" size="sm" onClick={onOpenExport}>
          <Upload />
          Export / Import
        </Button>
      </Stack>
    </Stack>
  );
}
