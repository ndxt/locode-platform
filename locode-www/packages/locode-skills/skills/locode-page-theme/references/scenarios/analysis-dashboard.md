# Analysis Dashboard Recipe

Use for analytical pages that combine filters, metrics, charts, and detailed records.

## Layout

- Top filter panel: compact `Form` with time range, dimension, and key business filters.
- Metric strip: 3-5 summary metrics after filters so users can see the result of filter changes.
- Chart matrix: one primary chart plus two or three secondary charts.
- Data details: a table at the bottom for drill-down and export-oriented inspection.

## Visual Rules

- Analysis pages should follow "overview first, filter/focus next, details when needed".
- Keep filters visually lighter than metrics and charts.
- Use chart titles that state the business question, not only the chart type.
- Avoid too many pie charts. Use bar/column for comparisons and line/area for trends.
- Use neutral card styling; let data and status colors carry meaning.

## Filter Panel Fragment

```json
{
  "component": "Card",
  "props": {
    "size": "small",
    "variant": "borderless",
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5"
    }
  },
  "children": []
}
```

## Chart Matrix Fragment

```json
{
  "component": "Row",
  "props": {
    "gutter": 16
  },
  "children": [
    {
      "component": "Col",
      "props": {
        "span": 16
      },
      "children": []
    },
    {
      "component": "Col",
      "props": {
        "span": 8
      },
      "children": []
    }
  ]
}
```
