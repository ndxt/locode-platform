# List Shell Recipe

Use this only when the template generator cannot cover a custom list page. For standard
backend lists, prefer `scripts/generate-page-template.mjs` with `pageKind: "list"`.
The final output must still be one complete PageSchema JSON file.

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
  "component": "Container",
  "props": {
    "direction": "column",
    "gap": 16,
    "style": {
      "background": "#f5f7fa",
      "padding": 24,
      "minHeight": "100%",
      "boxSizing": "border-box"
    }
  },
  "children": [
    {
      "id": "search-card",
      "component": "Card",
      "props": {
        "size": "small",
        "variant": "borderless",
        "style": { "width": "100%", "borderRadius": 8, "border": "1px solid #edf0f5" }
      },
      "children": []
    },
    {
      "id": "table-card",
      "component": "Card",
      "props": {
        "variant": "borderless",
        "style": {
          "width": "100%",
          "flex": "1 1 auto",
          "minHeight": 0,
          "borderRadius": 8,
          "border": "1px solid #edf0f5"
        }
      },
      "children": [
        {
          "id": "table-toolbar",
          "component": "Flex",
          "props": {
            "justify": "space-between",
            "align": "center",
            "gap": 12,
            "wrap": "wrap",
            "style": { "marginBottom": 12 }
          },
          "children": []
        },
        {
          "id": "table-region",
          "component": "Flex",
          "props": {
            "vertical": true,
            "style": { "width": "100%", "minHeight": 0, "overflow": "hidden" }
          },
          "children": [
            {
              "id": "table",
              "component": "Table",
              "props": {
                "rowKey": "id",
                "loading": "{{ state.loading }}",
                "dataSource": "{{ state.tableData }}",
                "pagination": "{{ state.pagination }}",
                "size": "small",
                "tableLayout": "fixed",
                "scroll": { "x": "max-content" },
                "columns": []
              }
            }
          ]
        }
      ]
    }
  ]
}
```

## Rules

- Add real business columns to `Table.props.columns`.
- Place search fields inside `search-card`; omit `search-card` only when there are no filters.
- Place toolbar title, summary, add/batch/import/export buttons inside `table-toolbar`.
- Add `table-row-actions.md` when rows need view, edit, or delete operations.
- Do not set `pagination.showTotal` to a boolean.
- Do not place `search-card`, toolbar, and table card as horizontal siblings.
