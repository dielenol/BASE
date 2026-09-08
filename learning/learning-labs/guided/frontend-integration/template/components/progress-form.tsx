"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { updateProgress } from "../app/learn/[slug]/actions";
import type { SaveState } from "../lib/frontend-contract";
export default function ProgressForm({
  lessonId,
  initialMinutes,
}: {
  lessonId: string;
  initialMinutes: number;
}) {
  const [minutes, setMinutes] = useState(
    initialMinutes ? String(initialMinutes) : "",
  );
  const [state, action, pending] = useActionState<SaveState, FormData>(
    updateProgress,
    { ok: false, message: "", fieldErrors: {}, values: { minutes } },
  );
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.fieldErrors.minutes) input.current?.focus();
  }, [state]);
  return (
    <form action={action} noValidate>
      <input type="hidden" name="lessonId" value={lessonId} />
      <label htmlFor="minutes">학습 시간</label>
      <input
        ref={input}
        id="minutes"
        name="minutes"
        inputMode="numeric"
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
        aria-invalid={Boolean(state.fieldErrors.minutes)}
        aria-describedby="minutes-help minutes-error"
      />
      <p id="minutes-help">
        이 수업의 최종 학습 시간: 1~600분 정수. 같은 값 재전송은 누적하지
        않습니다.
      </p>
      <p id="minutes-error" role="alert">
        {state.fieldErrors.minutes?.join(" ")}
      </p>
      <p role="alert">{state.fieldErrors.lessonId?.join(" ")}</p>
      <p role="status">{state.message}</p>
      <button disabled={pending}>
        {pending ? "저장 중" : "시간과 완료 저장"}
      </button>
    </form>
  );
}
