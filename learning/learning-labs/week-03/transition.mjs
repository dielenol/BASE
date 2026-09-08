const rules = {
  assigned: { start: "in_progress" },
  in_progress: { submit: "submitted" },
  submitted: { verify: "verified", request_changes: "changes_requested" },
  changes_requested: { start: "in_progress" },
  verified: {},
};

export function transition(progress, event) {
  if (
    !progress ||
    typeof progress !== "object" ||
    Array.isArray(progress) ||
    typeof progress.status !== "string" ||
    !Object.hasOwn(rules, progress.status)
  ) {
    throw new Error("알 수 없는 상태");
  }
  const events = rules[progress.status];
  if (typeof event !== "string" || !Object.hasOwn(events, event)) {
    throw new Error("금지된 전이");
  }
  return { ...progress, status: events[event] };
}
