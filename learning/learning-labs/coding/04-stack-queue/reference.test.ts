import { expect, it } from "vitest";
import { isValidBrackets, printOrder } from "./reference";
it("괄호: 순서와 잔여", () => {
  expect(isValidBrackets("([{}])")).toBe(true);
  expect(isValidBrackets("([)]")).toBe(false);
  expect(isValidBrackets("(")).toBe(false);
});
it("프린터", () => {
  expect(printOrder([2, 1, 3, 2], 1)).toBe(4);
  expect(printOrder([1], 0)).toBe(1);
});
