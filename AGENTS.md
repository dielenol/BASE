<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Life OS Completion Workflow

Apply this project-local workflow to every file-changing task. Classify the task before implementation and keep the classification stable unless the scope materially expands.

### Task Size

A task is **large** when any of the following applies:

- It spans two or more application layers such as schema, repository, API, server component, and client UI.
- It adds or rewrites an end-to-end feature, migration, shared architecture, or broad interaction flow.
- It changes five or more production source files, excluding tests, generated files, and documentation.
- It affects auth/RBAC, financial correctness, destructive state, async/resource lifecycle, cache consistency, or data integrity.
- The user explicitly describes the work as large, broad, major, or end-to-end.

A task is **simple** only when it is localized, low-risk, and does not meet any large-task criterion. If classification is genuinely ambiguous, treat it as large.

### Shared UI Component Gate

Apply this gate to every UI implementation or UI fix before writing feature JSX.

1. Search `src/components/ui/` and existing source usages for an equivalent control or interaction pattern. Reuse the shared component when one exists.
2. Do not introduce a raw native interactive control when the design system already provides the same interaction.
3. When a generic control is missing and the interaction is reusable or browser-native presentation conflicts with the product UI, create a typed component under `src/components/ui/`. Keep domain behavior in the feature component and presentation, interaction, accessibility, and form integration in the shared component.
4. Replace equivalent in-scope raw implementations with the shared component so the new abstraction has real consumers; do not leave parallel one-off variants without a documented reason.
5. Add a focused shared-component test, update affected consumer tests, and use `rg` to confirm obsolete raw variants are gone from the relevant scope.
6. For grouped controls, verify visible labels, disabled and focus behavior, responsive wrapping, and horizontal or vertical alignment in the relevant Playwright viewport.
7. Inspect the shared component's default and responsive variants together with consumer overrides. A base `h-auto` does not override a breakpoint-specific fixed height; prefer an existing content-sized variant when appropriate.

### UI Acceptance Evidence

Apply this gate to UI changes and visual regressions. Keep code review, interaction tests, and visual acceptance as separate results; passing tests or a clean code review do not establish visual acceptance.

- Before verification, select the affected **screen/tab × state × actual viewport** combinations. Include the reported reproduction size and both sides of any implicated breakpoint on the same screen/state. For new multi-tab flows, inspect each tab; choose empty, populated, long-content, and editing states where relevant. Keep the matrix proportional rather than requiring every possible combination.
- Measure the browser's actual viewport after applying an override. Device labels and successful resize calls do not prove the requested size was used. Keep desktop split-window checks separate from Galaxy Fold cover/main emulation; neither proves physical-device testing.
- Open and inspect the rendered images for the selected combinations. Check content containment, overlap, clipping, wrapping, readable labels, control alignment, and fixed navigation/popover obstruction. Screenshot creation/attachment and page-level horizontal overflow checks alone are insufficient.
- For a layout regression, add a focused assertion that fails on the original defect where feasible (for example, label/value containment and non-overlap). Test the visible behavior rather than reproducing the CSS implementation. Direct image inspection remains required.
- Record each required combination's revision/diff, environment, actual viewport, state, evidence path, observation, and `PASS / FAIL / unverified` in task context or existing artifacts. A separate report file is optional. Mark captured-but-uninspected images as unverified. Do not combine narrow-screen overview evidence with wide-screen form evidence into a claim that both screens passed at both sizes.
- The main agent or a validator inspects the UI evidence; the single code reviewer checks the diff and test blind spots. Do not create another code reviewer merely for visual QA. Reuse valid evidence and rerun only combinations invalidated by a relevant change.
- For an authorized deployment, verify the reported UI condition on the deployed revision after required deployment checks pass. If authenticated production UI cannot be inspected, report that exact gap; local tests or HTTP status checks do not establish production visual acceptance.
- Fix required failures before claiming completion. Report inaccessible/inconclusive combinations, skips, and retries separately. Final QA claims must not exceed the screens, states, sizes, and environment actually inspected.

