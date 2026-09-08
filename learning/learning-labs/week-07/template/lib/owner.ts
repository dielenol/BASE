/** Week 7: only the isolated local app. Week 8 replaces this entire module. */
export async function requireOwner() {
  if (
    process.env.WORKSHOP_MODE !== "local-single-user" ||
    process.env.NODE_ENV === "production"
  ) {
    throw new Error(
      "Week 7은 로컬 개발 실습입니다. 실제 인증은 Week 8 파일로 교체하세요.",
    );
  }
  return "local-learner";
}
export const requirePageOwner = requireOwner;
