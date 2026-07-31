# Workflow Route Node Contracts

Use this reference after selecting route workflow nodes for `.flow.json`.

## Shared Route Shape

All route nodes use:

- `properties.nodeType`: `R`.
- `properties.type`: the same value as the node `type`.
- `properties.routerType`: the router code for the selected node.

## `branch`

- Purpose: route by condition.
- Node `type`: `branch`.
- `properties.routerType`: `D`.
- Use when the workflow has explicit conditional paths.

## `parallel`

- Purpose: split into parallel paths.
- Node `type`: `parallel`.
- `properties.routerType`: `H`.
- Use with a downstream `converge` when parallel paths must later join.

## `instance`

- Purpose: create multiple path instances by organization, user, or variable.
- Node `type`: `instance`.
- `properties.routerType`: `G`.
- Required `multiInstType` values:
  - `D`: by organization; requires `unitExp`.
  - `U`: by user; requires `unitExp` plus role assignment fields.
  - `V`: by variable; requires `optParam`.
- For `multiInstType: "U"`, use the same `roleType` / `roleCode` / `powerExp` rules as `commonly`.

## `converge`

- Purpose: join parallel or multi-instance paths.
- Node `type`: `converge`.
- `properties.routerType`: `E`.
- Required `convergeType` values:
  - `A`: all completed.
  - `R`: at least X paths completed; requires `convergeParam`.
  - `L`: at most X paths incomplete; requires `convergeParam`.
  - `V`: completion ratio reaches X; requires `convergeParam`.

## `youli`

- Purpose: flexible/free route.
- Node `type`: `youli`.
- `properties.routerType`: `R`.
- Use only when the process needs a loose routing point that is not a normal branch, parallel split, or convergence.
