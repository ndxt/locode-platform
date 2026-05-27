# Detail Page Recipe

Use for read-only object pages, approval details, audit details, and detail drawers.

## Layout

- Top summary: object name, key status, key identifiers, and primary operations.
- Main detail: use `Descriptions` for low-complexity fields.
- Related content: use table, timeline, attachments, or tabs based on data shape.
- History-like related content such as update records, progress records, operation logs, approval opinions, and latest activity should use `Timeline` / `Timeline.Item`.
- Complex detail: split by `Tabs` when sections are weakly related or when the page would otherwise exceed two screens.

## Visual Rules

- Display important information flatly. Do not hide basic fields behind collapses unless the data is secondary.
- Use `Tag` or `Badge` for status beside the title.
- Keep action buttons in the top-right summary area; destructive actions remain last.
- Use `Divider` inside one detail panel for related groups. Use adjacent cards only for independent topics.
- In drawers, reduce padding to `16` and avoid dashboard-style KPI rows unless they are essential.
- Do not render history-like records as an empty Card, placeholder text block, or plain Table when a Timeline better matches the time-sequence data.

## Summary Fragment

```json
{
  "component": "Card",
  "props": {
    "bordered": false,
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5"
    }
  },
  "children": [
    {
      "component": "Flex",
      "props": {
        "justify": "space-between",
        "align": "flex-start",
        "gap": 16,
        "wrap": "wrap"
      },
      "children": []
    }
  ]
}
```

## Detail Group Fragment

```json
{
  "component": "Descriptions",
  "props": {
    "column": 3,
    "size": "small",
    "bordered": false
  },
  "children": []
}
```
