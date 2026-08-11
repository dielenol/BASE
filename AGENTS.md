<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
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

### Automatic Split Commits

- The user has given standing authorization for task-owned local commits in this repository. Do not pause for commit-message or split-strategy confirmation.
- Use the local `auto-commit` workflow and Korean Conventional Commit messages.
- Split commits by independently reversible behavior or scope. Keep implementation and its tests together; do not manufacture multiple commits for one coherent change.
- Stage only explicit task-owned files. Never absorb unrelated or user-owned changes, secrets, environment files, or generated artifacts.
- Run the relevant verification before committing and finish with `git status --short --branch`.
- Never push unless the user explicitly requests it.
