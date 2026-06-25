# Page callGateway Map Recipe

Use this when wiring PageSchema methods to Gateway API documents. Replace sample ids
with the actual API file ids.

## Page method to API map

| Page method                  | API type     | Sample id      | Request field | Method rule         | Expected result         |
| ---------------------------- | ------------ | -------------- | ------------- | ------------------- | ----------------------- |
| `query`                      | list query   | `9f1b6a72a001` | `params`      | omit or `GET`       | `{ objList, pageDesc }` |
| `loadDetail` / `fetchDetail` | detail query | `4d8c2e5fa004` | `params`      | omit or `GET`       | one object              |
| `handleSubmit`               | save         | `e7a30b91a002` | `data`        | explicit `POST`     | saved object or result  |
| `handleDeleteRow`            | destructive  | `6c5f8d20a003` | `params`      | exact target method | operation metadata      |
| explicit batch delete        | destructive  | `6c5f8d20a003` | `data/params` | exact target method | operation metadata      |

## Page action shapes

These snippets are PageSchema action expressions. Page actions may use `{{ ... }}`. Gateway
`.api.json` node configs must not use this syntax; use `references/value-expressions.md` with
`variable`, `template`, `=expression`, or `${expression}` instead.

```json
{
  "type": "callGateway",
  "gatewayFileId": "9f1b6a72a001",
  "params": "{{ Object.assign({}, state.filterValues, state.pagination) }}"
}
```

```json
{
  "type": "callGateway",
  "gatewayFileId": "e7a30b91a002",
  "method": "POST",
  "data": "{{ params.values }}"
}
```

```json
{
  "type": "callGateway",
  "gatewayFileId": "6c5f8d20a003",
  "method": "DELETE",
  "params": "{{ { userCode: params.record.userCode } }}"
}
```

## Rules

- `gatewayFileId` must be the target API document's real 12-character lowercase hex id.
- Page `callGateway` defaults to GET. If the target API `meta.taskType` is `P`, `U`, or `D`, set `method` to `POST`, `PUT`, or `DELETE` explicitly.
- GET-like query/detail APIs normally use action `params`.
- Save APIs normally use action `data`, which becomes `__request_body`.
- POST save/enable/disable/destructive APIs that read `__request_body` must use action `data` and `method: "POST"`.
- DELETE APIs that read query parameters normally use action `params` and `method: "DELETE"`; do not omit `method` for DELETE.
- Ordinary CRUD delete is single-row by default and passes the real primary key, for example
  `{ userCode: params.record.userCode }`; use `id` only when the metadata primary key is actually
  `id`. Batch delete payloads are opt-in and should use primary-key object rows unless the API
  explicitly accepts `{ ids }`.
- List query `pageDesc` uses `pageNo`, `pageSize`, and `totalRows`; do not map it as `current` or `total`.
- When payload fields come from DB metadata, `params` and `data` keys are metadata column `propertyName` values. Example: a form field for `{ "name": "USER_CODE_ABC", "propertyName": "userCodeAbc" }` submits `{ "userCodeAbc": ... }`.
- Keep API ids stable because pages store them as static references.
