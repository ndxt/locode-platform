# Locode Page Checklist

Use this checklist before finalizing page JSON.

- Page has stable `id` and user-facing `name`.
- Page has `body` as an object or array.
- Component choices were made from `references/components/index.md`.
- Detailed component contracts were read only for the components actually used.
- State fields have useful defaults.
- Methods use action chains and avoid duplicated inline logic.
- `callGateway` actions include `gatewayFileId`.
- List page has `query` and table data state.
- List page opens form/detail through `dialogs`.
- Dialog children use `component: "Model"`.
- `Model.props.fileId` references the child page id.
- Form page accepts `params.id` and has `handleSubmit`.
- Form `onFinish` calls `handleSubmit`.
- Detail page accepts `params.id` and loads detail.
- Destructive row actions use `confirm`.
- Output is JSON only unless the user asked for other artifacts.
