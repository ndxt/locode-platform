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
        "expression": "${node_query_stock.stockNum >= __request_body.quantity}",
        "order": 1
      },
      {
        "id": "stock_empty",
        "name": "无库存",
        "expression": "${node_query_stock.stockNum == 0}",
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
- Use expression strings that the backend can evaluate through `BizModelJSONTransform`, for example
  `${node_query_stock.stockNum >= __request_body.quantity}`.
- Do not write `expression` on editor JSON edges. The editor generates backend edge `expression`
  and `stepOrder` during save.
- Do not use deprecated `stepOrder` in `branch.config.conditions[]`; use `order`.
