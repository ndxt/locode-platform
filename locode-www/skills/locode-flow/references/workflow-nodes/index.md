# Workflow Node Index

Use this index before choosing nodes for standalone workflow `.flow.json` documents.

## Base Nodes

Read `workflow-nodes/base.md` when using any of these nodes:

- `start`: workflow entry. Each workflow should have exactly one.
- `commonly`: user interaction or approval task; approval steps carry the declarative
  `optParam.approve` rule (see `../approval-flow-patterns.md`).
- `auto`: automatic business operation.
- `child`: subflow invocation.
- `synchro`: synchronization wait point.
- `end`: workflow termination. Each workflow needs at least one.

## Route Nodes

Read `workflow-nodes/route.md` when using any of these nodes:

- `branch`: conditional branch.
- `parallel`: parallel split.
- `instance`: multi-instance routing.
- `converge`: convergence after parallel or multi-instance paths.
- `youli`: flexible/free routing.

## Selection Rules

- Use `start -> commonly -> end` for a simple approval.
- Add route nodes only when the user describes conditional, parallel, multi-person, convergence, or flexible routing requirements.
- Do not use PageSchema Action nodes such as `callGateway`, `tryCatch`, or `setState` inside `.flow` `nodes`.
