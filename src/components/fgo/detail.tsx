"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { requestJson, getClientRequestMessage } from "@/lib/client-request";
import type { FgoDetail, FgoEntity, FgoRegion } from "@/modules/fgo/types";
import { FgoError, FgoImage, FgoSelect, fgoNumber } from "./primitives";

export function FgoDetailDialog({
  entity,
  region,
  owned,
  disabled,
  onAdd,
  onClose,
}: {
  entity: FgoEntity;
  region: FgoRegion;
  owned: boolean;
  disabled: boolean;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<FgoDetail | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [art, setArt] = useState("0");
  useEffect(() => {
    const controller = new AbortController();
    requestJson<FgoDetail>(
      `/api/v1/fgo/detail?region=${region}&kind=${entity.kind}&id=${entity.id}`,
      { signal: controller.signal },
    )
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setError(
            getClientRequestMessage(failure, "상세 정보를 불러오지 못했어요."),
          );
      });
    return () => controller.abort();
  }, [attempt, entity.id, entity.kind, region]);
  const illustration = detail?.illustrations[Number(art)];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-7">
          <DialogTitle className="break-words leading-snug">
            {entity.name}
          </DialogTitle>
          <DialogDescription>
            No. {entity.collectionNo} ·{" "}
            {entity.kind === "servant" ? entity.className : "개념예장"} · ★{" "}
            {entity.rarity}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <FgoError
            message={error}
            onRetry={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
          />
        ) : !detail ? (
          <p role="status" className="py-16 text-center text-muted-foreground">
            일러스트와 상세 정보를 불러오는 중…
          </p>
        ) : (
          <div className="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3">
              <FgoImage
                key={illustration?.url ?? detail.face}
                src={illustration?.url ?? detail.face}
                alt={`${entity.name} ${illustration?.label ?? "일러스트"}`}
                full
                className="h-[360px] w-full rounded-xl sm:h-[460px]"
              />
              {detail.illustrations.length > 0 && (
                <FgoSelect
                  label="일러스트 선택"
                  value={art}
                  onChange={setArt}
                  options={detail.illustrations.map((image, index) => ({
                    value: String(index),
                    label: image.label,
                  }))}
                />
              )}
              {!detail.illustrations.length && (
                <p className="text-xs text-muted-foreground">
                  공개된 전체 일러스트가 없어 썸네일을 표시합니다.
                </p>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4">
                <div>
                  <p className="text-xs text-muted-foreground">최대 ATK</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {fgoNumber(detail.atkMax)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">최대 HP</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {fgoNumber(detail.hpMax)}
                  </p>
                </div>
              </div>
              <Button
                size="content"
                className="w-full"
                disabled={disabled || owned}
                onClick={onAdd}
              >
                <Plus />
                {owned ? "내 칼데아에 등록됨" : "내 칼데아에 등록"}
              </Button>
              {detail.noblePhantasms.map((np, index) => (
                <section key={index} className="rounded-xl border p-3">
                  <p className="text-xs text-muted-foreground">
                    보구 · {np.card}
                  </p>
                  <h3 className="mt-1 break-words font-medium">{np.name}</h3>
                  <p className="mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">
                    {np.detail}
                  </p>
                </section>
              ))}
              {detail.skills.map((skill, index) => (
                <section key={index} className="rounded-xl border p-3">
                  <h3 className="break-words font-medium">{skill.name}</h3>
                  <p className="mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">
                    {skill.detail}
                  </p>
                </section>
              ))}
              {detail.skills.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  추가 스킬 정보가 공개되어 있지 않아요.
                </p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
