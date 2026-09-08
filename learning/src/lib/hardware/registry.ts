import type { ComponentType } from "react";

import ComputerAbstractionStackContent, {
  metadata as ComputerAbstractionStackMetadata,
} from "../../../content/hardware/01-computer-abstraction-stack.mdx";
import CpuMicroarchitectureContent, {
  metadata as CpuMicroarchitectureMetadata,
} from "../../../content/hardware/02-cpu-microarchitecture.mdx";
import MemoryDramHierarchyContent, {
  metadata as MemoryDramHierarchyMetadata,
} from "../../../content/hardware/03-memory-dram-hierarchy.mdx";
import StorageSsdHddContent, {
  metadata as StorageSsdHddMetadata,
} from "../../../content/hardware/04-storage-ssd-hdd.mdx";
import MotherboardChipsetBusContent, {
  metadata as MotherboardChipsetBusMetadata,
} from "../../../content/hardware/05-motherboard-chipset-bus.mdx";
import GpuGraphicsPipelineContent, {
  metadata as GpuGraphicsPipelineMetadata,
} from "../../../content/hardware/06-gpu-graphics-pipeline.mdx";
import PowerSupplyElectricityContent, {
  metadata as PowerSupplyElectricityMetadata,
} from "../../../content/hardware/07-power-supply-electricity.mdx";
import CoolingThermalsAcousticsContent, {
  metadata as CoolingThermalsAcousticsMetadata,
} from "../../../content/hardware/08-cooling-thermals-acoustics.mdx";
import MonitorPanelColorContent, {
  metadata as MonitorPanelColorMetadata,
} from "../../../content/hardware/09-monitor-panel-color.mdx";
import MonitorMotionConnectivityContent, {
  metadata as MonitorMotionConnectivityMetadata,
} from "../../../content/hardware/10-monitor-motion-connectivity.mdx";
import AudioSignalChainContent, {
  metadata as AudioSignalChainMetadata,
} from "../../../content/hardware/11-audio-signal-chain.mdx";
import AudioTransducersRoomContent, {
  metadata as AudioTransducersRoomMetadata,
} from "../../../content/hardware/12-audio-transducers-room.mdx";
import PeripheralsInterfacesContent, {
  metadata as PeripheralsInterfacesMetadata,
} from "../../../content/hardware/13-peripherals-interfaces.mdx";
import BuildDiagnoseMaintainContent, {
  metadata as BuildDiagnoseMaintainMetadata,
} from "../../../content/hardware/14-build-diagnose-maintain.mdx";

import { hardwareGlossaryEntries } from "./glossary";
import { hardwareUnitMetaSchema, type HardwareUnitMeta } from "./schemas";
import {
  validateHardwareGlossaryCoverage,
  validateHardwareUnits,
} from "./validation";

type RawHardwareUnit = { Content: ComponentType; metadata: unknown };

const rawUnits: RawHardwareUnit[] = [
  {
    Content: ComputerAbstractionStackContent,
    metadata: ComputerAbstractionStackMetadata,
  },
  {
    Content: CpuMicroarchitectureContent,
    metadata: CpuMicroarchitectureMetadata,
  },
  {
    Content: MemoryDramHierarchyContent,
    metadata: MemoryDramHierarchyMetadata,
  },
  { Content: StorageSsdHddContent, metadata: StorageSsdHddMetadata },
  {
    Content: MotherboardChipsetBusContent,
    metadata: MotherboardChipsetBusMetadata,
  },
  {
    Content: GpuGraphicsPipelineContent,
    metadata: GpuGraphicsPipelineMetadata,
  },
  {
    Content: PowerSupplyElectricityContent,
    metadata: PowerSupplyElectricityMetadata,
  },
  {
    Content: CoolingThermalsAcousticsContent,
    metadata: CoolingThermalsAcousticsMetadata,
  },
  { Content: MonitorPanelColorContent, metadata: MonitorPanelColorMetadata },
  {
    Content: MonitorMotionConnectivityContent,
    metadata: MonitorMotionConnectivityMetadata,
  },
  { Content: AudioSignalChainContent, metadata: AudioSignalChainMetadata },
  {
    Content: AudioTransducersRoomContent,
    metadata: AudioTransducersRoomMetadata,
  },
  {
    Content: PeripheralsInterfacesContent,
    metadata: PeripheralsInterfacesMetadata,
  },
  {
    Content: BuildDiagnoseMaintainContent,
    metadata: BuildDiagnoseMaintainMetadata,
  },
];

const knownGlossaryIds = new Set(
  hardwareGlossaryEntries.map((entry) => entry.id),
);

const validated = validateHardwareUnits(rawUnits, knownGlossaryIds);
validateHardwareGlossaryCoverage(hardwareGlossaryEntries, validated);

const contentById = new Map(
  rawUnits.map((unit) => [
    hardwareUnitMetaSchema.parse(unit.metadata).id,
    unit.Content,
  ]),
);

export type HardwareUnitRecord = {
  metadata: HardwareUnitMeta;
  Content: ComponentType;
};

export const hardwareUnits: readonly HardwareUnitRecord[] = validated.map(
  (unit) => ({
    metadata: unit.metadata,
    Content: contentById.get(unit.metadata.id)!,
  }),
);

const unitBySlug = new Map(
  hardwareUnits.map((unit) => [unit.metadata.slug, unit]),
);
const unitById = new Map(hardwareUnits.map((unit) => [unit.metadata.id, unit]));

export function getHardwareUnitBySlug(slug: string) {
  return unitBySlug.get(slug);
}

export function getHardwareUnitById(id: string) {
  return unitById.get(id);
}

export function getAdjacentHardwareUnits(unitId: string) {
  const index = hardwareUnits.findIndex((unit) => unit.metadata.id === unitId);
  return {
    previous: index > 0 ? hardwareUnits[index - 1] : undefined,
    next:
      index >= 0 && index < hardwareUnits.length - 1
        ? hardwareUnits[index + 1]
        : undefined,
  };
}

/** 단원 상세에서 이 단원이 책임지는 용어만 골라 보여 줄 때 사용한다. */
export function getHardwareGlossaryForUnit(unitId: string) {
  const unit = unitById.get(unitId);
  if (!unit) return [];

  const claimed = new Set(unit.metadata.glossaryIds);
  return hardwareGlossaryEntries.filter((entry) => claimed.has(entry.id));
}

export const hardwareStats = {
  units: hardwareUnits.length,
  terms: hardwareGlossaryEntries.length,
  estimatedMinutes: hardwareUnits.reduce(
    (total, unit) => total + unit.metadata.estimatedMinutes,
    0,
  ),
};
