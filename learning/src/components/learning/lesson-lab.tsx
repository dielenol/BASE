import { ActivityIntro } from "@learning/components/learning/activity-intro";
import {
  PracticeChecklist,
  PracticeReveal,
} from "@learning/components/learning/practice-tools";

type ObservationExample = {
  readonly claim: string;
  readonly evidence: string;
  readonly interpretation: string;
};

type GuidedActivity = {
  readonly title: string;
  readonly description: string;
  readonly preparation: string;
  readonly deliverable: string;
  readonly steps: readonly string[];
  readonly expected: readonly string[];
  readonly record: readonly string[];
  readonly example: ObservationExample;
};

type DiagnosticActivity = {
  readonly title: string;
  readonly description: string;
  readonly preparation: string;
  readonly deliverable: string;
  readonly steps: readonly string[];
  readonly expectedDifference: readonly string[];
  readonly recovery: string;
  readonly commonFailures: readonly string[];
};

type IndependentActivity = {
  readonly title: string;
  readonly description: string;
  readonly preparation: string;
  readonly deliverable: string;
  readonly goal: string;
  readonly steps: readonly string[];
  readonly submission: readonly string[];
  readonly checklist: readonly string[];
  readonly example: ObservationExample & { readonly next: string };
  readonly assignmentMinutes?: number;
};

export function LessonLab({
  guided,
  diagnostic,
  independent,
}: {
  guided: GuidedActivity;
  diagnostic: DiagnosticActivity;
  independent: IndependentActivity;
}) {
  return (
    <>
      <h2>따라 하기: {guided.title}</h2>
      <ActivityIntro
        kind="guided"
        title={guided.title}
        description={guided.description}
        preparation={guided.preparation}
        deliverable={guided.deliverable}
      />

      <h3>수행 절차</h3>
      <ol>
        {guided.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <h3>성공하면 보이는 것</h3>
      <ul>
        {guided.expected.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h3>내가 남길 관찰값</h3>
      <ul>
        {guided.record.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <PracticeReveal
        title="관찰 기록 비교 예시"
        description="내 관찰값을 먼저 기록한 뒤 여세요. 숫자나 문구가 같아야 하는 것이 아니라 주장과 증거의 연결을 비교합니다."
      >
        <dl className="grid gap-4">
          <div>
            <dt className="font-medium text-foreground">주장</dt>
            <dd>{guided.example.claim}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">직접 본 증거</dt>
            <dd>{guided.example.evidence}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">해석</dt>
            <dd>{guided.example.interpretation}</dd>
          </div>
        </dl>
      </PracticeReveal>

      <h2>진단 연습: {diagnostic.title}</h2>
      <ActivityIntro
        kind="diagnostic"
        title={diagnostic.title}
        description={diagnostic.description}
        preparation={diagnostic.preparation}
        deliverable={diagnostic.deliverable}
      />

      <h3>통제된 실패 절차</h3>
      <ol>
        {diagnostic.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <h3>정상과 비교할 차이</h3>
      <ul>
        {diagnostic.expectedDifference.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p>
        <strong>복구 확인:</strong> {diagnostic.recovery}
      </p>

      <h2>흔한 실패</h2>
      <ul>
        {diagnostic.commonFailures.map((failure) => (
          <li key={failure}>{failure}</li>
        ))}
      </ul>

      <h2>독립 실습: {independent.title}</h2>
      <ActivityIntro
        kind="independent"
        title={independent.title}
        description={independent.description}
        preparation={independent.preparation}
        deliverable={independent.deliverable}
      />

      <h3>목표</h3>
      <p>{independent.goal}</p>
      {independent.assignmentMinutes ? (
        <p>
          이 독립 실습은 레슨 시간에 포함됩니다. 실제 제품 범위를 구현하고
          제출하는 <strong>{independent.assignmentMinutes}분 기본 과제</strong>
          는 별도이며, 이 실습에서는 작은 증거 한 묶음만 완성합니다.
        </p>
      ) : null}

      <h3>수행 절차</h3>
      <ol>
        {independent.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <h3>제출물</h3>
      <ol>
        {independent.submission.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>

      <h3>자가 점검</h3>
      <p>
        아래 체크는 비저장 자가 점검이며 레슨 점수나 연결된 기본 과제의 검증
        상태를 바꾸지 않습니다.
      </p>
      <PracticeChecklist
        items={independent.checklist}
        completionNote={`${independent.checklist.length}개 항목은 위 제출물의 완료 증거를 다시 확인하기 위한 기준입니다.`}
      />

      <PracticeReveal
        title="독립 기록 비교 예시"
        description="내 제출물과 자가 점검을 먼저 끝낸 뒤 여세요. 결론보다 재현 조건·증거·판정·다음 행동이 이어지는지 비교합니다."
      >
        <dl className="grid gap-4">
          <div>
            <dt className="font-medium text-foreground">판정</dt>
            <dd>{independent.example.claim}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">증거</dt>
            <dd>{independent.example.evidence}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">해석</dt>
            <dd>{independent.example.interpretation}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">다음 행동</dt>
            <dd>{independent.example.next}</dd>
          </div>
        </dl>
      </PracticeReveal>
    </>
  );
}
