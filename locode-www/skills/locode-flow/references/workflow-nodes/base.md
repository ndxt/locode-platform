# Workflow Base Node Contracts

Use this reference after selecting base workflow nodes for `.flow.json`.

## `start`

- Purpose: workflow entry.
- Node `type`: `start`.
- `properties.nodeType`: `A`.
- Validation: exactly one start node per workflow.

## `commonly`

- Purpose: user interaction, approval, or business handling task.
- Node `type`: `commonly`.
- `properties.nodeType`: `C`.
- Default properties:
  - `noticeType`: `N`.
  - `type`: `commonly`.
  - `limitType`: `N`.
  - `expireOpt`: `O`.
- Required for approval:
  - `optCode`: handling page runtime id for standard navigation, or `NO` when the application's task list decides how to handle the task.
  - `optType`: `A` for specified person/role assignment, `B` for dynamic assignment.
  - `roleType`: assignment category. For organization-based approval, resolve actual user–unit
    relations and administrative post (`XZ`) or station (`GW`) codes first; `RO` is a system
    permission role only when explicitly required. See `../approval-flow-patterns.md` for unit
    scope and missing/ambiguous mapping handling.
- Role fields:
  - `roleType: "NO"` requires no role code, but use it only when explicitly requested.
  - `roleType: "EN"` requires `powerExp`.
  - Other non-empty `roleType` values require `roleCode`.
- Deadline fields:
  - If `limitType` is not `N`, set `timeLimit`.
  - If `expireOpt` is not `O`, set `warningParam`.
  - If `expireOpt` is `A`, set `expireCallApi` to an API id/file option value.
- Business parameters:
  - `optParam` is an object or JSON text with `mode`, optional `viewPageId`, `params` mapping rows and optional `approve`. Preserve unknown extension fields and explicit empty values when editing.
  - Read page `paramsSchema` for parameter names, types, descriptions and required flags; custom parameter names remain allowed. The editor reads the draft contract; the business assistant reads the published contract. In the editor, automatically supplied native parameters have a short hint rather than individual declarations or target-name suggestions; preserve existing configured rows and allow `task` / `flow` sources to map native fields to other business names.
  - The standard opener automatically supplies available `nodeInstId`, `flowInstId`, `flowOptId`, `userCode`, `grantor`, `taskId` and `mode`. Do not configure same-name overrides. A business key under another name can use `{ "name": "recordId", "from": "flow", "expr": "flowOptId" }`.
  - `from: "const"` passes the exact constant including an empty string; `task` references task context, `flow` references workflow-instance fields. Variable-source evaluation is not implemented. Unknown source/configuration is retained, not silently reinterpreted.
  - Native task/node records expose `optParamsJson`, assembled from the full configuration even when the operation is unspecified. This is runtime output, not another definition field. The task list may implement its own behavior.
  - Standard view navigation (`mode: "view"` or an explicit view action) prefers `viewPageId`, otherwise the handling page. Pages receive `params.mode`; authorization remains server-side.
- Approve rule (declarative approval convergence, see `../approval-flow-patterns.md`):
  - `optParam` is an object or JSON text; a nonempty `approve.mode` turns this node into an
    approval step: `{"mode":"form","approve":{"mode":"S","reject":"route"}}`.
  - `approve.mode`: `S` unanimous / `O` or-sign / `W` vote (requires `param`) /
    `L` layered (requires `param` = ordered list variable or literal comma-separated users) /
    `F` free chain (`param` selects the first approver; when omitted, the node's normal
    assignment must resolve that person).
  - Optional `approve` fields: `reject` (`end` default / `toStart` / `toPrev` / `route`),
    `dedup` (defaults true for S/O/W/F), `allowBlankSubmit`, `opinionRequired`,
    `maxChainLength` (L/F), `urge.dailyLimit` (positive integer). L merges adjacent duplicate
    users but retains non-adjacent review rounds and stops the remaining list on rejection.
  - `noticeType: "R"` adds result notification on pass/veto convergence
    (initiator + all approvers so far).
  - The C node has at most one outgoing edge. For outcome routing, connect it
    unconditionally to a `branch`; branch exits use
    `"_approveResult_<nodeCode> == 'agree'"` and `"else"` (or an explicit reject condition).
    Both paths are required for `approve.reject: "route"`; bare `_approveResult` is not
    available to that downstream branch. See `../approval-flow-patterns.md` for macro topology.

## `auto`

- Purpose: automatic business operation without manual handling.
- Node `type`: `auto`.
- `properties.nodeType`: `D`.
- Default properties:
  - `noticeType`: `N`.
  - `type`: `auto`.
- `optType` values:
  - `N`: no operation.
  - `S`: script; requires `optParam`.
  - `M`: broadcast message; requires `messageCode` and `optParam`.
  - `C`: API call; requires `optCode`. If `optCode` is set, also set `optParam`.
  - `B`: business bean; requires `optBean` and `optParam`.

## `child`

- Purpose: invoke a subflow.
- Node `type`: `child`.
- `properties.nodeType`: `S`.
- Default properties:
  - `noticeType`: `N`.
  - `type`: `child`.
  - `limitType`: `N`.
  - `expireOpt`: `O`.
- Required fields:
  - `subFlowCode`: target flow id/file option value.
  - `optParam`: operation parameters when `subFlowCode` is set.

## `synchro`

- Purpose: synchronization wait point.
- Node `type`: `synchro`.
- `properties.nodeType`: `E`.
- Default properties:
  - `type`: `synchro`.
- `optType` values:
  - `T`: sync by time; requires `syncTimeDesc`.
  - `M`: sync by message; requires `messageCode`.
- `optParam` is required when `optType` is set.

## `end`

- Purpose: workflow termination.
- Node `type`: `end`.
- `properties.nodeType`: `F`.
- Validation: at least one end node per workflow.
