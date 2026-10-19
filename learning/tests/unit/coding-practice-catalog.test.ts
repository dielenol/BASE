import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import {
  getPracticeProblem,
  practiceProblems,
  type JSONValue,
} from "@learning/lib/coding-tests/practice-catalog";
import * as complexity from "../../learning-labs/coding/01-complexity/reference";
import * as arrays from "../../learning-labs/coding/02-arrays-strings/reference";
import * as prefix from "../../learning-labs/coding/03-hash-prefix/reference";
import * as queue from "../../learning-labs/coding/04-stack-queue/reference";
import * as sorting from "../../learning-labs/coding/05-sorting-search/reference";
import * as pointers from "../../learning-labs/coding/06-two-pointers/reference";
import * as backtracking from "../../learning-labs/coding/07-backtracking/reference";
import * as graph from "../../learning-labs/coding/08-graph-search/reference";
import * as greedy from "../../learning-labs/coding/09-heap-greedy/reference";
import * as dynamic from "../../learning-labs/coding/10-dynamic-programming/reference";

const references = {
  ...complexity, ...arrays, ...prefix, ...queue, ...sorting,
  ...pointers, ...backtracking, ...graph, ...greedy, ...dynamic,
} as unknown as Record<string, (...args: JSONValue[]) => unknown>;

function source(text: string) {
  return ts.createSourceFile("catalog-contract.ts", text, ts.ScriptTarget.Latest, true);
}

/** Read content literals without importing MDX or executing its source. */
function literal(node: ts.Expression): JSONValue {
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node))
    return ts.isNumericLiteral(node) ? Number(node.text) : node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken)
    return -Number(literal(node.operand));
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((item) => literal(item));
  if (ts.isObjectLiteralExpression(node)) {
    return Object.fromEntries(node.properties.map((property) => {
      if (!ts.isPropertyAssignment(property)) throw new Error("Expected content property");
      const name = property.name;
      if (!ts.isIdentifier(name) && !ts.isStringLiteral(name)) throw new Error("Expected literal key");
      return [name.text, literal(property.initializer)];
    }));
  }
  // Display examples use assignments such as values = [1, 2], target = 3.
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken)
    return literal(node.right);
  throw new Error(`Unsupported content literal: ${node.getText()}`);
}

function expression(text: string): JSONValue {
  const statement = source(`const value = ${text};`).statements[0];
  if (!statement || !ts.isVariableStatement(statement)) throw new Error("Expected declaration");
  const initializer = statement.declarationList.declarations[0]?.initializer;
  if (!initializer) throw new Error("Expected initializer");
  return literal(initializer);
}

type ContentProblem = {
  id: string;
  functionSignature: string;
  examples: { input: string; output: string }[];
};
const contentDirectory = path.join(process.cwd(), "content/coding-tests");
const contentProblems = readdirSync(contentDirectory).filter((name) => name.endsWith(".mdx")).sort().flatMap((name) => {
  const mdx = readFileSync(path.join(contentDirectory, name), "utf8");
  const match = mdx.match(/export const problems = ([\s\S]*?\n\]);/);
  if (!match?.[1]) throw new Error(`Problem export missing: ${name}`);
  return expression(match[1]) as unknown as ContentProblem[];
});

function declaration(code: string): ts.FunctionDeclaration {
  const fn = source(code).statements.find(ts.isFunctionDeclaration);
  if (!fn) throw new Error("Starter function missing");
  return fn;
}

function expandedType(node: ts.TypeNode | undefined, code: string): string {
  let text = node?.getText() ?? "";
  for (const statement of source(code).statements) {
    if (ts.isTypeAliasDeclaration(statement))
      text = text.replace(new RegExp(`\\b${statement.name.text}\\b`, "g"), statement.type.getText());
  }
  return text.replace(/[\s;]/g, "");
}

