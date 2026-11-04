# Locode Flow Checklist

For required runtime/semantic acceptance, also use `semantic-acceptance.md`.

Use this checklist before finalizing workflow JSON.

## Page ActionChain

- Flow is placed in the correct PageSchema location: method, lifecycle, watcher, or datasource callback.
- ActionChain is an array.
- Every action has a known `type` from `references/nodes/index.md`.
- Detailed Action node contracts were read only for the action types actually used.
- Required action fields are present.
- Nested chains use the contract-defined fields, such as `then`, `else`, `body`, `catch`, `finally`, `onSuccess`, `onError`, `onFinally`, `onOk`, or `actions`.
- Static `callGateway.gatewayFileId` values are actual API ids.
- Backend calls use `callGateway`, not direct `fetch`, unless explicitly requested.
- Submit/delete flows use loading/submitting state and cleanup.
- Delete flows use `confirm`.
- Form submit flows use `validate` when a Form component is involved.
- Output contains only Locode JSON definitions or ActionChain fragments unless the user asked for other artifacts.

## Standalone `.flow.json`

- Approval requests generate a `<业务>流程.flow.json` document.
- Approval workflow output does not generate a menu entry or `.menu.json` file for the `.flow.json` definition itself.
- Local file suffix is `.flow.json`; Web/IndexedDB file type is `flow`.
- Top-level `type` is `workflow-flow`.
- The `.flow` document id is its actual backend flow code; preserve it during edits.
- Nodes use only workflow node types from `references/workflow-nodes/index.md`.
- New definitions explicitly request full `rearrange` and use the complete `flow_layout` output before validation/staging. No node overlap
  or line crossing a node body remains; crossing/label warnings were reviewed and preserved layout
  metadata was checked after backend readback. Existing manual geometry survives unrelated edits.
- Existing-layout candidates respect fixed/manual ownership and the requested selection. Inspect
  `status`, `changes`, `protection` and before/after metrics; blocked or unchanged candidates are
  not saved automatically. Missing element ownership stays missing. Resetting manual routes is
  explicit and does not unlock fixed nodes/groups/stages.
- Start node appears exactly once and end node appears at least once.
- Edges use `startNodeId` and `endNodeId` that reference existing node ids.
- Simple approval uses `start -> commonly -> end`.
- Approval steps use the declarative `optParam.approve` rule (mode S/O/W/L/F, `reject`,
  `maxChainLength`, `urge.dailyLimit`) on `commonly`; ordinary non-approval interactions need no approve rule.
- `approve.mode` W/L carry `param` (vote threshold / ordered list variable or literal users).
  F specifies its first approver through `param` or confirmed normal node assignment.
  `W` `param` is a decimal number that is `> 0` and an integer when `>= 1`
  (`1.0`, `.5`, `2` all pass). Simultaneous multi-person S/O/W uses an `instance` node with
  `multiInstType: "U"`; a single resolved approver can use C directly. Serial modes L/F use C
  without the parallel wrapper. These are authored
  semantics to inspect, not a claim that the shared report executes every runtime check.
- L merges adjacent same-person entries only; preserve non-adjacent repeats and initiator
  rounds. S/O/W/F `dedup` controls arrival-time automatic agreement; F cannot transfer to itself.
- Return-to-applicant behavior has a real first applicant/correction node and handling page;
  its pending task remains visible in the application's todo query after return.
- Ordinary nodes have at most one outgoing edge; start has no incoming edge and end has no outgoing edge. Multiple exits belong to routing nodes only.
- Approval macros connect C once to their result branch. For a hand-authored single-step flow, a branch is needed when outcomes route differently. The branch owns pass/reject paths using persisted `_approveResult_<nodeCode>`; never use transient `_approveResult` or `_approvals` downstream. Branch ELSE is optional and unique; all other conditions are non-empty.
- Approve nodes must set `properties.nodeCode`; exit conditions must reference the node's
  current nodeCode (`_approveResult_<nodeCode>`), not a stale pre-rename one.
- Result notification is opt-in via `noticeType: "R"` on the approve node.
- Approval `commonly.properties.optCode` points to the approval handling page id/file option value.
- Approval `commonly` node has `optType`, `roleType`, and the required `roleCode` or `powerExp`.
- Resolve assignment from actual instance participants or organization data; clarify only missing/ambiguous mappings. Native categories are GW/XZ/BJ/RO/EN/SF; NO is an explicit no-assignment choice.
- Set the actual owner in `attrs.moduleId`; a folder or displayed roles list does not configure native module resources.

## Approval Handling Page

- Bind the actual submission API and current task identity. Map `approvalOpinion`,
  `approvalResult`, and optional `rejectAction`; ordinary tasks submit `nodeOptDesc` instead.
- A return decision sends `approvalResult: "reject"` plus `rejectAction: "toStart"`.
  Only F agreement sends `nextApprover`; rejection/return must not forward a selected next person.
- Use `validate.onSuccess` for the submit chain, with submitting-state cleanup on failure.
  FlowInstanceView can display native progress/history without a made-up history API.
- Check the selected API's actual business writeback contract; a successful submit or a
  persisted prior approval result alone does not mean the whole workflow has ended.

## Workflow Instance List

- Built-in instance lists use workbench view `workflow.instances` with `params.flowCode` and `params.flowName`.
- Instance list behavior does not generate a `.flow.json`, `.page.json`, or `.menu.json` unless the user explicitly asked for a separate business page.
- List queries call `locode.flow.listInstances` with `applicationId`, `flowCode`, paging, and supported filters.
- Create instance payloads include `flowCode`, `flowName`, `flowOptName`, `flowOptTag`, `userCode`, `unitCode`, `variables`, `stages`, `flowRoleUsers`, and `flowOrganizes`.
- Every configured runtime role has a selected user before calling `createInstance`.
- Row operations use `flowInstId` and refresh the list after success.
- Clicking an instance opens `workflow.instance` with `params.flowCode`, `params.flowInstId`, and `params.flowName`.

## Workflow Instance Graph

- Built-in runtime graphs use workbench view `workflow.instance`; `flowInstId` is required.
- Instance graph code calls `locode.flow.getInstanceGraph`; refresh uses `runtimeOnly: true` only after a full graph is loaded.
- Runtime node/edge state is kept in canvas `data.instance`, not persisted into the `.flow.json` workflow definition.
- Node progress and node operations use a non-empty `nodeInstId`.
- Task reassignment has `applicationId` and `toUser`.
- Instance context role/variable operations use the instance commands, not page ActionChains.
- Logs use `listFlowLogs`, `listFlowWarnings`, `listFlowNodeLogs`, or `listFlowUserLogs` according to the selected tab.
- Workflow plugin UI code calls host commands from `FLOW_HOST_COMMAND_IDS`; backend endpoint calls stay in host adapters.
