"use client";

import { Clock3, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

const commonTimeZones = [
  "Asia/Seoul",
  "Asia/Tokyo",
  "UTC",
  "America/Los_Angeles",
  "America/New_York",
  "Europe/London",
  "Europe/Paris",
  "Australia/Sydney",
];

export function TimeZoneSettings({ currentTimeZone }: { currentTimeZone: string }) {
  const [timeZone, setTimeZone] = useState(currentTimeZone);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function save() {
    startTransition(async () => {
      try {
        await requestJson("/api/v1/settings/profile", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ timeZone }),
        }, "시간대를 변경하지 못했습니다.");
        toast.success("표시·계획 시간대를 변경했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "시간대를 변경하지 못했습니다."));
      }
    });
  }

  return <div className="space-y-3"><div className="space-y-2"><Label htmlFor="settings-time-zone">IANA 시간대</Label><div className="flex gap-2"><Input id="settings-time-zone" list="settings-time-zones" value={timeZone} onChange={(event) => setTimeZone(event.target.value)} placeholder="Asia/Seoul" /><datalist id="settings-time-zones">{commonTimeZones.map((item) => <option key={item} value={item} />)}</datalist><Button onClick={save} disabled={pending || timeZone === currentTimeZone}>{pending ? <Loader2 className="animate-spin" /> : <Clock3 />}저장</Button></div></div><p className="text-xs leading-5 text-muted-foreground">일정의 실제 시각은 유지하고 Calendar·Today·날짜 계산의 표시 기준을 바꿉니다.</p></div>;
}
