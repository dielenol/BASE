import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AssignmentNotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <h1 className="text-2xl font-semibold">과제를 찾을 수 없습니다</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          존재하지 않거나 현재 owner의 과제가 아닙니다.
        </p>
        <Button asChild className="mt-6">
          <Link href="/learning/assignments">과제 목록으로</Link>
        </Button>
      </div>
    </div>
  );
}
