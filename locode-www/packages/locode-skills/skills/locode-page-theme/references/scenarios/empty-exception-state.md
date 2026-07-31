# Empty And Exception State Recipe

Use for no data, no permission, load failure, partial failure, first-use, and search-no-result states.

## State Selection

- No data: use `Empty` inside the panel where data would appear.
- Search no result: keep search conditions visible and use compact empty text near the list area.
- First-use empty: use `Empty` plus one primary action if the page can create the first record.
- No permission or unavailable page: use `Result` with a clear title and one recovery action.
- Partial failure: use `Alert` above the affected module and keep unaffected content visible.

## Visual Rules

- Keep empty copy short and action-oriented.
- Do not replace the whole page with an empty state when only one table or chart has no data.
- Do not use decorative illustrations unless the component provides them by default.
- Keep destructive or retry actions visually separate from primary create actions.

## Empty Panel Fragment

```json
{
  "component": "Card",
  "props": {
    "variant": "borderless",
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5",
      "minHeight": 240
    }
  },
  "children": [
    {
      "component": "Empty",
      "props": {
        "description": "暂无数据"
      }
    }
  ]
}
```

## Partial Error Fragment

```json
{
  "component": "Alert",
  "props": {
    "type": "warning",
    "showIcon": true,
    "message": "部分数据暂时不可用"
  }
}
```
