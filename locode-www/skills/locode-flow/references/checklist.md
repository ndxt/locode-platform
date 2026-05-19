# Locode Flow Checklist

Use this checklist before finalizing workflow JSON.

## Page ActionChain

- Flow is placed in the correct PageSchema location: method, lifecycle, watcher, or datasource callback.
- ActionChain is an array.
- Every action has a known `type` from `references/nodes/index.md`.
- Detailed Action node contracts were read only for the action types actually used.
- Required action fields are present.
- Nested chains use the contract-defined fields, such as `then`, `else`, `body`, `catch`, `finally`, `onSuccess`, `onError`, `onFinally`, `onOk`, or `actions`.
- Static `callGateway.gatewayFileId` values are 8-character lowercase hex API ids.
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
- Generated `.flow` document id is an 8-character lowercase hex id unless preserving an imported backend `flowCode`.
- Nodes use only workflow node types from `references/workflow-nodes/index.md`.
- Start node appears exactly once and end node appears at least once.
- Edges use `startNodeId` and `endNodeId` that reference existing node ids.
- Simple approval uses `start -> commonly -> end`.
- Approval `commonly.properties.optCode` points to the approval handling page id/file option value.
- Approval `commonly` node has `optRunType`, `roleType`, and the required `roleCode` or `powerExp`.
- If the user did not specify approver assignment, ask for it before generating the `.flow`.
