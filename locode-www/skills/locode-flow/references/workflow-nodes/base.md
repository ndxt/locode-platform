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
  - `optCode`: approval handling page id or file option value.
  - `optRunType`: `A` for specified person/role assignment, `B` for dynamic assignment.
  - `roleType`: approver role category.
- Role fields:
  - `roleType: "NO"` requires no role code, but use it only when explicitly requested.
  - `roleType: "EN"` requires `powerExp`.
  - Other non-empty `roleType` values require `roleCode`.
- Deadline fields:
  - If `limitType` is not `N`, set `timeLimit`.
  - If `expireOpt` is not `O`, set `warningParam`.
  - If `expireOpt` is `A`, set `expireCallApi` to an API id/file option value.

## `auto`

- Purpose: automatic business operation without manual handling.
- Node `type`: `auto`.
- `properties.nodeType`: `D`.
- Default properties:
  - `noticeType`: `N`.
  - `type`: `auto`.
- `autoRunType` values:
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
- `nodeSyncType` values:
  - `T`: sync by time; requires `syncTimeDesc`.
  - `M`: sync by message; requires `messageCode`.
- `optParam` is required when `nodeSyncType` is set.

## `end`

- Purpose: workflow termination.
- Node `type`: `end`.
- `properties.nodeType`: `F`.
- Validation: at least one end node per workflow.
