# Workflow Flow Document Schema

Use this reference before writing or reviewing standalone approval/workflow `.flow.json` files.

## File Identity

- Local file suffix: `.flow.json`.
- Web/IndexedDB file type: `flow`.
- Top-level `type`: `workflow-flow`.
- Generated `id`: 12-character lowercase hex short UUID.
- Preserve an imported backend `flowCode` only when the existing project already depends on that code.

## Top-Level Shape

```json
{
  "id": "4f8a91c2a00a",
  "name": "考勤审批流程",
  "type": "workflow-flow",
  "attrs": {
    "flowName": "考勤审批流程",
    "flowTag": "attendance-approval",
    "expireOpt": "O",
    "flowDesc": "考勤审批业务流程"
  },
  "nodes": [],
  "edges": [],
  "variables": [],
  "stages": [],
  "roles": [],
  "organizes": [],
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

`variables`, `stages`, `roles`, `organizes`, and `viewport` are optional, but include empty arrays in generated examples when they clarify that the workflow intentionally has no custom resources.

## Node Shape

```json
{
  "id": "node-approve",
  "type": "commonly",
  "x": 360,
  "y": 120,
  "properties": {
    "nodeName": "审批处理",
    "nodeType": "C",
    "noticeType": "N",
    "type": "commonly",
    "limitType": "N",
    "expireOpt": "O",
    "optCode": "6e3d9a21a017",
    "optType": "A",
    "roleType": "EN",
    "powerExp": "hasRole('attendance-approver')"
  }
}
```

- `id` is a readable graph-local id; it does not need the 12-character document-id rule.
- `type` must be one of the workflow node types in `workflow-nodes/index.md`.
- `x` and `y` must be numbers.
- `properties.nodeType` should match the selected workflow node contract.
- Route nodes should also set `properties.routerType` according to their contract.

## Edge Shape

```json
{
  "id": "edge-start-approve",
  "startNodeId": "node-start",
  "endNodeId": "node-approve",
  "type": "customLine",
  "properties": {
    "transName": "提交审批"
  }
}
```

- `startNodeId` and `endNodeId` must reference existing node ids.
- `properties.transName` is optional but recommended when the transition has business meaning.
- Use `startNodeId` / `endNodeId` in generated JSON. The editor may accept `source` / `target` aliases, but generated files should use the canonical persisted fields.

## Minimal Approval Flow

A minimal approval workflow contains exactly one `start`, at least one `commonly`, and at least one `end` node:

```text
start -> commonly -> end
```

The `commonly` node's `optCode` must point to the approval handling page. If the user did not specify the approver role, ask for it before generating the workflow.
