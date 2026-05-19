# Approval Flow Patterns

Use this reference when the user explicitly needs approval, workflow approval, pending approval, or approval handling.

## Required Business Files

An approval business output must include:

- A business list page for normal search and management.
- A form page for creating or editing the business record.
- A detail page for read-only display.
- A todo list page for pending approval tasks.
- An approval handling page for approve/reject/submit handling.
- A `<业务>流程.flow.json` workflow definition.

Create DB metadata for custom business data by default unless the user rejects it. Menu entries belong to the root `菜单.menu.json` application menu; do not create a separate workflow menu file. Do not create built-in approval runtime metadata or built-in approval APIs.

## File Relationships

- Business list page opens form/detail pages through Modal/Drawer `Model`.
- Todo list page opens the approval handling page through Modal/Drawer `Model`.
- Form page saves the business record and may start or submit a workflow only when the requested business process requires it.
- Approval handling page loads the business detail, presents approve/reject inputs, and uses integrated approval/workflow capability or custom Gateway workflow APIs only when the user requested custom workflow operations.
- `.flow` `commonly.properties.optCode` points to the approval handling page id or workspace file option value.
- The root `菜单.menu.json` points to visible list and todo entry pages. Keep the approval handling page hidden or nested unless direct navigation is requested.
- Do not point a menu entry to the `.flow.json` workflow definition. The flow definition is opened by the workflow editor panel/canvas.

## Minimal Approval Workflow

Use this graph when the user asks for a simple one-step approval:

```text
node-start(start) -> node-approve(commonly) -> node-end(end)
```

Required interaction node properties:

- `nodeName`: readable approval step name, such as `部门审批`.
- `nodeType`: `C`.
- `noticeType`: `N` unless notification is requested.
- `type`: `commonly`.
- `limitType`: `N` unless a deadline is requested.
- `expireOpt`: `O` unless deadline handling is requested.
- `optCode`: approval handling page id or file option value.
- `optRunType`: `A` for specified person/role assignment, `B` for dynamic assignment.
- `roleType`: approver role type. Ask the user when it is not specified.
- `roleCode` or `powerExp`: required according to `roleType`.

Do not use `roleType: "NO"` unless the user explicitly asks for no role assignment.

## Multi-Step Approval

Use multiple `commonly` nodes when the user names several approval levels. Add `branch`, `parallel`, `instance`, `converge`, or `youli` only when the business process actually needs conditional, parallel, multi-instance, convergence, or flexible routing behavior.

## Custom Workflow APIs

Gateway workflow nodes such as `create-flow`, `submit-flow`, `task-list`, `task-manager`, `flow-runtime`, `flow-dispatch`, `flow-status`, and `flow-script` belong to `locode-api`, not this `.flow` document contract. Use them only when the user asks for custom workflow operation APIs.
