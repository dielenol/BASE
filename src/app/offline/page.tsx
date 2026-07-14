import { CloudOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-center">
      <div className="max-w-sm space-y-4">
        <CloudOff className="mx-auto size-10 text-muted-foreground" />
        <h1 className="font-heading text-2xl font-semibold">지금은 오프라인입니다</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          최근에 열어본 일정과 Today 화면은 캐시에서 확인할 수 있습니다. 빠른 인박스는 저장되며 연결되면 자동 동기화됩니다.
        </p>
      </div>
    </main>
  );
}
