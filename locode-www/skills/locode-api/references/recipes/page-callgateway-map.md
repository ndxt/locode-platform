# Page callGateway Map Recipe

Use this when wiring PageSchema methods to Gateway API documents. Replace sample ids
with the actual API file ids.

## Page method to API map

| Page method                             | API type     | Sample id  | Request field | Expected result         |
| --------------------------------------- | ------------ | ---------- | ------------- | ----------------------- |
| `query`                                 | list query   | `9f1b6a72` | `params`      | `{ objList, pageDesc }` |
| `loadDetail` / `fetchDetail`            | detail query | `4d8c2e5f` | `params`      | one object              |
| `handleSubmit`                          | save         | `e7a30b91` | `data`        | saved object or result  |
| `handleDeleteRow` / `handleBatchDelete` | delete       | `6c5f8d20` | `params`      | delete metadata         |

## Page action shapes

These snippets are PageSchema action expressions. Page actions may use `{{ ... }}`. Gateway
`.api.json` node configs must not use this syntax; use `references/value-expressions.md` with
`variable`, `template`, `=expression`, or `${expression}` instead.

```json
{
  "type": "callGateway",
  "gatewayFileId": "9f1b6a72",
  "params": "{{ Object.assign({}, state.filterValues, state.pagination) }}"
}
```

```json
{
  "type": "callGateway",
  "gatewayFileId": "e7a30b91",
  "data": "{{ params.values }}"
}
```

## Rules

- `gatewayFileId` must be the target API document's real 8-character lowercase hex id.
- GET-like query/detail APIs normally use action `params`.
- Save APIs normally use action `data`, which becomes `__request_body`.
- DELETE APIs normally use action `params`, which becomes `__request_params`.
- List query `pageDesc` uses `pageNo`, `pageSize`, and `totalRows`; do not map it as `current` or `total`.
- When payload fields come from DB metadata, `params` and `data` keys are metadata column `propertyName` values. Example: a form field for `{ "name": "USER_CODE_ABC", "propertyName": "userCodeAbc" }` submits `{ "userCodeAbc": ... }`.
- Keep API ids stable because pages store them as static references.
