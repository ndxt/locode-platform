# Metadata Query List Shared Recipe

Use this for single-table list APIs backed by a metadata `query` node.

## Required Config

- `queryType`: `list`.
- `isReturnPageInfo`: `true`.
- `isAppendRequestParams`: `false`.
- `tableId`: target table context `metadataTableId`.
- `queryParams`: explicit filters only. Generate keys from metadata `propertyName` and the required
  filter suffix/pretreat labels.
- Pagination must be written both in `queryParams.pageNo/pageSize` and in the node's independent
  `pageNo/pageSize` config.

## Minimal Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "list",
  "queryParams": {
    "pageNo": {
      "__type__": "template",
      "value": "=if(__request_params.pageNo == null, 1, __request_params.pageNo)"
    },
    "pageSize": {
      "__type__": "template",
      "value": "=if(__request_params.pageSize == null, 20, __request_params.pageSize)"
    }
  },
  "isAppendRequestParams": false,
  "pageNo": {
    "__type__": "template",
    "value": "=if(__request_params.pageNo == null, 1, __request_params.pageNo)"
  },
  "pageSize": {
    "__type__": "template",
    "value": "=if(__request_params.pageSize == null, 20, __request_params.pageSize)"
  },
  "isReturnPageInfo": true
}
```

## Generation Rules

- Keep API params semantic, such as `userName`, `status`, `pageNo`, `pageSize`.
- Move filter semantics into `queryParams`, such as `(like)userName_lk` or `status_eq`.
- Use backend template syntax from `references/value-expressions.md`.
- Do not expose backend filter keys like `(like)userName_lk` as public API request params.
- Metadata list responses use `pageDesc.pageNo`, `pageDesc.pageSize`, and `pageDesc.totalRows`.
- After this shared recipe, read exactly the needed scenario recipe:
  `metadata-query-list-basic.md`, `metadata-query-list-like.md`, `metadata-query-list-range.md`,
  `metadata-query-list-group.md`, or `metadata-query-list-sort.md`.
