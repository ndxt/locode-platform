# SQL Query Detail

Use this for one-row SQL details, especially custom joins or physical-only tables.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "querySql": "select u.user_code as userCode, u.user_name as userName, u.status from users u where u.user_code = :userCode",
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
- Keep public request params semantic and stable, such as `userCode`.
- Do not use metadata filter suffixes such as `userCode_eq` in SQL `queryParams`.
