import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createWorkflow } from "./boundaries.mjs";
const app = createWorkflow();
const proposal = {
  action: "request_review",
  target: "task-1",
  value: "review",
  version: 0,
};
console.log("로컬 메모리 실습 제안:", proposal);
const terminal = createInterface({ input: stdin, output: stdout });
try {
  const answer = await terminal.question(
    "이 정확한 제안을 승인하려면 승인 task-1 review v0 를 입력하세요: ",
  );
  if (answer !== "승인 task-1 review v0")
    console.log("승인하지 않아 변경 0건입니다.");
  else {
    const id = app.approve("alice", proposal);
    app.execute("alice", proposal, id);
    console.log({ writes: app.writes, audit: app.audit });
  }
} finally {
  terminal.close();
}
