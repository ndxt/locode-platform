# List Query Method Recipe

Use this for the list page `methods.query`. Replace the sample `gatewayFileId` with
the actual list-query API id.

## Method

```json
{
  "params": ["filters", "pagination", "sorter"],
  "body": [
    { "type": "setState", "key": "loading", "value": true },
    {
      "type": "callGateway",
      "gatewayFileId": "9f1b6a72a001",
      "params": "{{ Object.assign({}, params.filters || state.filterValues, { pageNo: (params.pagination || state.pagination).pageNo, pageSize: (params.pagination || state.pagination).pageSize }, ((params.sorter || state.sorter).sort && (params.sorter || state.sorter).order ? { sort: (params.sorter || state.sorter).sort, order: (params.sorter || state.sorter).order } : {})) }}",
      "onSuccess": [
        { "type": "setState", "key": "tableData", "value": "{{ response.objList || [] }}" },
        {
          "type": "setState",
          "key": "pagination",
          "value": "{{ Object.assign({}, state.pagination, params.pagination || {}, response.pageDesc || {}) }}"
        }
      ],
      "onError": [
        { "type": "message", "level": "error", "content": "{{ '查询失败: ' + error.message }}" }
      ],
      "onFinally": [{ "type": "setState", "key": "loading", "value": false }]
    }
  ]
}
```

## Rules

- Keep `loading` cleanup in `onFinally`.
- GET query APIs may omit `method`; any non-GET query API must set `callGateway.method` to the exact target API method.
- Query APIs should return `{ objList, pageDesc }` as the API `data` payload; applications runtime
  unwraps backend `{ code, data, message }` before `onSuccess`, so page expressions read
  `response.objList` and `response.pageDesc`. See `locode-api/references/recipes/response-shapes.md`.
- `pageDesc` fields are `pageNo`, `pageSize`, and `totalRows`. Do not generate `current` or `total` in page state.
- Backend `pageDesc` field names are fixed. Do not ask the API/Gateway to return `current` or `total`, and do not convert `response.pageDesc` into those names when writing `state.pagination`.
- Send only `pageNo/pageSize` from pagination to the Gateway query params; do not send `totalRows`.
- Standard list sorting sends backend `sort/order`; do not send `field/order`.
- `state.sorter` should be `{ sort: "", order: "" }` when there is no default sort, or `{ sort: "<field>", order: "asc|desc" }` when the API has a default sort.
- Write AntD `sorter.field/order` into `state.sorter`, converting AntD `order` from `ascend/descend` to backend `asc/desc`.
- Pass filters and pagination through `params`, not direct fetch actions.
- For custom API response shapes, adapt only the two `onSuccess` assignments.

For optional workspace titles, dirty declarations and save-to-list data refresh, read [workspace tabs](skill://locode-page/references/workspace-tabs.md). Existing routes and embedded Model callbacks remain valid.
