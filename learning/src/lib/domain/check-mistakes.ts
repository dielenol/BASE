export type CheckAttemptRow = {
  lessonId: string;
  answers: Record<string, string>;
  /** 저장 당시 서버가 계산한 점수. 문항 정의가 바뀌었는지 판별하는 데 쓴다. */
  score: number;
  createdAt: Date;
};

export type CheckQuestionRef = {
  id: string;
  lessonId: string;
  prompt: string;
  correctOptionId: string;
};

export type QuestionMistakeStat = {
  questionId: string;
  lessonId: string;
  prompt: string;
  attemptCount: number;
  wrongCount: number;
  /** 가장 최근 시도에서도 틀렸는지. 누적 오답률보다 우선해서 다시 볼 대상이다. */
  missedOnLatest: boolean;
};

/**
 * 시도 당시의 점수를 현재 문항 정의로 다시 계산해 같은 값이 나오는지 본다.
 * 다르면 그 사이 정답이나 선택지가 바뀐 것이므로, 지금 기준으로 채점하면
 * 실제로 맞혔던 문항을 오답으로 뒤집게 된다. 그런 기록은 집계에서 제외한다.
 */
function isScorableUnderCurrentQuestions(
  attempt: CheckAttemptRow,
  questionById: ReadonlyMap<string, CheckQuestionRef>,
) {
  const answered = Object.entries(attempt.answers).filter(([questionId]) => {
    const question = questionById.get(questionId);
    return question !== undefined && question.lessonId === attempt.lessonId;
  });
  if (answered.length === 0) return false;

  const correctCount = answered.filter(
    ([questionId, optionId]) =>
      questionById.get(questionId)!.correctOptionId === optionId,
  ).length;

  return Math.round((correctCount / answered.length) * 100) === attempt.score;
}

/**
 * 확인 문제 시도 이력에서 문항별 오답을 집계한다.
 * 답안에 등장하지 않은 문항은 시도로 세지 않으므로, 문항이 나중에 교체돼도
 * 과거 기록이 통계를 오염시키지 않는다.
 */
export function summarizeCheckMistakes(
  attempts: readonly CheckAttemptRow[],
  questions: readonly CheckQuestionRef[],
): readonly QuestionMistakeStat[] {
  const questionById = new Map(questions.map((entry) => [entry.id, entry]));
  const stats = new Map<
    string,
    {
      attemptCount: number;
      wrongCount: number;
      latestAt?: Date;
      latestWrong: boolean;
    }
  >();

  for (const attempt of attempts) {
    if (!isScorableUnderCurrentQuestions(attempt, questionById)) continue;

    for (const [questionId, optionId] of Object.entries(attempt.answers)) {
      const question = questionById.get(questionId);
      if (!question || question.lessonId !== attempt.lessonId) continue;

      const current = stats.get(questionId) ?? {
        attemptCount: 0,
        wrongCount: 0,
        latestWrong: false,
      };
      const wrong = optionId !== question.correctOptionId;
      const isLatest =
        current.latestAt === undefined || attempt.createdAt >= current.latestAt;

      stats.set(questionId, {
        attemptCount: current.attemptCount + 1,
        wrongCount: current.wrongCount + (wrong ? 1 : 0),
        latestAt: isLatest ? attempt.createdAt : current.latestAt,
        latestWrong: isLatest ? wrong : current.latestWrong,
      });
    }
  }

  return [...stats.entries()]
    .flatMap(([questionId, stat]) => {
      const question = questionById.get(questionId);
      if (!question || stat.wrongCount === 0) return [];

      return [
        {
          questionId,
          lessonId: question.lessonId,
          prompt: question.prompt,
          attemptCount: stat.attemptCount,
          wrongCount: stat.wrongCount,
          missedOnLatest: stat.latestWrong,
        },
      ];
    })
    .sort(
      (left, right) =>
        Number(right.missedOnLatest) - Number(left.missedOnLatest) ||
        right.wrongCount - left.wrongCount ||
        left.questionId.localeCompare(right.questionId),
    );
}

export type TrackWeakness = {
  track: string;
  wrongCount: number;
  questionCount: number;
  unresolvedCount: number;
};

/** 문항 오답을 lesson의 track으로 묶어 어느 영역이 반복해서 약한지 본다. */
export function summarizeTrackWeakness(
  stats: readonly QuestionMistakeStat[],
  trackByLesson: ReadonlyMap<string, string>,
): readonly TrackWeakness[] {
  const totals = new Map<string, TrackWeakness>();

  for (const stat of stats) {
    const track = trackByLesson.get(stat.lessonId);
    if (!track) continue;

    const current = totals.get(track) ?? {
      track,
      wrongCount: 0,
      questionCount: 0,
      unresolvedCount: 0,
    };

    totals.set(track, {
      track,
      wrongCount: current.wrongCount + stat.wrongCount,
      questionCount: current.questionCount + 1,
      unresolvedCount: current.unresolvedCount + (stat.missedOnLatest ? 1 : 0),
    });
  }

  return [...totals.values()].sort(
    (left, right) =>
      right.unresolvedCount - left.unresolvedCount ||
      right.wrongCount - left.wrongCount ||
      left.track.localeCompare(right.track),
  );
}
