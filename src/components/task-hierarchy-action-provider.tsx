"use client";

import { AlertTriangle } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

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
import { ClientRequestError } from "@/lib/client-request";
import {
  HIERARCHY_CONFIRMATION_ERROR_CODE,
  isTaskHierarchyConfirmationDetails,
  type TaskHierarchyConfirmationDetails,
} from "@/modules/tasks/hierarchy";

type HierarchyActionResult<T> =
  | { confirmed: true; value: T }
  | { confirmed: false };

type HierarchyActionChoice = "cancel" | "self" | "all";

type ConfirmHierarchyAction = (
  details: TaskHierarchyConfirmationDetails,
) => Promise<HierarchyActionChoice>;

const HierarchyActionContext = createContext<ConfirmHierarchyAction>(async () => "cancel");

export function TaskHierarchyActionProvider({ children }: { children: ReactNode }) {
  const [details, setDetails] = useState<TaskHierarchyConfirmationDetails | null>(null);
  const resolverRef = useRef<((choice: HierarchyActionChoice) => void) | null>(null);

  const confirm = useCallback<ConfirmHierarchyAction>((nextDetails) => {
    resolverRef.current?.("cancel");
    setDetails(nextDetails);
    return new Promise<HierarchyActionChoice>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  function resolve(choice: HierarchyActionChoice) {
    resolverRef.current?.(choice);
    resolverRef.current = null;
    setDetails(null);
  }

  const copy = details ? hierarchyDialogCopy(details) : null;

  return (
    <HierarchyActionContext value={confirm}>
      {children}
      <AlertDialog
        open={Boolean(details)}
        onOpenChange={(open) => {
          if (!open && details) resolve("cancel");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              <AlertTriangle aria-hidden="true" className="size-5" />
            </div>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => resolve("cancel")}>취소</AlertDialogCancel>
            {copy?.selfOnlyLabel && (
              <AlertDialogAction
                variant="secondary"
                onClick={() => resolve("self")}
              >
                {copy.selfOnlyLabel}
              </AlertDialogAction>
            )}
            <AlertDialogAction
              variant={copy?.destructive ? "destructive" : "default"}
              onClick={() => resolve("all")}
            >
              {copy?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </HierarchyActionContext>
  );
}

export function useTaskHierarchyAction() {
  const confirm = useContext(HierarchyActionContext);

  return useCallback(async function runHierarchyAction<T>(
    request: (cascade?: boolean) => Promise<T>,
  ): Promise<HierarchyActionResult<T>> {
    try {
      return { confirmed: true, value: await request() };
    } catch (error) {
      const details = getHierarchyConfirmationDetails(error);
      if (!details) throw error;
      const choice = await confirm(details);
      if (choice === "cancel") return { confirmed: false };
      return { confirmed: true, value: await request(choice === "all") };
    }
  }, [confirm]);
}

function getHierarchyConfirmationDetails(error: unknown) {
  if (
    !(error instanceof ClientRequestError) ||
    error.code !== HIERARCHY_CONFIRMATION_ERROR_CODE ||
    !isRecord(error.payload)
  ) {
    return null;
  }
  const details = error.payload.details;
  return isTaskHierarchyConfirmationDetails(details) ? details : null;
}

function hierarchyDialogCopy(details: TaskHierarchyConfirmationDetails) {
  const itemLabel = `하위 작업 ${details.descendantCount}개`;
  if (details.action === "trash") {
    return {
      title: `${itemLabel}도 함께 휴지통으로 옮길까요?`,
      description: `“${details.subjectTitle}”과 그 아래 작업을 모두 휴지통으로 이동합니다. 나중에 함께 복원할 수 있습니다.`,
      confirmLabel: "모두 휴지통으로",
      destructive: true,
    };
  }
  if (details.action === "delete") {
    return {
      title: `${itemLabel}도 영구 삭제할까요?`,
      description: `“${details.subjectTitle}”과 그 아래 작업이 모두 삭제되며 되돌릴 수 없습니다.`,
      confirmLabel: "모두 영구 삭제",
      destructive: true,
    };
  }
  if (details.action === "restore") {
    return {
      title: `${itemLabel}도 함께 복원할까요?`,
      description: `“${details.subjectTitle}”의 작업 계층을 원래 구조대로 모두 복원합니다.`,
      confirmLabel: "모두 복원",
      destructive: false,
    };
  }
  if (details.action === "move") {
    return {
      title: `${itemLabel}도 함께 이동할까요?`,
      description: `“${details.subjectTitle}”의 프로젝트·영역 변경을 모든 하위 작업에 동일하게 적용합니다.`,
      confirmLabel: "모두 함께 이동",
      destructive: false,
    };
  }
  if (details.action === "update") {
    return {
      title: `${itemLabel}에도 변경을 적용할까요?`,
      description: `“${details.subjectTitle}”의 상태·프로젝트·영역 변경을 해당하는 모든 하위 작업에 함께 적용합니다.`,
      confirmLabel: "모두 함께 변경",
      destructive: details.nextStatus === "canceled",
    };
  }

  const status = statusCopy(details.nextStatus);
  return {
    title: `${itemLabel}도 ${status.actionLabel}할까요?`,
    description: `“${details.subjectTitle}” 아래의 모든 작업 상태를 ‘${status.statusLabel}’로 함께 변경합니다.`,
    confirmLabel: status.confirmLabel,
    selfOnlyLabel: details.allowSelfOnly ? "이 작업만 다시 열기" : undefined,
    destructive: details.nextStatus === "canceled",
  };
}

function statusCopy(status: TaskHierarchyConfirmationDetails["nextStatus"]) {
  switch (status) {
    case "done":
      return { actionLabel: "완료 처리", statusLabel: "완료", confirmLabel: "모두 완료" };
    case "active":
      return { actionLabel: "다시 열기", statusLabel: "진행", confirmLabel: "모두 다시 열기" };
    case "waiting":
      return { actionLabel: "대기로 변경", statusLabel: "대기", confirmLabel: "모두 대기로" };
    case "someday":
      return { actionLabel: "언젠가로 이동", statusLabel: "언젠가", confirmLabel: "모두 언젠가로" };
    case "inbox":
      return { actionLabel: "인박스로 이동", statusLabel: "인박스", confirmLabel: "모두 인박스로" };
    case "canceled":
      return { actionLabel: "취소", statusLabel: "취소", confirmLabel: "모두 취소" };
    default:
      return { actionLabel: "변경", statusLabel: "변경 상태", confirmLabel: "모두 변경" };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
