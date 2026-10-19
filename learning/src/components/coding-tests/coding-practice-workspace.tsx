"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/ui/code-editor";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  CodingTestAttemptForm,
  type PreviousAttempt,
  type PracticeEvidence,
} from "@learning/components/forms/coding-test-attempt-form";
import type {
  JSONValue,
  PracticeProblem,
} from "@learning/lib/coding-tests/practice-catalog";
import type {
  PracticeLanguage,
  PracticeRunResult,
} from "@learning/lib/coding-tests/practice-runner";
import {
  readPracticeDraft,
  savePracticeDraft,
  readPracticeHistory,
  savePracticeSnapshot,
  type PracticeSnapshot,
} from "@learning/lib/coding-tests/practice-storage";

type Props = {
  problem: PracticeProblem;
  userId: string;
  idempotencyKey: string;
  previousAttempt?: PreviousAttempt;
};
type RunMode = "examples" | "all" | "custom";
const languageLabels = { javascript: "JavaScript", typescript: "TypeScript" };
const statusLabels = {
  passed: "통과",
  failed: "실패",
  error: "오류",
  output: "출력",
};
function storageMessage() {
  return "브라우저에 저장하지 못했습니다. 편집한 코드는 화면에 유지됩니다. 코드 내려받기로 백업하세요. 저장 공간 또는 브라우저 설정을 확인하세요.";
}
function jsonArguments(value: unknown, depth = 0): value is JSONValue {
  if (depth > 20) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value))
    return value.every((entry) => jsonArguments(entry, depth + 1));
  return (
    typeof value === "object" &&
    Object.values(value).every((entry) => jsonArguments(entry, depth + 1))
  );
}

