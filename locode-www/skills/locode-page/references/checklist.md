# Locode Page Checklist

Use this checklist before finalizing page JSON.

- Page has stable 8-character lowercase hex `id` and user-facing `name`.
- Static `Model.props.fileId` and `callGateway.gatewayFileId` references use 8-character lowercase hex ids.
- Page has `body` as an object or array.
- Page root layout has default padding, usually `props.style.padding: 8`.
- Every component node has a stable page-local `id`, including nodes inside table column renderers.
- Component choices were made from `references/components/index.md`.
- Detailed component contracts were read only for the components actually used.
- State fields have useful defaults.
- Page input defaults live in `params`; page input types and descriptions live in `paramsSchema`.
- Methods use action chains and avoid duplicated inline logic.
- `callGateway` actions include `gatewayFileId`.
- List page has `query` and table data state.
- List page Table sets `props.bordered: true`.
- Table `pagination.showTotal` is omitted or a `JSFunction`, never `true` or `false`.
- List page opens form/detail through `dialogs`.
- Dialog children use `component: "Model"`.
- `Model.props.fileId` references the child page id.
- Form page accepts `params.id` and has `handleSubmit`.
- Form `onFinish` calls `handleSubmit`.
- Detail page accepts `params.id` and loads detail.
- Destructive row actions use `confirm`.
- Output is JSON only unless the user asked for other artifacts.
