import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { BrainCircuit, CheckCircle2 } from "lucide-react";

import { PageHeading } from "@learning/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { saveDiagnosticAction } from "@learning/lib/actions/learning";
import { requireOwnerPage } from "@learning/lib/auth/owner";
import { diagnosticQuestions } from "@learning/lib/diagnostic/questions";

export const metadata = { title: "학습 진단" };

export default async function DiagnosticPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireOwnerPage();
  const query = await searchParams;
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeading
        eyebrow="5-minute diagnostic"
        title="출발점을 찾는 기초 진단"
        description="점수 경쟁이 아닙니다. 잘 모르겠다면 그대로 답하세요. 결과는 공통 약점 신호로 저장되고 주력 커리큘럼 안에서 다음 행동을 고를 때 사용됩니다."
      />
      {query.error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          {query.error}
        </p>
      ) : null}
      <div className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/6 p-4 text-sm text-muted-foreground">
        <BrainCircuit className="size-5 shrink-0 text-primary" /> 웹,
        JavaScript, TypeScript·React, 백엔드, DB, AI를 각 2문항으로 확인합니다.
      </div>
      <form action={saveDiagnosticAction} className="space-y-4">
        {diagnosticQuestions.map((question, index) => (
          <Card key={question.id} className="bg-card/60 shadow-none">
            <CardContent className="p-5 sm:p-6">
              <div className="flex gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs text-muted-foreground">
                  {index + 1}
                </span>
                <fieldset className="min-w-0 flex-1">
                  <legend
                    id={`diagnostic-${question.id}`}
                    className="text-sm font-medium leading-6"
                  >
                    {question.prompt}
                  </legend>
                  <RadioGroup
                    name={question.id}
                    required
                    aria-labelledby={`diagnostic-${question.id}`}
                    className="mt-4 gap-2 sm:grid-cols-3"
                  >
                    {question.options.map((option) => (
                      <label
                        key={option.value}
                        className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border border-border px-3 py-3 text-xs text-muted-foreground has-checked:border-primary has-checked:bg-primary/10 has-checked:text-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                      >
                        <RadioGroupItem
                          value={String(option.value)}
                          className="mt-0.5"
                        />
                        <span className="min-w-0">{option.label}</span>
                      </label>
                    ))}
                  </RadioGroup>
                </fieldset>
              </div>
            </CardContent>
          </Card>
        ))}
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          <CheckCircle2 /> 진단 저장하고 주력 추천 보기
        </Button>
      </form>
    </div>
  );
}
