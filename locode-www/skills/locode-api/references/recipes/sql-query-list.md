# SQL Query List

Use this for cross-table, physical-only, aggregate, or custom list queries that metadata `query`
cannot express.

## Minimal Config

```json
{
  "databaseId": "<bound-data-service-id>",
  "querySql": "select u.user_code as userCode, u.user_name as userName from users u where 1=1 [:(like)userName| and u.user_name like :userName] order by u.add_time desc",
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

- Use physical table/column names in SQL and alias output columns to API-friendly names.
- Put each request-bound SQL parameter in `queryParams`.
- For paging, include `pageNo` and `pageSize` in `queryParams`; current backend reads paging from
  the final SQL parameter map.
- Prefer fixed `order by`. Only use dynamic ordering after explicit whitelist or fixed mapping.
- Return shape with `isReturnPageInfo: true` is `{ objList, pageDesc }`.
