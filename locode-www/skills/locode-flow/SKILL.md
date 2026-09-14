---
name: locode-flow
description: Creates, reviews, and validates Locode page ActionChain JSON, standalone workflow .flow JSON, and workflow instance list/graph behavior when an AI agent needs page methods, lifecycle flows, watchers, datasource callbacks, action nodes, approval workflows, todo approval pages, workflow-flow files, process instance lists, runtime instance graphs, node progress, or workflow instance operations.
---

# Locode Flow

Use this skill for Locode workflow JSON. It covers two different formats:

- Page ActionChain arrays stored inside PageSchema methods, lifecycle hooks, watchers, or datasource callbacks.
- Standalone workflow `.flow.json` documents for approval/business process definitions.
- Workflow instance runtime features, including the built-in instance list workbench view and read-only instance graph view.

Keep file relationships in `locode`, page layout in `locode-page`, and Gateway API documents in `locode-api`.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-flow-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

After this skill loads, use `id_generate` with `count` set to the number of required workflow document ids. `count > 1` returns `{ ids: [...] }`; a single id returns `{ id }`. Map the ids to task-local keys in order. Do not generate workflow document ids with Node scripts or model-invented values.

## Workflow

1. For page methods, lifecycle hooks, watchers, datasource callbacks, or ActionChain fragments, read `references/flow-schema.md`.
2. For approval/workflow `.flow.json` files, read `references/flow-document-schema.md` and `references/approval-flow-patterns.md`.
   For approval steps, prefer the declarative `optParam.approve` rule on the `commonly` node
   (modes S/O/W/L/F) described there over the legacy hand-assembled one-hop C node.
3. Read `references/flow-patterns.md` before choosing list query, submit, delete, load-detail, dialog, branch, loop, debounce, or error-handling behavior.
4. For page ActionChain actions, read `references/nodes/index.md`, then only the matching Action node contract files listed there.
5. For `.flow` workflow nodes, read `references/workflow-nodes/index.md`, then read `references/workflow-nodes/base.md` or `references/workflow-nodes/route.md` only for the node group being used.
6. For workflow instance list behavior, read `references/flow-instance-list.md`; in live backend
   mode use `flow_list_instances` to inspect runtime instances instead of guessing.
7. For workflow instance graph, progress, logs, or node operations, read `references/flow-instance-graph.md`;
   use `flow_get_instance_graph` for `flowInstId` graph/detail and
   `flow_list_logs` for runtime logs, warnings, node logs, or user logs.
8. Before replacing existing flow/page/API files in live mode, use `file_search`,
   `file_read`, and `artifact_diff`.
9. Read the smallest relevant file in `references/examples/` for concrete JSON shape.
10. Before finalizing, check `references/checklist.md`.
11. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode JSON definitions, `.flow.json` documents, ActionChain fragments, or workflow instance workbench/host-command guidance only; do not generate React, Vue, backend, runtime, README, or extra documentation unless explicitly requested.
- Write standalone workflow `.flow.json` files inside the owning business capability folder alongside the related pages, APIs, and metadata. Do not write generated flows under a root `flow/` folder unless the user explicitly requested a technical-layer layout.
- When the user explicitly says approval, workflow approval, pending approval, todo approval, or an equivalent approval process, generate a standalone `<业务>流程.flow.json` document.
- Local files must use the `.flow.json` suffix. Web/IndexedDB file creation must set `fileType: "flow"`.
- Standalone workflow documents must use top-level `type: "workflow-flow"`.
- Generated `.flow` document ids must be stable 12-character lowercase hex ids. When importing an existing backend `flowCode`, preserve the existing code if the surrounding project already depends on it.
- Use the declarative id tool instead of inventing generated `.flow` document ids in model text.
- The minimal approval workflow is `start -> commonly -> end`.
- In approval `.flow` documents, the `commonly` interaction node must set `properties.optCode` to the approval handling page id or the workspace file option value for that page.
- `commonly.properties.optType` and `commonly.properties.roleType` are required. If the user did not specify the approver role, permission expression, or assignment rule, ask for that before generating the approval `.flow`.
- Use `roleType: "NO"` only when the user explicitly says the approval node should not set a role.
- Do not create approval/workflow engine metadata or built-in approval APIs; the system already integrates approval/workflow runtime capabilities. For custom Gateway workflow operation APIs, use `locode-api` and its `gateway-workflow` node contracts.
- Do not create a menu entry or `.menu.json` file for the workflow definition itself. `.flow.json` files are design-time workflow editor resources opened by the workflow panel/canvas. Business menus should point to visible todo/list/handling entry pages only.
- Do not generate a custom PageSchema table or `.flow.json` document for the built-in workflow instance list unless the user explicitly asks for a separate business page. Use the `workflow.instances` workbench view pattern from `references/flow-instance-list.md`.
- Do not generate a design-time `.flow.json` document for an individual runtime instance graph. Runtime instance graphs are opened with `workflow.instance` and require `flowInstId`.
- Instance list and instance graph features must call workflow host commands from `FLOW_HOST_COMMAND_IDS`; do not call Locode backend endpoints directly from workflow plugin UI code.
- Instance graph views are read-only runtime views. Do not persist runtime node state, progress records, or log data back into the workflow definition document.
- Runtime diagnosis tools (`flow_list_instances`,
  `flow_get_instance_graph`, `flow_list_logs`) are read-only; use them
  to understand live instance behavior before proposing definition changes.
