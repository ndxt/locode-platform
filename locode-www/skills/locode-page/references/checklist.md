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
- List page Tables that expose row operations have an operation column in `Table.props.columns[]` with a `render` node. Do not leave an empty column titled `操作`.
- Row operation buttons appear inside the operation column render node, usually ordered `详情` / `编辑` / `删除`, with destructive actions last.
- Table `pagination.showTotal` is omitted or a `JSFunction`, never `true` or `false`.
- List page opens form/detail through `dialogs`.
- Dialog children use `component: "Model"`.
- `Model.props.fileId` references the child page id.
- Form page accepts `params.id` and has `handleSubmit`.
- Form `onFinish` calls `handleSubmit`.
- Form pages embedded by a parent Modal expose `submitFromDialog`, emit `save` after successful save, and do not include visible save/cancel buttons in the form body unless the user explicitly asks for them.
- Parent Modal footers own save/cancel by default; Modal `onOk` calls the nested Model with `callModuleMethod`, and `Model.events.onSave` closes the Modal and refreshes the list.
- Detail page accepts `params.id` and loads detail.
- Detail, dashboard, and activity pages that show latest activity, logs, update records, progress records, or approval opinions use `Timeline` / `Timeline.Item` rather than empty Cards or plain text placeholders.
- Visible backend/admin pages have a themed page shell, panels/cards, density, spacing, and visual hierarchy from `locode-page-theme`.
- `style` and `props.style` values are JSON objects, not stringified object literals such as `"{ marginBottom: 16 }"`.
- Destructive row actions use `confirm`.
- Output is JSON only unless the user asked for other artifacts.
