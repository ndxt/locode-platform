# SQL Query List

Use this for cross-table, physical-only, aggregate, or custom list queries that metadata `query`
cannot express.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "querySql": "select u.user_code, u.user_name from users u where 1=1 [userName:(like)userNameLike| and u.user_name like :userNameLike] order by u.add_time desc",
  "queryParams": {
    "userName": { "__type__": "template", "value": "${__request_params.userName}" },
    "pageNo": { "__type__": "template", "value": "${__request_params.pageNo}" },
    "pageSize": { "__type__": "template", "value": "${__request_params.pageSize}" }
  },
  "isAppendRequestParams": false,
  "isPaging": true,
  "isReturnPageInfo": true
}
```

## Rules

- Use physical table/column names in SQL. Do not alias normal `snake_case` columns to camelCase;
  `Gateway.SqlQuery` converts result keys such as `user_code` to `userCode` automatically.
- Use `AS snake_case` only for expressions, aggregates, or duplicate column names.
- Put each request-bound SQL parameter in `queryParams`.
- Keep the raw source key `userName` in `queryParams`. Translation creates the distinct SQL alias
  `userNameLike`; do not configure that alias again or pretreat a pattern already normalized upstream.
- This example binds paging only in `queryParams`. Top-level `pageNo`/`pageSize` are also supported;
  do not duplicate them. See [SQL query base](sql-query-base.md) for precedence and defaults.
- Prefer fixed `order by`. Only use dynamic ordering after explicit whitelist or fixed mapping.
- Return shape with `isReturnPageInfo: true` is `{ objList, pageDesc }`.
- Without page info, the return value is an array. Branch conditions should check
  `node_sql.size > 0`; for page-info queries, check `node_sql.objList.size > 0`.
