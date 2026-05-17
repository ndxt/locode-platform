---
name: locode-flow
description: Creates, reviews, and validates Locode workflow ActionChain JSON when Codex needs page methods, lifecycle flows, watchers, datasource callbacks, action nodes, branches, loops, or error-handling workflows.
---

# Locode Flow

Use this skill for Locode page workflow JSON. A Locode flow is an `ActionChain` stored inside a PageSchema method, lifecycle hook, watcher handler, or datasource callback. Keep file relationships in `locode`, page layout in `locode-page`, and Gateway API documents in `locode-api`.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-flow-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## Workflow

1. Read `references/flow-schema.md` before writing a method, lifecycle hook, watcher, datasource callback, or standalone ActionChain fragment.
2. Read `references/flow-patterns.md` before choosing list query, submit, delete, load-detail, dialog, branch, loop, debounce, or error-handling behavior.
3. Read `references/nodes/index.md` before choosing Action nodes.
4. After choosing Action nodes, read only the matching node contract files listed in `references/nodes/index.md`; do not load every Action contract at once.
5. Read the smallest relevant file in `references/examples/` for concrete JSON shape.
6. Before finalizing, check `references/checklist.md`.
7. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode JSON definitions or ActionChain fragments only; do not generate React, Vue, backend, runtime, README, or extra documentation unless explicitly requested.
- Do not create approval/workflow engine metadata, approval pages, or approval APIs; the system already integrates approval/workflow capabilities. For Gateway workflow operation APIs, use `locode-api` and its `gateway-workflow` node contracts.
- Every action node must use a `type` listed in `references/nodes/index.md`.
- Every action node config field and nested ActionChain must follow its selected node contract.
- Keep ActionChains as arrays. Do not invent graph-style `nodes` / `edges` for page logic flows.
- Put reusable user-triggered flows in `methods`; put page startup logic in `lifecycle.onMount` / `onLoad`; put reactive logic in `watchers[].handler`; put datasource callbacks in `dataSources.*.onSuccess` / `onError` / `onFinally`.
- Use `callGateway` for backend calls; do not use `fetch` unless the user explicitly requests direct HTTP.
- Static `callGateway.gatewayFileId` values must be 8-character lowercase hex API document ids.
- Use `tryCatch` around submit, delete, and multi-step async workflows with loading state cleanup in `finally`.
- Use `confirm` before destructive operations.
- Use `validate` before form submission when a Form component is involved.
- Prefer `condition`, `loop`, `batch`, `debounce`, `throttle`, and `delay` only when their control-flow contract is actually needed.

## Reference Index

- `references/flow-schema.md`: PageSchema locations and ActionChain shape.
- `references/flow-patterns.md`: query/submit/delete/detail/dialog/error-handling workflow patterns.
- `references/nodes/index.md`: lightweight Action node index generated from `packages/schema/contracts/action-contracts.ts`.
- `references/nodes/<group>/<type>.md`: detailed contract for one selected Action node.
- `references/checklist.md`: flow review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/query-flow.json`: list query method workflow.
- `references/examples/submit-flow.json`: form validation and submit workflow.
- `references/examples/delete-flow.json`: confirm and delete workflow.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-flow-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
