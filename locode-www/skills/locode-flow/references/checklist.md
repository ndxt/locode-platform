# Locode Flow Checklist

Use this checklist before finalizing workflow JSON.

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
