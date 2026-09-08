import { hardwareUnitMetaSchema, type HardwareUnitMeta } from "./schemas";

export type RawHardwareUnit = { metadata: unknown };

export type HardwareGlossaryLike = {
  readonly id: string;
  readonly related: readonly string[];
};

/**
 * 단원 목록을 order 순으로 정렬해 돌려준다.
 * 선행 단원이 뒤에 오거나 용어집에 없는 용어를 선언하면 빌드 시점에 실패시킨다.
 */
export function validateHardwareUnits(
  entries: readonly RawHardwareUnit[],
  knownGlossaryIds?: ReadonlySet<string>,
) {
  const parsed = entries.map((entry) => ({
    metadata: hardwareUnitMetaSchema.parse(entry.metadata),
  }));

  const ids = new Set<string>();
  const slugs = new Set<string>();
  const orders = new Set<number>();

  for (const entry of parsed) {
    if (ids.has(entry.metadata.id)) {
      throw new Error(`중복 hardware unit id: ${entry.metadata.id}`);
    }
    if (slugs.has(entry.metadata.slug)) {
      throw new Error(`중복 hardware unit slug: ${entry.metadata.slug}`);
    }
    if (orders.has(entry.metadata.order)) {
      throw new Error(`중복 hardware unit order: ${entry.metadata.order}`);
    }
    ids.add(entry.metadata.id);
    slugs.add(entry.metadata.slug);
    orders.add(entry.metadata.order);
  }

  const sorted = parsed.toSorted((a, b) => a.metadata.order - b.metadata.order);
  for (const [index, entry] of sorted.entries()) {
    if (entry.metadata.order !== index + 1) {
      throw new Error(
        `hardware unit order는 1부터 연속이어야 합니다. ${entry.metadata.id}: ${entry.metadata.order}`,
      );
    }
  }

  const orderById = new Map(
    sorted.map((entry) => [entry.metadata.id, entry.metadata.order]),
  );

  for (const entry of sorted) {
    for (const prerequisite of entry.metadata.prerequisites) {
      const prerequisiteOrder = orderById.get(prerequisite);
      if (prerequisiteOrder === undefined) {
        throw new Error(
          `${entry.metadata.id}의 선행 단원 ${prerequisite}가 존재하지 않습니다.`,
        );
      }
      if (prerequisiteOrder >= entry.metadata.order) {
        throw new Error(
          `${entry.metadata.id}의 선행 단원 ${prerequisite}는 더 앞 order여야 합니다.`,
        );
      }
    }

    if (!knownGlossaryIds) continue;
    for (const glossaryId of entry.metadata.glossaryIds) {
      if (!knownGlossaryIds.has(glossaryId)) {
        throw new Error(
          `${entry.metadata.id}의 용어 ${glossaryId}가 하드웨어 용어집에 없습니다.`,
        );
      }
    }
  }

  return sorted;
}

/**
 * 용어집이 단원과 끊어지지 않게 한다.
 * 어느 단원도 책임지지 않는 용어는 학습 경로 없이 떠 있는 항목이므로 실패시킨다.
 */
export function validateHardwareGlossaryCoverage(
  entries: readonly HardwareGlossaryLike[],
  units: readonly { metadata: HardwareUnitMeta }[],
) {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.id)) {
      throw new Error(`중복 hardware 용어 id: ${entry.id}`);
    }
    ids.add(entry.id);
  }

  for (const entry of entries) {
    for (const relatedId of entry.related) {
      if (!ids.has(relatedId)) {
        throw new Error(
          `${entry.id}의 연결 용어 ${relatedId}가 용어집에 없습니다.`,
        );
      }
      if (relatedId === entry.id) {
        throw new Error(`${entry.id}가 자기 자신을 연결 용어로 참조합니다.`);
      }
    }
  }

  const claimed = new Set(units.flatMap((unit) => unit.metadata.glossaryIds));
  const orphans = [...ids].filter((id) => !claimed.has(id));
  if (orphans.length) {
    throw new Error(
      `어느 단원에도 연결되지 않은 하드웨어 용어가 있습니다: ${orphans.join(", ")}`,
    );
  }

  return entries;
}
