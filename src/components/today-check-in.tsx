"use client";

import { CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

type AcknowledgementResponse = {
  acknowledgement: {
    localDate: string;
    acknowledgedAt: string;
  } | null;
  localDate?: string;
};

export function TodayCheckIn({
  initialAcknowledgedAt,
  notificationJobId,
  timeZone,
}: {
  initialAcknowledgedAt: string | null;
  notificationJobId?: string;
  timeZone: string;
}) {
  const router = useRouter();
  const automaticRequestStarted = useRef(false);
  const [acknowledgedAt, setAcknowledgedAt] = useState(initialAcknowledgedAt);
  const [pending, startTransition] = useTransition();

  const acknowledge = useCallback(async (jobId?: string) => {
    const response = await requestJson<AcknowledgementResponse>(
      "/api/v1/notifications/today/acknowledge",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(jobId ? { notificationJobId: jobId } : {}),
      },
      "Today 확인 상태를 저장하지 못했습니다.",
    );
    setAcknowledgedAt(response.acknowledgement?.acknowledgedAt ?? null);
  }, []);

  useEffect(() => {
    if (!notificationJobId || automaticRequestStarted.current) return;
    automaticRequestStarted.current = true;

    startTransition(async () => {
      try {
        await acknowledge(notificationJobId);
        router.replace("/today");
      } catch (error) {
        automaticRequestStarted.current = false;
        toast.error(getClientRequestMessage(error, "알림 확인 상태를 저장하지 못했습니다."));
      }
    });
  }, [acknowledge, notificationJobId, router]);

  function markAcknowledged() {
    startTransition(async () => {
      try {
        await acknowledge();
        toast.success("오늘 확인을 완료했습니다.");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "Today 확인 상태를 저장하지 못했습니다."));
      }
    });
  }

  function clearAcknowledgement() {
    startTransition(async () => {
      try {
        await requestJson<AcknowledgementResponse>(
          "/api/v1/notifications/today/acknowledge",
          { method: "DELETE" },
          "Today 확인 상태를 되돌리지 못했습니다.",
        );
        setAcknowledgedAt(null);
        toast.success("오늘 확인을 취소했습니다.");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "Today 확인 상태를 되돌리지 못했습니다."));
      }
    });
  }

  if (acknowledgedAt) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-emerald-600" />
          확인 완료 · {formatTime(acknowledgedAt, timeZone)}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={clearAcknowledgement}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          확인 취소
        </Button>
      </div>
    );
  }

  return (
    <Button type="button" size="sm" onClick={markAcknowledged} disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
      {notificationJobId && pending ? "알림 확인 처리 중" : "오늘 확인 완료"}
    </Button>
  );
}

function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}
