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
    "default": { "pageNo": 1, "pageSize": 20, "totalRows": 0 }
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
      "height": "100%",
      "minHeight": "100%",
      "overflow": "hidden",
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
        "style": {
          "width": "100%",
          "flex": "0 0 auto",
          "borderRadius": 8,
          "border": "1px solid #edf0f5"
        }
      },
      "children": []
    },
    {
      "id": "table-card",
      "component": "Card",
      "props": {
        "variant": "borderless",
        "styles": {
          "body": {
            "height": "100%",
            "display": "flex",
            "flexDirection": "column",
            "flex": 1,
            "minHeight": 0,
            "overflow": "hidden"
          }
        },
        "style": {
          "width": "100%",
          "flex": "1 1 auto",
          "minHeight": 0,
          "display": "flex",
          "flexDirection": "column",
          "overflow": "hidden",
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
            "style": { "flex": "0 0 auto", "marginBottom": 12 }
          },
          "children": []
        },
        {
          "id": "table-region",
          "component": "Flex",
          "props": {
            "vertical": true,
            "style": {
              "width": "100%",
              "flex": "1 1 auto",
              "minHeight": 0,
              "overflow": "hidden"
            }
          },
          "children": [
            {
              "id": "table",
              "component": "Table",
              "props": {
                "rowKey": "id",
                "loading": "{{ state.loading }}",
                "dataSource": "{{ state.tableData }}",
                "pagination": {
                  "current": "{{ state.pagination.pageNo }}",
                  "pageSize": "{{ state.pagination.pageSize }}",
                  "total": "{{ state.pagination.totalRows }}"
                },
                "size": "small",
                "tableLayout": "fixed",
                "className": "shenbi-runtime-table-fill",
                "style": {
                  "width": "100%",
                  "height": "100%",
                  "flex": "1 1 auto",
                  "minHeight": 0,
                  "display": "flex",
                  "flexDirection": "column"
                },
                "scroll": { "x": "max-content", "y": "calc(100% - 56px)" },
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
- Page state pagination must use `{ pageNo, pageSize, totalRows }`. `current` and `total` belong only in AntD Table/Pagination props, not in `state.pagination`.
- Map `Table.props.pagination.current` from `state.pagination.pageNo` and `Table.props.pagination.total` from `state.pagination.totalRows`.
- Do not bind `Table.props.pagination` directly to `"{{ state.pagination }}"`; AntD Table will ignore backend-shaped `pageNo/totalRows` and the total page count will be wrong.
- Backend `pageDesc` already returns `pageNo/pageSize/totalRows`; keep those field names in state and only translate at the Table prop boundary.
- Place search fields inside `search-card`; omit `search-card` only when there are no filters.
- Place toolbar title, summary, add/batch/import/export buttons inside `table-toolbar`.
- Add `table-row-actions.md` when rows need view, edit, or delete operations.
- Do not set `pagination.showTotal` to a boolean.
- Do not place `search-card`, toolbar, and table card as horizontal siblings.
- Keep the full-height chain intact: root has `height: "100%"` and `overflow: "hidden"`, search-card is `flex: "0 0 auto"`, table-card is a flex column with `overflow: "hidden"`, `table-card.props.styles.body` is also a full-height flex column, table-region flexes with `minHeight: 0`, and Table sets `style.height: "100%"` plus `scroll.y`.
