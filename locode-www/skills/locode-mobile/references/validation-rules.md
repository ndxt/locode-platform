# Locode Mobile Validation Rules

Use these rules to interpret validation output or to manually validate files when script execution is
unavailable.

## Manual Rules

- JSON parses and is an object.
- Page includes string `id`, string `name`, and `body`.
- New mobile page ids are 8-character lowercase hex strings.
- New `.mobile.json` pages set top-level `surface` to `"mobile"`.
- Top-level viewport is a phone-sized content viewport; default recommendation is
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }`, with content height measured
  automatically.
- Component ids are present and unique across body, dialogs, slots, prop-node content, and nested
  render nodes.
- `watchers`, when present, is an array.
- `dialogs`, when present, is an array of SchemaNodes, not an object dictionary.
- `methods.*.body` values are arrays.
- `callGateway.gatewayFileId` and static `Model.props.fileId` values are 8-character lowercase hex
  ids unless they are explicit dynamic expressions.
- Component ActionChain arrays are not placed under event-like `props` keys.
- Styles are JSON objects or expressions, not stringified object literals.
- Form fields collected by `Form` have `Form.Item.props.name`.
- List pagination state keeps backend shape `pageNo/pageSize/totalRows`.
- Mobile visual components come from `references/components/index.md`.
- PC-only components are absent from new mobile pages unless the user explicitly requested a
  transitional migration artifact and the limitation is documented.

## Known Limits

The current mobile skill validates structure and common mobile composition rules. It does not prove
runtime API availability, design polish, or every official Ant Design Mobile prop nuance. Read the
specific component contract and official document when a component API matters.
