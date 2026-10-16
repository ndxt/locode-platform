# Locode Flow Patterns

Use this reference before choosing the workflow shape.

## List Query

- Method name: `query`.
- Set `loading` before the async call.
- Use `callGateway` with the query API id.
- In `onSuccess`, write table rows and pagination state.
- Clear `loading` in `finally`.
- Use `tryCatch` when several actions must be cleaned up together.

## Load Detail

- Method name: `loadDetail` or `fetchDetail`.
- Accept the real primary-key param from the page or method call, such as `params.userCode`.
- Call the detail API with `callGateway`.
- In `onSuccess`, write `formData` or `detailData`.
- For detail pages, use a watcher on the real primary-key param with `immediate: true`.

## Submit

- Validate the form first with `validate`.
- Put Gateway save inside `validate.onSuccess`.
- Send form values through `callGateway.data`; the target POST/PUT API reads `__request_body`.
- Show success message, close the dialog or call parent refresh as needed.
- Wrap async steps with `tryCatch` and clear `submitting` in `finally`.

## Delete

- Start with `confirm`.
- Put delete Gateway call in `confirm.onOk`.
- Send the real primary-key payload, such as `{ userCode: record.userCode }`. Use batch payloads
  only when batch deletion was explicitly requested.
- On success, show a message and call `query`.

## Dialog Open/Close

- Use `modal` for Modal and `drawer` for Drawer.
- The `id` must match the target Modal/Drawer component id.
- Pass payload with `payload` and let the nested `Model` page receive it through params.

## Branch And Loop

- Use `condition` when a flow has a real `then` / `else` split.
- Use `loop` only for array iteration, and name `itemKey` / `indexKey` when nested expressions need readable names.
- Use `batch` when a nested group should be treated as one logical step.
- Use `debounce` / `throttle` for high-frequency events such as search inputs or resize-like triggers.

## Gateway Workflow Operations

Prefer the verified native business workflow integration described in `action-workflow.md` for
ordinary workflow operations. The query/submit CRUD patterns above do not require wrapping
native workflow start, approval, rejection or todo operations in separate Gateway APIs.

`create-flow`, `submit-flow`, `task-list`, `task-manager`, `flow-runtime`, `flow-dispatch`, `flow-status`, and `flow-script` are Gateway API nodes, not page Action nodes. Use them inside a necessary business save or explicitly requested custom Gateway workflow API; switch to `locode-api`, read `references/nodes/index.md`, then the matching `gateway-workflow` node contract. Their availability does not require generating a separate workflow wrapper or copying engine state/recovery logic into the business graph.

## Approval Workflow Files

When the user asks for approval, create a standalone `.flow.json` document in addition to page ActionChains. Use `approval-flow-patterns.md` for the required business file set and `flow-document-schema.md` for the persisted document shape.

- Keep page methods as ActionChain arrays.
- Keep approval process topology in `.flow.json` `nodes` and `edges`.
- The approval handling page is referenced from the workflow `commonly` node through `properties.optCode`.
- Ask for approver role or permission expression when it is not given.
