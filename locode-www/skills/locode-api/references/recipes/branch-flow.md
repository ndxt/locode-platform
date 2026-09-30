# Branch Flow

Use this when a Gateway API must choose between multiple downstream paths.

## Backend Behavior

- The backend branch executor reads conditions from outgoing backend edges: `expression` decides
  whether the edge matches, and `stepOrder` decides priority.
- Editor JSON keeps branch authoring data on `branch.config.conditions[]`; save/sync converts each
  condition to the matching backend edge by `sourceHandle`.

## Minimal Shape

```json
{
  "id": "node_branch_stock",
  "kind": "branch",
  "label": "判断库存",
  "config": {
    "conditions": [
      {
        "id": "stock_enough",
        "name": "库存足够",
        "expression": "node_query_stock.size > 0 && ${node_query_stock[0].stockNum} >= __request_body.quantity",
        "order": 1
      },
      {
        "id": "stock_empty",
        "name": "无库存",
        "expression": "node_query_stock.size == 0",
        "order": 2
      }
    ],
    "elseBranch": true
  }
}
```

Edges from this branch must use condition handles:

```json
[
  {
    "id": "edge_branch_stock_enough",
    "source": "node_branch_stock",
    "sourceHandle": "stock_enough",
    "target": "node_write_out",
    "targetHandle": "params"
  },
  {
    "id": "edge_branch_else",
    "source": "node_branch_stock",
    "sourceHandle": "else",
    "target": "node_return_error",
    "targetHandle": "result"
  }
]
```

## Rules

- Every condition needs a stable `id`, a readable `name`, a non-empty `expression`, and numeric
  `order`.
- Each expression must evaluate to boolean `true` or `false`; use comparisons or boolean functions
  instead of raw scalar values.
- Use expression strings that the backend can evaluate through `BizModelJSONTransform`. Read
  `expression-functions.md` for supported helpers such as `isempty`, `isnotempty`, `count`, `nvl`,
  and `if`.
- Default `sql-query` output is an array. Use `node_sql.size > 0` for existence and
  `${node_sql[0].fieldName}` for the first row; do not use `node_sql.fieldName` unless that SQL node
  sets `firstRowAsObject: true`.
- Paged SQL query with `isReturnPageInfo: true` returns `{ objList, pageDesc }`; branch expressions
  should use `node_sql.objList.size > 0` or `${node_sql.objList[0].fieldName}`.
- Do not write `expression` on editor JSON edges. The editor generates backend edge `expression`
  and `stepOrder` during save.
- Do not use deprecated `stepOrder` in `branch.config.conditions[]`; use `order`.
