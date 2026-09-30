# SQL Query Detail

Use this for one-row SQL details, especially custom joins or physical-only tables.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "querySql": "select u.user_code, u.user_name, u.status from users u where u.user_code = :userCode",
  "queryParams": {
    "userCode": { "__type__": "template", "value": "${__request_params.userCode}" }
  },
  "isAppendRequestParams": false,
  "firstRowAsObject": true
}
```

## Rules

- Use `firstRowAsObject: true` for detail APIs that return one object.
- SQL text uses named params like `:userCode`; Gateway request roots appear only in `queryParams`.
- Do not alias normal `snake_case` result columns to camelCase; `Gateway.SqlQuery` performs that
  conversion automatically.
- Keep public request params semantic and stable, such as `userCode`.
- Do not use metadata filter suffixes such as `userCode_eq` in SQL `queryParams`.
- If `firstRowAsObject` is omitted or false, the backend stores an array and callers must use
  `${node_sql[0].fieldName}` plus `node_sql.size > 0`. For one-row branch/detail logic, prefer
  `firstRowAsObject: true`.
