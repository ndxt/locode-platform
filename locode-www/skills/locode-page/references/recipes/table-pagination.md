# Table Pagination Recipe

Use this when the Table has server-side pagination, sorting, or filtering.

## Method

```json
{
  "params": ["pagination", "filters", "sorter", "extra"],
  "body": [
    {
      "type": "setState",
      "key": "pagination",
      "value": "{{ Object.assign({}, state.pagination, { pageNo: params.pagination?.current || 1, pageSize: params.pagination?.pageSize || state.pagination.pageSize }) }}"
    },
    {
      "type": "callMethod",
      "name": "query",
      "params": {
        "filters": "{{ Object.assign({}, state.filterValues, params.filters || {}) }}",
        "pagination": "{{ Object.assign({}, state.pagination, { pageNo: params.pagination?.current || 1, pageSize: params.pagination?.pageSize || state.pagination.pageSize }) }}"
      }
    }
  ]
}
```

## Table event

Place this object under `Table.events`, not under `Table.props`.

```json
{
  "onChange": [
    {
      "type": "callMethod",
      "name": "handleTableChange",
      "params": {
        "pagination": "{{ event[0] }}",
        "filters": "{{ event[1] }}",
        "sorter": "{{ event[2] }}",
        "extra": "{{ event[3] }}"
      }
    }
  ]
}
```

## Rules

- Table `onChange` receives multiple arguments, so read them from `event[0]` through `event[3]`.
- `event[0]` is AntD pagination and uses `current/pageSize`; immediately convert `current` to page state `pageNo`.
- Page state pagination must use `{ pageNo, pageSize, totalRows }`; never write `state.pagination.current` or `state.pagination.total`.
- Do not generate `Table.props.onChange` with an ActionChain array. Component callbacks belong in `events`.
- Keep server pagination in page state, then call `query`.
- If sorting is persisted, add a `sorter` state field and write it in this method.
