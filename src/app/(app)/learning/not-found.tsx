import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function LearningNotFound() {
  return (
    <Card className="mx-auto max-w-xl py-0">
      <CardContent className="space-y-4 p-6">
        <p className="text-sm text-muted-foreground">404</p>
        <h1 className="text-xl font-semibold">학습 페이지를 찾을 수 없습니다</h1>
        <p className="text-sm text-muted-foreground">주소를 확인하거나 커리큘럼에서 수업과 실습을 다시 선택해 주세요.</p>
        <Button asChild><Link href="/learning/roadmap">커리큘럼으로 이동</Link></Button>
      </CardContent>
    </Card>
  );
}