export function CodingPracticeWorkspace(props: Props) {
  return (
    <Workspace
      key={JSON.stringify([props.userId, props.problem.id])}
      {...props}
    />
  );
}
function Workspace({
  problem,
  userId,
  idempotencyKey,
  previousAttempt,
}: Props) {
  const id = useId();
  const [initial] = useState({ problem, userId });
  const [language, setLanguage] = useState<PracticeLanguage>("typescript");
  const [drafts, setDrafts] = useState({ ...problem.starterCode });
  const draftsRef = useRef(drafts);
  const [loaded, setLoaded] = useState(false);
  const blockedDrafts = useRef(new Set<PracticeLanguage>());
  const [storageError, setStorageError] = useState("");
  const [history, setHistory] = useState<PracticeSnapshot[]>([]);
  const [restoreTarget, setRestoreTarget] = useState<PracticeSnapshot>();
  const [customInput, setCustomInput] = useState(
    JSON.stringify(
      problem.cases.find((entry) => entry.example)?.args ??
        problem.cases[0]?.args ??
        [],
    ),
  );
  const [inputError, setInputError] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PracticeRunResult>();
  const [runMode, setRunMode] = useState<RunMode>();
  const [practiceEvidence, setPracticeEvidence] = useState<PracticeEvidence>();
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const code = drafts[language];

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const restored = { ...initial.problem.starterCode };
      const errors: string[] = [];
      for (const lang of ["javascript", "typescript"] as const) {
        try {
          restored[lang] =
            readPracticeDraft(
              localStorage,
              initial.userId,
              initial.problem.id,
              lang,
            ) ?? restored[lang];
        } catch {
          blockedDrafts.current.add(lang);
          errors.push(
            `${languageLabels[lang]} 초안을 읽지 못했습니다. 기존 저장 데이터를 보존하며 이 언어의 자동 저장을 중지했습니다.`,
          );
        }
      }
      try {
        setHistory(
          readPracticeHistory(localStorage, initial.userId, initial.problem.id),
        );
      } catch {
        errors.push(
          "제출 기록을 읽지 못했습니다. 기존 저장 데이터는 보존했습니다.",
        );
      }
      draftsRef.current = restored;
      setDrafts(restored);
      setStorageError(errors.join(" "));
      setLoaded(true);
    });
    return () => {
      active = false;
      generation.current += 1;
      controller.current?.abort();
    };
  }, [initial]);

  function invalidate() {
    generation.current += 1;
    controller.current?.abort();
    controller.current = null;
    setRunning(false);
    setResult(undefined);
    setPracticeEvidence(undefined);
  }
  function edit(nextCode: string, nextLanguage = language) {
    invalidate();
    const next = { ...draftsRef.current, [nextLanguage]: nextCode };
    draftsRef.current = next;
    setDrafts(next);
    if (blockedDrafts.current.has(nextLanguage)) return;
    try {
      savePracticeDraft(
        localStorage,
        userId,
        problem.id,
        nextLanguage,
        nextCode,
      );
    } catch {
      setStorageError(storageMessage());
    }
  }
  function changeLanguage(next: PracticeLanguage) {
    invalidate();
    setLanguage(next);
  }
  function restore(snapshot: PracticeSnapshot) {
    edit(snapshot.code, snapshot.language);
    setLanguage(snapshot.language);
    setRestoreTarget(undefined);
  }
  function download() {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${problem.id}.${language === "typescript" ? "ts" : "js"}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  async function run(mode: RunMode) {
    if (!loaded || controller.current) return;
    setInputError("");
    let cases;
    if (mode === "custom") {
      try {
        const args: unknown = JSON.parse(customInput);
        if (!Array.isArray(args) || !jsonArguments(args)) throw new Error();
        cases = [{ id: "custom", label: "직접 입력", args }];
      } catch {
        setInputError(
          "함수 인수를 JSON 배열로 입력하세요. 예: [[2,7,11,15],9]. 객체 키와 문자열에는 큰따옴표를 씁니다.",
        );
        return;
      }
    } else if (mode === "examples")
      cases = problem.cases.filter((entry) => entry.example);
    const currentGeneration = ++generation.current;
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setResult(undefined);
    setPracticeEvidence(undefined);
    setRunMode(mode);
    try {
      const { runPractice } = await import(
        "@learning/lib/coding-tests/practice-runner"
      );
      if (abort.signal.aborted) return;
      const next = await runPractice({
        code,
        language,
        problem,
        cases,
        signal: abort.signal,
      });
      if (currentGeneration !== generation.current || abort.signal.aborted)
        return;
      setResult(next);
      if (mode === "all" && next.status !== "cancelled") {
        const snapshot = {
          id: crypto.randomUUID(),
          code,
          language,
          result: next,
          date: new Date().toISOString(),
        };
        // Keep the new submission visible even if browser storage is unavailable.
        setHistory((current) => [snapshot, ...current].slice(0, 10));
        try {
          setHistory(
            savePracticeSnapshot(localStorage, userId, problem.id, snapshot),
          );
        } catch {
          setStorageError(storageMessage());
        }
        if (
          next.status === "completed" &&
          next.cases.length === problem.cases.length &&
          next.cases.every((entry) => entry.status === "passed")
        ) {
          setPracticeEvidence({
            language,
            testEvidence:
              `브라우저 ${languageLabels[language]} 전체 테스트: ${next.cases.length}/${problem.cases.length} 통과 (${new Date().toLocaleString("ko-KR")})\n${next.cases.map((entry) => `${entry.label}: 입력 ${entry.input} / 기대 ${entry.expected ?? ""} / 실제 ${entry.actual} / ${statusLabels[entry.status]}`).join("\n")}`.slice(
                0,
                4000,
              ),
          });
        }
      }
    } catch (error) {
      if (currentGeneration === generation.current && !abort.signal.aborted)
        setResult({
          status: "error",
          cases: [],
          logs: [],
          durationMs: 0,
          error:
            error instanceof Error
              ? error.message
              : "실행기를 시작하지 못했습니다. 다시 시도하세요.",
        });
    } finally {
      if (currentGeneration === generation.current) {
        setRunning(false);
        controller.current = null;
      }
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>브라우저 코딩 연습</h2>
          </CardTitle>
          <CardDescription>
            함수 <code>{problem.functionName}</code>를 완성하고 예제로 확인한 뒤
            전체 테스트를 채점하세요.
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 space-y-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            JavaScript / TypeScript만 지원합니다. 실행은 최대 3초이며 브라우저
            안에서 이루어집니다. import, Node.js, 네트워크 요청은 사용할 수
            없습니다. TypeScript는 타입 검사를 하지 않고 실행합니다.
          </p>
          <div className="max-w-xs space-y-2">
            <Label htmlFor={`${id}-language`}>실행 언어</Label>
            <Select
              value={language}
              disabled={!loaded || running}
              onValueChange={(value) =>
                changeLanguage(value as PracticeLanguage)
              }
            >
              <SelectTrigger className="w-full" id={`${id}-language`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="javascript">JavaScript</SelectItem>
                <SelectItem value="typescript">TypeScript</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-code`}>풀이 코드</Label>
            <CodeEditor
              id={`${id}-code`}
              value={code}
              onChange={edit}
              onRun={() => void run("examples")}
              disabled={!loaded || running}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!loaded || running}
              onClick={() => void run("examples")}
            >
              예제 실행
            </Button>
            <Button
              type="button"
              disabled={!loaded || running}
              onClick={() => void run("all")}
            >
              전체 테스트 채점
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!running}
              onClick={() => {
                invalidate();
                setResult({
                  status: "cancelled",
                  cases: [],
                  logs: [],
                  durationMs: 0,
                });
              }}
            >
              실행 중단
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!loaded}
              onClick={download}
            >
              코드 내려받기
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            코드 초안은 계정·문제·언어별로 이 브라우저에 자동 저장되고, 전체
            채점 기록은 최근 10개를 보관합니다. 다른 기기와 동기화되지 않으며
            브라우저 데이터를 지우면 사라집니다. 중요한 풀이는 파일로
            내려받으세요.
          </p>
          {storageError && (
            <p role="alert" className="text-sm text-destructive">
              {storageError}
            </p>
          )}
          <div className="space-y-2 border-t pt-4">
            <Label htmlFor={`${id}-custom`}>
              직접 입력할 함수 인수 (JSON 배열)
            </Label>
            <Textarea
              id={`${id}-custom`}
              value={customInput}
              maxLength={8000}
              rows={3}
              readOnly={running}
              onChange={(event) => {
                setCustomInput(event.target.value);
                setInputError("");
              }}
              aria-describedby={`${id}-custom-help`}
              aria-invalid={Boolean(inputError)}
            />
            <p
              id={`${id}-custom-help`}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              바깥 배열의 각 값이 함수 인수 하나입니다. 위 입력은 이 문제의 예제
              인수입니다. 이 실행은 반환값만 보여 주며 정답 판정에 포함되지
              않습니다.
            </p>
            {inputError && (
              <p role="alert" className="text-sm text-destructive">
                {inputError}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={!loaded || running}
              onClick={() => void run("custom")}
            >
              직접 입력 실행
            </Button>
          </div>
          <section
            aria-label="실행 결과"
            aria-busy={running}
            className="min-w-0 space-y-3 border-t pt-4"
          >
            <h3 className="font-medium">실행 결과</h3>
            {running ? (
              <p role="status">
                {runMode === "all" ? "전체 테스트 채점 중…" : "실행 중…"}
              </p>
            ) : result ? (
              <PracticeResults result={result} />
            ) : (
              <p className="text-sm text-muted-foreground">
                코드를 작성한 뒤 예제를 실행하세요.
              </p>
            )}
          </section>
          <section
            aria-label="최근 제출 기록"
            className="space-y-3 border-t pt-4"
          >
            <h3 className="font-medium">최근 제출 기록</h3>
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                전체 테스트를 채점하면 코드와 결과가 여기에 남습니다.
              </p>
            ) : (
              <ul className="space-y-3">
                {history.map((snapshot) => (
                  <li
                    key={snapshot.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                  >
                    <div className="min-w-0 text-sm">
                      <p>
                        {new Date(snapshot.date).toLocaleString("ko-KR")} ·{" "}
                        {languageLabels[snapshot.language]}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        통과{" "}
                        {
                          snapshot.result.cases.filter(
                            (entry) => entry.status === "passed",
                          ).length
                        }{" "}
                        / {snapshot.result.cases.length} ·{" "}
                        {snapshot.result.status === "completed"
                          ? "채점 완료"
                          : "실행 종료"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!loaded || running}
                      aria-label={`${new Date(snapshot.date).toLocaleString("ko-KR")} 제출 코드 복원`}
                      onClick={() => {
                        if (
                          draftsRef.current[snapshot.language] !== snapshot.code
                        )
                          setRestoreTarget(snapshot);
                        else restore(snapshot);
                      }}
                    >
                      코드 복원
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardContent>
      </Card>
      <section aria-labelledby="attempt-form-heading">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 id="attempt-form-heading">풀이 증거 저장</h2>
            </CardTitle>
            <CardDescription>
              실행 결과를 검토하고 풀이 과정과 회고를 남기세요. 모든 테스트를
              통과해도 풀이 결과는 직접 선택합니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CodingTestAttemptForm
              problemId={problem.id}
              idempotencyKey={idempotencyKey}
              previousAttempt={previousAttempt}
              practiceEvidence={practiceEvidence}
            />
          </CardContent>
        </Card>
      </section>
      <AlertDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => {
          if (!open) setRestoreTarget(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>제출 코드로 초안을 바꿀까요?</AlertDialogTitle>
            <AlertDialogDescription>
              선택한 언어의 현재 초안을 제출 당시 코드로 바꿉니다. 현재 코드를
              보관하려면 취소한 뒤 코드 내려받기를 이용하세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (restoreTarget) restore(restoreTarget);
              }}
            >
              초안 교체
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
function PracticeResults({ result }: { result: PracticeRunResult }) {
  return (
    <>
      <p role="status" className="text-sm">
        {result.status === "completed"
          ? `통과 ${result.cases.filter((entry) => entry.status === "passed").length} · 실패 ${result.cases.filter((entry) => entry.status === "failed").length} · 오류 ${result.cases.filter((entry) => entry.status === "error").length} · 출력 ${result.cases.filter((entry) => entry.status === "output").length}`
          : result.status === "timeout"
            ? "3초 실행 제한을 초과했습니다. 반복문의 종료 조건을 확인하세요."
            : result.status === "cancelled"
              ? "실행을 중단했습니다."
              : "코드를 실행하지 못했습니다."}{" "}
        · {Math.round(result.durationMs)}ms
      </p>
      {result.error && (
        <pre tabIndex={0} className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs text-destructive">
          {result.error}
        </pre>
      )}
      <ul className="space-y-3">
        {result.cases.map((entry) => (
          <li
            key={entry.id}
            className="min-w-0 space-y-2 rounded-lg border p-3"
          >
            <p className="text-sm font-medium">
              {entry.label} · {statusLabels[entry.status]}
            </p>
            <dl className="space-y-2 text-xs">
              {[
                ["입력", entry.input],
                ["기대값", entry.expected ?? "없음 (반환값 확인)"],
                ["실제값", entry.actual],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>
                    <pre tabIndex={0} className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono">
                      {value || "(반환값 없음)"}
                    </pre>
                  </dd>
                </div>
              ))}
            </dl>
            {entry.error && (
              <pre tabIndex={0} className="max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs text-destructive">
                {entry.error}
              </pre>
            )}
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <h4 className="text-sm font-medium">콘솔 출력</h4>
        <pre tabIndex={0} className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">
          {result.logs
            .slice(0, 100)
            .map((line) => line.slice(0, 2000))
            .join("\n") || "출력 없음"}
        </pre>
      </div>
    </>
  );
}
