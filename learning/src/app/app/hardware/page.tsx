import {
  ArrowRight,
  BookOpenText,
  Clock3,
  Cpu,
  Layers,
  Monitor,
  Volume2,
} from "lucide-react";
import Link from "next/link";

import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { hardwareStats, hardwareUnits } from "@learning/lib/hardware/registry";
import { hardwareAreaLabel, type HardwareArea } from "@learning/lib/hardware/schemas";

export const metadata = {
  title: "컴퓨터 하드웨어",
  description:
    "본체·모니터·음향기기를 부품 목록이 아니라 판단 기준으로 다루는 번외 트랙",
};

const areaOrder: readonly HardwareArea[] = [
  "system",
  "compute",
  "memory",
  "platform",
  "display",
  "audio",
  "peripheral",
  "operations",
];

export default async function HardwarePage() {
  await requireOwnerPage();

  const unitsByArea = areaOrder
    .map((area) => ({
      area,
      units: hardwareUnits.filter((unit) => unit.metadata.area === area),
    }))
    .filter((group) => group.units.length > 0);

  return (
    <div className="space-y-10">
      <PageHeading
        eyebrow="Bonus track"
        title="컴퓨터를 부품이 아니라 경계로 읽기"
        description="공통 커리큘럼과 별개로 진행하는 번외 트랙입니다. 본체 안의 연산·기억·전원·열, 모니터의 패널과 신호, 음향의 변환과 공간을 각각 '무엇이 무엇을 결정하는가'로 정리합니다. 사양표의 숫자를 외우는 대신, 느린 이유와 이상한 화면과 이상한 소리를 계층 이름으로 지목하는 것이 목표입니다."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="size-4 text-primary" /> 단원
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {hardwareStats.units}
              <span className="text-sm text-muted-foreground"> 단원</span>
            </p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              시스템 구조에서 시작해 조립·진단까지 순서대로 이어집니다. 각
              단원에는 따라 하기·진단 연습·독립 실습이 들어 있습니다.
            </p>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpenText className="size-4 text-primary" /> 용어
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {hardwareStats.terms}
              <span className="text-sm text-muted-foreground"> 개</span>
            </p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              하드웨어 전용 용어집입니다. 공통 커리큘럼의 용어 회상 큐와 섞이지
              않고 이 트랙 안에서만 열립니다.
            </p>
            <Button asChild variant="outline" className="mt-4 w-full">
              <Link href="/learning/hardware/glossary">
                용어집 열기 <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="size-4 text-primary" /> 트랙 분량
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              약 {Math.round(hardwareStats.estimatedMinutes / 60)}
              <span className="text-sm text-muted-foreground"> 시간</span>
            </p>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              진도는 저장하지 않습니다. 완료 증거는 각 단원의 독립 실습에서 직접
              만든 관찰 기록입니다.
            </p>
          </CardContent>
        </Card>
      </div>

      {unitsByArea.map(({ area, units }) => (
        <section key={area} aria-labelledby={`hardware-area-${area}`}>
          <h2
            id={`hardware-area-${area}`}
            className="flex items-center gap-2 text-lg font-medium"
          >
            {area === "display" ? (
              <Monitor className="size-4 text-primary" aria-hidden />
            ) : area === "audio" ? (
              <Volume2 className="size-4 text-primary" aria-hidden />
            ) : (
              <Cpu className="size-4 text-primary" aria-hidden />
            )}
            {hardwareAreaLabel[area]}
          </h2>
          <div className="mt-4 grid gap-3">
            {units.map((unit) => (
              <Card
                key={unit.metadata.id}
                className="bg-card/50 transition-colors hover:border-primary/25"
              >
                <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {String(unit.metadata.order).padStart(2, "0")}
                      </Badge>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock3 className="size-3.5" />
                        {unit.metadata.estimatedMinutes}분
                      </span>
                      <span className="text-xs text-muted-foreground">
                        용어 {unit.metadata.glossaryIds.length}개
                      </span>
                    </div>
                    <h3 className="mt-3 text-lg font-medium">
                      {unit.metadata.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                      {unit.metadata.summary}
                    </p>
                  </div>
                  <Button asChild variant="outline" className="shrink-0">
                    <Link href={`/learning/hardware/${unit.metadata.slug}`}>
                      열기 <ArrowRight />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle className="text-base">이 트랙을 쓰는 방법</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            읽는 것만으로는 아무것도 남지 않습니다. 각 단원의{" "}
            <strong>따라 하기</strong>는 지금 터미널과 설정 화면에서 실제 값을
            확인하는 구간이고, <strong>진단 연습</strong>은 조건 하나만 바꿔
            전후를 비교한 뒤 반드시 원상 복구하는 구간입니다.
          </p>
          <p>
            <strong>독립 실습</strong>의 제출물은 내 기계·내 모니터·내 오디오
            환경의 실제 관찰 기록입니다. 다른 사람이 같은 조건에서 재현할 수
            있게 측정 조건을 함께 적으면, 나중에 부품을 고를 때 그대로 근거로 쓸
            수 있습니다.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