- Node instance operations require a non-empty `nodeInstId`; graph/list operations require a non-empty `flowInstId`.
- Every action node must use a `type` listed in `references/nodes/index.md`.
- Every action node config field and nested ActionChain must follow its selected node contract.
- Keep ActionChains as arrays. Do not invent graph-style `nodes` / `edges` for page logic flows.
- Do not put PageSchema ActionChain arrays inside `.flow.json`; workflow-flow documents use `nodes` / `edges`.
- Put reusable user-triggered flows in `methods`; put page startup logic in `lifecycle.onMount` / `onLoad`; put reactive logic in `watchers[].handler`; put datasource callbacks in `dataSources.*.onSuccess` / `onError` / `onFinally`.
- Use `callGateway` for backend calls; do not use `fetch` unless the user explicitly requests direct HTTP.
- Static `callGateway.gatewayFileId` values must be 12-character lowercase hex API document ids.
- Use `tryCatch` around submit, delete, and multi-step async workflows with loading state cleanup in `finally`.
- Use `confirm` before destructive operations.
- Use `validate` before form submission when a Form component is involved.
- Prefer `condition`, `loop`, `batch`, `debounce`, `throttle`, and `delay` only when their control-flow contract is actually needed.

## Reference Index

- `references/flow-schema.md`: PageSchema locations and ActionChain shape.
- `references/flow-document-schema.md`: standalone workflow `.flow.json` shape from the workflow plugin.
- `references/approval-flow-patterns.md`: approval flow, todo page, approval handling page, and business form relationship patterns.
- `references/flow-instance-list.md`: built-in workflow instance list view, query/create/operation commands, and host/backend mappings.
- `references/flow-instance-graph.md`: read-only runtime instance graph, progress, logs, context, node operations, and graph result shape.
- `references/flow-patterns.md`: query/submit/delete/detail/dialog/error-handling workflow patterns.
- `references/nodes/index.md`: lightweight Action node index generated from `packages/schema/contracts/action-contracts.ts`.
- `references/nodes/<group>/<type>.md`: detailed contract for one selected Action node.
- `references/workflow-nodes/index.md`: lightweight workflow node index for `.flow.json`.
- `references/workflow-nodes/base.md`: start, commonly, auto, child, synchro, and end node contracts.
- `references/workflow-nodes/route.md`: branch, parallel, instance, converge, and youli node contracts.
- `references/checklist.md`: flow review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/query-flow.json`: list query method workflow.
- `references/examples/submit-flow.json`: form validation and submit workflow.
- `references/examples/delete-flow.json`: confirm and delete workflow.
- `references/examples/approval-flow.flow.json`: approval workflow-flow document with `optParam.approve` steps (unanimous S + layered L + free chain F).
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 12-character lowercase hex workflow document ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-flow-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.


## Optional ontology context

When the application uses an ontology, read `locode-ontology` before generating or changing business artifacts. Search published context with `ontology_summary`, then retrieve the selected object contract with `ontology_full`; preserve the returned version and respect visibility filters. Follow `skill://locode-ontology/references/context-generation.md` for the handoff. If ontology is not used, continue this skill's ordinary workflow without creating one. Definition discovery does not authorize business execution.
