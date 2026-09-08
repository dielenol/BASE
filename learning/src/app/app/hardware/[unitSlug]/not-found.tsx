import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function HardwareUnitNotFound() {
  return (
    <div className="mx-auto max-w-xl py-20 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">
        Not found
      </p>
      <h1 className="mt-3 text-3xl font-semibold">단원을 찾을 수 없습니다</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        hardware registry에 등록된 단원 경로인지 확인해 주세요.
      </p>
      <Button asChild variant="outline" className="mt-6">
        <Link href="/learning/hardware">
          <ArrowLeft /> 컴퓨터 하드웨어로
        </Link>
      </Button>
    </div>
  );
}
