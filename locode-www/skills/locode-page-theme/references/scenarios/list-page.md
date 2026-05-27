# List Page Recipe

Use for query tables, management lists, member management, audit lists, and record operations.

## Layout

- Root: vertical `Container`, neutral background, `gap: 16`, page padding `16` or `24`.
- Search: one compact white panel above the table. Use `Form` with short labels and no redundant placeholders.
- Toolbar: place title/summary on the left and create/import/export actions on the right.
- Batch hint: if row selection exists, show a compact status/action strip between toolbar and table.
- Table: full width, `size: "small"` for dense management pages, action column fixed visually at the right when the contract allows it.
- Row actions: if the table has an `操作` column, that column must define `render` with compact action buttons inside the cell.

## Visual Rules

- Keep search fields in one or two rows. Move uncommon filters into a collapsed or secondary area only if the page already supports it.
- Put table row operations in this order: view, edit, delete. Destructive actions are visually last and use danger styling.
- Keep operation buttons compact and text-based inside the table; use primary buttons only in the toolbar.
- Use status `Tag` or `Badge` in table cells for state fields.
- Use `Empty` only for true no-data states. Loading and errors belong to the behavior layer.
- Do not create an empty action column. A visible operation column without `columns[].render` fails theme review because users cannot act on rows.

## Shell Fragment

```json
{
  "component": "Container",
  "props": {
    "direction": "vertical",
    "gap": 16,
    "style": {
      "background": "#f5f7fa",
      "padding": 24,
      "minHeight": "100%",
      "boxSizing": "border-box"
    }
  },
  "children": []
}
```

## Search Panel Fragment

```json
{
  "component": "Card",
  "props": {
    "size": "small",
    "bordered": false,
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5"
    }
  },
  "children": []
}
```

## Toolbar Fragment

```json
{
  "component": "Flex",
  "props": {
    "justify": "space-between",
    "align": "center",
    "gap": 12,
    "wrap": "wrap"
  },
  "children": []
}
```
