# List Page Recipe

Use for query tables, management lists, member management, audit lists, and record operations.

## Canonical Layout

List pages must be vertical. Do not place `search-card`, toolbar, and table panel as horizontal siblings.

Required shell:

1. Root `Container` with `direction: "column"`, neutral background, `gap: 16`, and page padding `16` or `24`.
2. Optional `search-card` full-width Card above the table panel.
3. Required `table-card` full-width Card below the search panel.
4. `table-card` contains `table-toolbar` first, then the table region.
5. `table-toolbar` places title/summary on the left and create/import/export/batch actions on the right.
6. `Table` is the main content, dense, full-width, and allowed to scroll horizontally only inside the table panel.

Invalid layout:

- Root `Flex` without `vertical: true` when it contains search, toolbar, and table sections.
- Root `Container` with `direction: "row"` for a management list.
- A standalone toolbar Card/Flex between a search Card and table Card.
- A narrow search Card beside the table.
- A table Card without full width/flex sizing.

## Visual Rules

- Search fields use inline Form or Row/Col style density in the top full-width search Card.
- Keep search fields in one or two rows. Move uncommon filters into a collapsed or secondary area only if the page already supports it.
- Put table row operations in this order: view, edit, delete. Destructive actions are visually last and use danger styling.
- Keep operation buttons compact and text-based inside the table; use primary buttons only in the toolbar.
- Use status `Tag` or `Badge` in table cells for state fields.
- Use `Empty` only for true no-data states. Loading and errors belong to the behavior layer.
- Do not create an empty action column. A visible operation column without `columns[].render` fails theme review because users cannot act on rows.
- The operation column must set `fixed: "right"` and a stable `width` so it remains visible in the default canvas viewport.

## Canonical Shell Fragment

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
        "style": {
          "width": "100%",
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
          "children": []
        }
      ]
    }
  ]
}
```

## Operation Column Fragment

```json
{
  "title": "操作",
  "key": "actions",
  "fixed": "right",
  "width": 180,
  "render": {
    "id": "table-row-actions",
    "component": "Space",
    "children": []
  }
}
```
