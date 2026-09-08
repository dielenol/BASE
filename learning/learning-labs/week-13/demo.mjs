import {
  defaultAssignment,
  generateAssignment,
  scriptedModel,
} from "./assignment.mjs";
const live = process.argv.includes("--live");
if (live && (!process.env.AI_MODEL || !process.env.AI_GATEWAY_API_KEY))
  throw new Error("--live에는 AI_MODEL과 AI_GATEWAY_API_KEY가 필요합니다");
const model = live
  ? process.env.AI_MODEL
  : scriptedModel([await defaultAssignment()]);
const result = await generateAssignment({
  model,
  recentMistakes: "스코프에 대한 최근 어려움",
});
console.log(JSON.stringify(result, null, 2));
