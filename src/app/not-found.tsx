import { ArrowLeft, House, SearchX } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-lg py-0">
        <CardContent className="grid justify-items-center gap-4 p-8 text-center">
          <div className="grid size-12 place-items-center rounded-2xl bg-muted">
            <SearchX className="size-5 text-muted-foreground" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">404</p>
            <h1 className="mt-2 text-xl font-semibold">페이지를 찾을 수 없습니다</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              주소가 바뀌었거나 삭제된 페이지입니다. 안전한 화면으로 이동해 계속 작업할 수 있습니다.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/today">
                <House />
                오늘로 이동
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/inbox">
                <ArrowLeft />
                인박스로 이동
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
