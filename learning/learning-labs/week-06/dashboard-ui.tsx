"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import {
  parseMinutes,
  startingRecords,
  summarize,
  type StudyRecord,
} from "./dashboard";

export function Card({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <div>{children}</div>
      {footer && <footer>{footer}</footer>}
    </section>
  );
}

export function MinutesField({
  value,
  onChange,
  error,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div>
      <label htmlFor="minutes">학습 시간</label>
      <input
        ref={inputRef}
        id="minutes"
        name="minutes"
        inputMode="numeric"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby="minutes-help minutes-error"
      />
      <p id="minutes-help">
        오늘 집중한 시간을 1~600분 사이 정수로 입력하세요.
      </p>
      <p id="minutes-error" role="alert">
        {error}
      </p>
    </div>
  );
}

export default function Dashboard({
  initialRecords = startingRecords,
}: {
  initialRecords?: StudyRecord[];
}) {
  const [records, setRecords] = useState(initialRecords);
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const summary = summarize(records);
  return (
    <main>
      <h1>학습 대시보드</h1>
      <div className="cards">
        <Card
          title="오늘의 학습"
          footer={<span>브라우저 안의 연습 데이터</span>}
        >
          <p>총 {summary.totalMinutes}분</p>
        </Card>
        <Card title="주간 진도">
          <p>
            완료 {summary.completed}/{records.length}
          </p>
        </Card>
        <Card title="다음 과제">
          <p>{summary.nextTitle}</p>
        </Card>
      </div>
      {records.length === 0 && (
        <p>아직 학습 기록이 없습니다. 아래에서 첫 시간을 기록하세요.</p>
      )}
      <form
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          let parsed: number;
          try {
            parsed = parseMinutes(minutes);
          } catch (reason) {
            setError((reason as Error).message);
            input.current?.focus();
            return;
          }
          setError("");
          setPending(true);
          setMessage("기록 중");
          await new Promise((resolve) => setTimeout(resolve, 500));
          setRecords((previous) => [
            ...previous,
            {
              id: crypto.randomUUID(),
              title: "추가 학습",
              minutes: parsed,
              done: true,
            },
          ]);
          setMinutes("");
          setPending(false);
          setMessage("학습 시간을 기록했습니다.");
        }}
      >
        <MinutesField
          value={minutes}
          onChange={setMinutes}
          error={error}
          inputRef={input}
        />
        <button disabled={pending}>
          {pending ? "기록 중" : "학습 시간 기록"}
        </button>
        <p role="status">{message}</p>
      </form>
      <button type="button" onClick={() => setRecords([])}>
        빈 데이터 상태 관찰
      </button>
    </main>
  );
}