describe("browser coding practice catalogue", () => {
  it("covers every MDX problem once and supports exact id lookup", () => {
    expect(practiceProblems).toHaveLength(20);
    expect(practiceProblems.map(({ id }) => id).sort()).toEqual(contentProblems.map(({ id }) => id).sort());
    expect(new Set(practiceProblems.map(({ id }) => id)).size).toBe(practiceProblems.length);
    for (const problem of practiceProblems) expect(getPracticeProblem(problem.id)).toBe(problem);
    expect(getPracticeProblem("missing-problem")).toBeUndefined();
    expect(getPracticeProblem("closest-temperature")).toBeUndefined();
  });

  for (const problem of practiceProblems) {
    describe(problem.id, () => {
      const content = contentProblems.find(({ id }) => id === problem.id)!;
      it("includes the actual published example and meaningful case metadata", () => {
        expect(problem.cases.length).toBeGreaterThanOrEqual(5);
        expect(problem.cases.length).toBeLessThanOrEqual(8);
        expect(new Set(problem.cases.map(({ id }) => id)).size).toBe(problem.cases.length);
        expect(JSON.parse(JSON.stringify(problem))).toEqual(problem);
        for (const item of problem.cases) {
          expect(item.id).not.toBe("");
          expect(item.label).not.toBe("");
        }
        for (const published of content.examples) {
          // The compression example displays unquoted text for readability.
          const input = problem.functionName === "compressRuns"
            ? [published.input]
            : expression(`[${published.input}]`);
          const output = problem.functionName === "compressRuns"
            ? published.output
            : expression(published.output);
          expect(problem.cases.some((item) => item.example && JSON.stringify(item.args) === JSON.stringify(input) && JSON.stringify(item.expected) === JSON.stringify(output))).toBe(true);
        }
      });

      it("provides plain JS and self-contained TS starters matching the published contract", () => {
        const contract = declaration(`${content.functionSignature};`);
        const js = declaration(problem.starterCode.javascript);
        const typed = declaration(problem.starterCode.typescript);
        expect(contract.name?.text).toBe(problem.functionName);
        for (const fn of [js, typed]) {
          expect(fn.name?.text).toBe(problem.functionName);
          expect(fn.parameters.map((parameter) => parameter.name.getText())).toEqual(contract.parameters.map((parameter) => parameter.name.getText()));
        }
        expect(js.parameters.every((parameter) => !parameter.type)).toBe(true);
        expect(js.type).toBeUndefined();
        expect(typed.parameters.map((parameter) => expandedType(parameter.type, problem.starterCode.typescript))).toEqual(contract.parameters.map((parameter) => expandedType(parameter.type, content.functionSignature)));
        expect(expandedType(typed.type, problem.starterCode.typescript)).toBe(expandedType(contract.type, content.functionSignature));
        const declaredTypes = new Set(source(problem.starterCode.typescript).statements.filter(ts.isTypeAliasDeclaration).map((item) => item.name.text));
        function checkTypes(node: ts.Node) {
          if (ts.isTypeReferenceNode(node)) expect(declaredTypes.has(node.typeName.getText())).toBe(true);
          ts.forEachChild(node, checkTypes);
        }
        checkTypes(source(problem.starterCode.typescript));
        const compiled = ts.transpileModule(problem.starterCode.typescript, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } });
        expect(compiled.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error)).toEqual([]);
        for (const code of [problem.starterCode.javascript, compiled.outputText]) {
          const starterFn = new Function(`${code}\nreturn ${problem.functionName};`)() as (...args: JSONValue[]) => unknown;
          expect(() => starterFn(...structuredClone(problem.cases[0]!.args))).toThrow("풀이를 작성해 주세요.");
        }
      });

      for (const item of problem.cases) {
        it(`reference: ${item.id} — ${item.label}`, () => {
          const args = structuredClone(item.args);
          expect(references[problem.functionName]).toBeTypeOf("function");
          expect(references[problem.functionName]!(...args)).toEqual(item.expected);
          if (item.unchangedArgs) expect(args).toEqual(item.args);
        });
      }
    });
  }

  it("enforces input preservation only where the published contract requires it", () => {
    for (const content of contentProblems) {
      const cases = getPracticeProblem(content.id)!.cases;
      const mustPreserve = ["coding-problem-bounded-pair-count", "coding-problem-stable-ranking"].includes(content.id);
      expect(cases.every((item) => item.unchangedArgs === true)).toBe(mustPreserve);
    }
  });
});
