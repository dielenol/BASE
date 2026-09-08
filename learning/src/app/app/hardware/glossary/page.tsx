import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { GlossaryIndex } from "@learning/components/learning/glossary-index";
import { PageHeading } from "@learning/components/shared/page-heading";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import {
  hardwareGlossaryCategories,
  hardwareGlossaryEntries,
} from "@learning/lib/hardware/glossary";
import { hardwareUnits } from "@learning/lib/hardware/registry";

export const metadata = {
  title: "하드웨어 용어집",
  description: "본체·모니터·음향기기 개념 용어의 정의와 확인 위치",
};

export default async function HardwareGlossaryPage() {
  await requireOwnerPage();

  const ownerByTermId = Object.fromEntries(
    hardwareUnits.flatMap((unit) =>
      unit.metadata.glossaryIds.map((termId) => [
        termId,
        { slug: unit.metadata.slug, title: unit.metadata.title },
      ]),
    ),
  );

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/learning/hardware"
          className="mb-7 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> 컴퓨터 하드웨어
        </Link>
        <PageHeading
          eyebrow="Hardware glossary"
          title={`하드웨어 용어 ${hardwareGlossaryEntries.length}개`}
          description="정의만 모아 둔 사전이 아닙니다. 각 항목은 '왜 중요한가'로 흔한 오해를 교정하고, '직접 확인할 때'로 그 값을 실제 어디서 보는지 알려 줍니다. 용어를 누르면 상세가 펼쳐지고, 단원 본문에서 밑줄 친 용어를 눌러도 같은 내용이 열립니다."
        />
      </div>

      <GlossaryIndex
        entries={hardwareGlossaryEntries}
        categories={hardwareGlossaryCategories}
        ownerByTermId={ownerByTermId}
      />
    </div>
  );
}
