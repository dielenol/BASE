"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FgoEquipTrainingEditor, FgoServantTrainingEditor } from "./training";
import type {
  FgoAccountData,
  FgoCatalog,
  FgoEntity,
  FgoLevels,
  FgoOwnedServant,
} from "@/modules/fgo/types";
import {
  FgoEmpty,
  FgoImage,
  FgoNumber,
  FgoSearch,
  FgoSelect,
  useFgoConfirm,
} from "./primitives";

function LevelSelect({
  label,
  value,
  max,
  min = 1,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  max: number;
  min?: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">
      <span>{label}</span>
      <FgoSelect
        label={label}
        value={String(value)}
        onChange={(next) => onChange(Number(next))}
        disabled={disabled}
        options={Array.from({ length: max - min + 1 }, (_, index) => ({
          value: String(index + min),
          label:
            index + min === 0 && label.includes("어펜드")
              ? "미해방"
              : String(index + min),
        }))}
      />
    </label>
  );
}
function ProgressEditor({
  name,
  value,
  minimum,
  onChange,
  disabled,
}: {
  name: string;
  value: FgoLevels;
  minimum?: FgoLevels;
  onChange: (value: FgoLevels) => void;
  disabled: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-muted/35 p-3">
      <h4 className="mb-3 text-sm font-medium">{name}</h4>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <LevelSelect
          label={`${name} 영기재림`}
          value={value.ascension}
          min={minimum?.ascension ?? 0}
          max={4}
          onChange={(ascension) => onChange({ ...value, ascension })}
          disabled={disabled}
        />
        {value.skills.map((level, index) => (
          <LevelSelect
            key={index}
            label={`${name} 스킬 ${index + 1}`}
            min={minimum?.skills[index] ?? 1}
            value={level}
            max={10}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...value,
                skills: value.skills.map((old, slot) =>
                  slot === index ? next : old,
                ),
              })
            }
          />
        ))}
      </div>
      <p className="mt-4 mb-2 text-xs text-muted-foreground">
        어펜드 스킬 · 0은 미해방
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {value.appendSkills.map((level, index) => (
          <LevelSelect
            key={index}
            label={`${name} 어펜드 ${index + 1}`}
            value={level}
            min={minimum?.appendSkills[index] ?? 0}
            max={10}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...value,
                appendSkills: value.appendSkills.map((old, slot) =>
                  slot === index ? next : old,
                ),
              })
            }
          />
        ))}
      </div>
    </div>
  );
}
export function FgoOwnedPanel({
  catalog,
  data,
  disabled,
  onChange,
  onDetail,
}: {
  catalog: FgoCatalog;
  data: FgoAccountData;
  disabled: boolean;
  onChange: (data: FgoAccountData) => void;
  onDetail: (entity: FgoEntity) => void;
}) {
  const [search, setSearch] = useState("");
  const { ask, confirmation } = useFgoConfirm();
  const [editing, setEditing] = useState<number | null>(null);
  const entities = new Map(
    [...catalog.servants, ...catalog.equips].map((entity) => [
      entity.id,
      entity,
    ]),
  );
  const matches = (id: number) =>
    !search ||
    (entities.get(id)?.name ?? String(id))
      .toLowerCase()
      .includes(search.toLowerCase());
  const update = (next: FgoOwnedServant) =>
    onChange({
      ...data,
      servants: data.servants.map((item) =>
        item.id === next.id ? next : item,
      ),
    });
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">내 칼데아</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          현재 육성과 목표를 기록하면 필요한 재료를 함께 계산해요.
        </p>
      </div>
      <FgoSearch
        placeholder="보유 서번트·예장 검색"
        value={search}
        onChange={setSearch}
      />
      {!data.servants.length && !data.equips.length && (
        <FgoEmpty
          title="첫 번째 영령을 맞이하세요"
          description="도감에서 보유한 서번트나 개념예장을 등록할 수 있어요."
        />
      )}
      <div className="space-y-3">
        {data.servants
          .filter((item) => matches(item.id))
          .map((owned) => {
            const entity = entities.get(owned.id);
            return (
              <article
                key={owned.id}
                className="min-w-0 rounded-2xl border bg-card p-3 sm:p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {entity && (
                    <Button
                      size="content"
                      variant="ghost"
                      className="shrink-0 p-0"
                      onClick={() => onDetail(entity)}
                      aria-label={`${entity.name} 상세 보기`}
                    >
                      <FgoImage
                        retry={false}
                        src={entity.face}
                        alt={entity.name}
                        className="h-20 w-16 rounded-lg"
                      />
                    </Button>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      {entity?.className ?? "서번트"}
                    </p>
                    <h3 className="mt-1 break-words font-semibold">
                      {entity?.name ?? `서번트 #${owned.id}`}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Lv. {owned.level} · 보구 {owned.npLevel} · 재림{" "}
                      {owned.current.ascension} → {owned.target.ascension}
                    </p>
                  </div>
                  <Button
                    size="content"
                    variant="outline"
                    className="text-xs"
                    onClick={() =>
                      setEditing(editing === owned.id ? null : owned.id)
                    }
                  >
                    {editing === owned.id ? "접기" : "육성 설정"}
                  </Button>
                </div>
                {editing === owned.id && (
                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <FgoNumber
                        label="서번트 레벨"
                        value={owned.level}
                        max={120}
                        disabled={disabled}
                        onChange={(level) =>
                          update({ ...owned, level: Math.max(1, level), ...(owned.targetLevel === undefined ? {} : { targetLevel: Math.max(owned.targetLevel, level) }), ...(owned.training ? { training: { ...owned.training, expProgress: 0 } } : {}) })
                        }
                      />
                      <LevelSelect
                        label="보구 레벨"
                        value={owned.npLevel}
                        max={5}
                        disabled={disabled}
                        onChange={(npLevel) => update({ ...owned, npLevel })}
                      />
                    </div>
                    <FgoServantTrainingEditor owned={owned} disabled={disabled} onChange={update} />
                    <ProgressEditor
                      name="현재"
                      value={owned.current}
                      disabled={disabled}
                      onChange={(current) =>
                        update({
                          ...owned,
                          current,
                          target: {
                            ascension: Math.max(
                              current.ascension,
                              owned.target.ascension,
                            ),
                            skills: owned.target.skills.map((level, index) =>
                              Math.max(level, current.skills[index]),
                            ),
                            appendSkills: owned.target.appendSkills.map(
                              (level, index) =>
                                Math.max(level, current.appendSkills[index]),
                            ),
                          },
                        })
                      }
                    />
                    <ProgressEditor
                      name="목표"
                      minimum={owned.current}
                      value={owned.target}
                      disabled={disabled}
                      onChange={(target) => update({ ...owned, target })}
                    />
                    <Button
                      variant="destructive"
                      size="content"
                      disabled={disabled}
                      onClick={() => {
                        ask(
                          `${entity?.name ?? "서번트"}의 보유 정보와 육성 목표를 삭제할까요?`,
                          () =>
                            onChange({
                              ...data,
                              servants: data.servants.filter(
                                (item) => item.id !== owned.id,
                              ),
                            }),
                        );
                      }}
                    >
                      <Trash2 />
                      보유 목록에서 삭제
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
      </div>
      {data.equips.length > 0 && (
        <h3 className="pt-2 font-semibold">보유 개념예장</h3>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {data.equips
          .filter((item) => matches(item.id))
          .map((owned) => {
            const entity = entities.get(owned.id);
            const change = (patch: Partial<typeof owned>) =>
              onChange({
                ...data,
                equips: data.equips.map((item) =>
                  item.id === owned.id ? { ...item, ...patch } : item,
                ),
              });
            return (
              <article
                key={owned.id}
                className="min-w-0 rounded-xl border bg-card p-4"
              >
                <div className="mb-4 flex items-center gap-3">
                  {entity && (
                    <Button
                      size="content"
                      variant="ghost"
                      className="p-0"
                      aria-label={`${entity.name} 상세 보기`}
                      onClick={() => onDetail(entity)}
                    >
                      <FgoImage
                        retry={false}
                        src={entity.face}
                        alt={entity.name}
                        className="h-20 w-14 rounded-lg"
                      />
                    </Button>
                  )}
                  <h4 className="min-w-0 flex-1 break-words font-medium">
                    {entity?.name ?? `개념예장 #${owned.id}`}
                  </h4>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${entity?.name ?? "개념예장"} 삭제`}
                    disabled={disabled}
                    onClick={() => {
                      ask("이 개념예장의 보유 정보를 삭제할까요?", () =>
                        onChange({
                          ...data,
                          equips: data.equips.filter(
                            (item) => item.id !== owned.id,
                          ),
                        }),
                      );
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <FgoNumber
                    label="예장 레벨"
                    value={owned.level}
                    max={100}
                    disabled={disabled}
                    onChange={(level) => change({ level: Math.max(1, level), ...(owned.targetLevel === undefined ? {} : { targetLevel: Math.max(owned.targetLevel, level) }), ...(owned.training ? { training: { ...owned.training, expProgress: 0 } } : {}) })}
                  />
                  <FgoNumber
                    label="보유 장수"
                    value={owned.copies}
                    max={999}
                    disabled={disabled}
                    onChange={(copies) =>
                      change({ copies: Math.max(1, copies) })
                    }
                  />
                </div>
                <FgoEquipTrainingEditor owned={owned} disabled={disabled} onChange={(next) => change(next)} />
              </article>
            );
          })}
      </div>
      {confirmation}
    </div>
  );
}
