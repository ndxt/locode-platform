# List Shell Recipe

Use this as the minimal list page frame before adding search, row actions, dialogs,
or batch behavior. The final output must still be one complete PageSchema JSON file.

## State

```json
{
  "loading": { "type": "boolean", "default": false },
  "tableData": { "type": "array", "default": [] },
  "pagination": {
    "type": "object",
    "default": { "current": 1, "pageSize": 20, "total": 0 }
  },
  "filterValues": { "type": "object", "default": {} }
}
```

## Lifecycle

```json
{
  "onMount": [{ "type": "callMethod", "name": "query" }]
}
```

## Body skeleton

```json
{
  "id": "root",
  "component": "Flex",
  "props": {
    "vertical": true,
    "gap": 16,
    "style": { "height": "100%", "minHeight": 0, "padding": 8, "boxSizing": "border-box" }
  },
  "children": [
    {
      "id": "list-actions",
      "component": "Flex",
      "props": { "justify": "space-between", "align": "center", "style": { "flex": "none" } },
      "children": []
    },
    {
      "id": "table-region",
      "component": "Flex",
      "props": {
        "vertical": true,
        "flex": "1 1 auto",
        "style": { "minHeight": 0, "overflow": "hidden" }
      },
      "children": [
        {
          "id": "table",
          "component": "Table",
          "props": {
            "rowKey": "id",
            "loading": "{{ state.loading }}",
            "dataSource": "{{ state.tableData }}",
            "bordered": true,
            "pagination": "{{ state.pagination }}",
            "scroll": { "x": "max-content", "y": "100%" },
            "style": { "height": "100%" },
            "columns": []
          }
        }
      ]
    }
  ]
}
```

## Rules

- Add real business columns to `Table.props.columns`.
- Add `list-search-form.md` before the table region when the page has filters.
- Add `table-row-actions.md` when rows need view, edit, or delete operations.
- Do not set `pagination.showTotal` to a boolean.