### Simple Tasks

1. Implement the smallest scoped fix or feature.
2. Run the narrowest meaningful verification and the main agent's strict/pragmatic self-review.
3. Skip delegated review and automatically create the appropriate task-owned commit or split commits.

### Large Implementation Tasks

1. Implement the requested scope and run proportional verification before review.
2. Before any commit, spawn exactly one read-only `reviewer` agent to inspect the requested scope and current diff. This project instruction explicitly authorizes that reviewer delegation.
3. The main agent must triage the findings and implement every valid, in-scope improvement covering correctness, security, regressions, type safety, data integrity, missing tests, and maintainability. Do not apply speculative or out-of-scope suggestions blindly.
4. Re-run every check invalidated by review-driven fixes. Do not spawn a second reviewer unless the user explicitly asks for another pass.
5. After the fixes and verification pass, automatically create coherent split commits.

### CI Parity Gate

- For every production code or CI/config change, run `pnpm check` before commit. This is the canonical local equivalent of the GitHub `quality` gate through build and integration tests; do not substitute a partial collection of commands.
- For browser/UI or route changes, also run the relevant Playwright E2E scope, and run the full E2E suite when shared navigation or cross-page flows change.
- Integration tests must use deterministic test credentials from `vitest.integration.config.ts`; do not rely on developer `.env.local` service credentials.
- After an authorized push, treat GitHub `quality` and Vercel `Deployment Checks` as deployment truth. Vercel build state `READY` alone is not completion evidence.

### Mobile Device Responsive Verification

- Treat general web responsive checks and mobile-device profile checks as separate scopes.
- When mobile-device responsive verification is required, default to Samsung Galaxy phone profiles. Use Galaxy Z Fold cover-screen (folded) and main-screen (unfolded) viewports as the primary cases.
- Add at most one representative Galaxy S-series phone viewport when a conventional slab-phone check materially adds coverage.
- Do not test iPhone, Pixel, tablets, or other device profiles unless the user explicitly requests them or concrete bug evidence requires a device-specific check.
- Keep the device matrix minimal and avoid duplicate viewport checks that do not add coverage.

### Automatic Split Commits

- The user has given standing authorization for task-owned local commits in this repository. Do not pause for commit-message or split-strategy confirmation.
- Use the local `auto-commit` workflow and Korean Conventional Commit messages.
- Split commits by independently reversible behavior or scope. Keep implementation and its tests together; do not manufacture multiple commits for one coherent change.
- Stage only explicit task-owned files. Never absorb unrelated or user-owned changes, secrets, environment files, or generated artifacts.
- Run the relevant verification before committing and finish with `git status --short --branch`.
- Never push unless the user explicitly requests it.

### Monthly Database Budget

- Preserve the user's month-long Neon Free allowance of 100 CU-hours. A lower short-term wake rate alone does not meet this goal; model the entire billing period and all workers.
- Pause automatic work first and keep direct page reads/writes, manual calendar sync/backup, and completion of already-running agent jobs available. New AI jobs and agent claims use the automatic-work budget.
- The shared guard uses total project usage, a 70 CU-hour monthly ceiling, daily pacing, and 65 minutes of aggregate maximum endpoint CU headroom. This leaves a planned 30 CU-hour reserve for direct use; it is not a billing guarantee.
- Remote automatic work stays paused when Neon API configuration, identity, or metrics cannot be verified. Only explicit loopback databases bypass the guard. Keep `LIFE_OS_NEON_API_KEY` and `LIFE_OS_NEON_PROJECT_ID` server-only and aligned between the web server and notification worker.
- Preserve agent wake protocol 2, durable acknowledgement before acceptance, one-hour idle checks, and failure/Retry-After backoff. Do not restore a five-second fallback or a six-minute idle cadence.
- Read `docs/database-budget.md` for the model and operational checks. Do not claim the monthly operating goal is verified until the deployed revisions, required CI/deployment checks, and actual consumption measurements have been inspected. Unlimited direct use, other consumers, and added endpoints can still exceed 100 CU-hours.
