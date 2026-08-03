# Metadata Query List Basic

Use this for list APIs with no filters or only simple exact filters.

## Config

Start from `metadata-query-list.md`. Keep pagination only in the independent paging fields. Add
exact filters only when the API needs them.

```json
{
  "queryParams": {
    "status_eq": {
      "__type__": "template",
      "value": "${__request_params.status}"
    }
  },
  "isAppendRequestParams": false,
  "pageNo": {
    "__type__": "template",
    "value": "${__request_params.pageNo}"
  },
  "pageSize": {
    "__type__": "template",
    "value": "${__request_params.pageSize}"
  }
}
```

## Rules

- For an unfiltered list, remove `status_eq` and keep `queryParams` empty or omitted.
- For exact filters, use metadata `propertyName` plus `_eq`.
- Keep public params semantic, such as `status`, not `status_eq`.
