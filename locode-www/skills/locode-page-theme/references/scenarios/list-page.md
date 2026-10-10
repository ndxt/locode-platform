# List Page Recipe

Use for query tables, management lists, member management, audit lists, and record operations.

## Canonical Layout

List pages must be vertical. Do not place `search-card`, toolbar, and table panel as horizontal siblings.

Required shell:

1. Root `Container` with `direction: "column"`, neutral background, `gap: 16`, page padding `16` or `24`, `height: "100%"`, and `overflow: "hidden"`.
2. Optional `search-card` full-width Card above the table panel. It is fixed-height content with `flex: "0 0 auto"`.
3. Required `table-card` full-width Card below the search panel. It must use `flex: "1 1 auto"`, `minHeight: 0`, `display: "flex"`, `flexDirection: "column"`, and `overflow: "hidden"`.
4. `table-card` contains `table-toolbar` first, then the table region.
5. `table-toolbar` places title/summary on the left and create/import/export/batch actions on the right. It is fixed-height content with `flex: "0 0 auto"`.
6. `table-region` fills the remaining table-card height with `flex: "1 1 auto"`, `minHeight: 0`, and `overflow: "hidden"`.
7. `Table` is the main content, dense, full-width, fills the table region, and scrolls internally with both `scroll.x` and `scroll.y`. It must set `style.height: "100%"`; `flex` alone is not enough for AntD Table because the component's internal wrapper otherwise keeps natural content height.

Because AntD Card wraps children in `ant-card-body`, `table-card.props.styles.body` must also be a flex column with `height: "100%"`, `flex: 1`, `minHeight: 0`, and `overflow: "hidden"`. Setting only the outer Card style is not enough.

Invalid layout:

- Root `Flex` without `vertical: true` when it contains search, toolbar, and table sections.
- Root `Container` with `direction: "row"` for a management list.
- A standalone toolbar Card/Flex between a search Card and table Card.
- A narrow search Card beside the table.
- A table Card without full width/flex sizing.
- A table panel where the toolbar and table consume only natural content height, leaving a large blank area below.
- A Table without `props.scroll.y` in a full-page list.
- A Table with `flex` but without `style.height: "100%"`; this leaves the AntD table wrapper at natural row height.

## Visual Rules

- Search fields use a vertical Form with `Container.props.variant: "query"` in the top full-width search Card. The shared variant supplies a 220px minimum equal-width grid, `8px 12px` gap, compact item margins and zero label padding; do not duplicate these defaults in page JSON. Preserve field-specific widths and action-group spans/placement. Follow `locode-page/references/recipes/list-search-form.md`; the variant is only for query conditions, never create/edit/detail forms.
- Keep search fields in one or two rows. Move uncommon filters into a collapsed or secondary area only if the page already supports it.
- Put table row operations in this order: view, edit, delete. Destructive actions are visually last, use danger styling, and are wrapped by `Popconfirm` when the action is visible in the table or toolbar.
- Keep operation buttons compact and text-based inside the table; use primary buttons only in the toolbar.
- Use status `Tag` or `Badge` in table cells for state fields.
- Use `Empty` only for true no-data states. Loading and errors belong to the behavior layer.
- Do not create an empty action column. A visible operation column without `columns[].render` fails theme review because users cannot act on rows.
- The operation column must set `fixed: "right"` and a stable `width` so it remains visible in the default canvas viewport.
- Batch delete controls in the toolbar also use `Popconfirm.events.onConfirm`; do not attach direct delete calls to the visible Button.
- The page should not rely on document scrolling for record browsing. The outer page shell is fixed to the available canvas height; only the table body scrolls for long data.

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
                "className": "shenbi-runtime-table-fill",
                "style": {
                  "width": "100%",
                  "height": "100%",
                  "flex": "1 1 auto",
                  "minHeight": 0,
                  "display": "flex",
                  "flexDirection": "column"
                },
                "scroll": { "x": "max-content", "y": "calc(100% - 56px)" }
              }
            }
          ]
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
