# Dashboard Page Recipe

Use for overview dashboards, operation dashboards, and monitor pages inside an admin app.

## Layout

- Page order: KPI row, primary trend or monitor chart, secondary chart grid, ranking or detail table.
- KPI row: use four `Card` + `Statistic` blocks when metrics have similar priority; use a wider first card only when one metric is clearly primary.
- Chart grid: use two columns for medium charts and full width for primary trend charts.
- Detail table: place below charts when users need to inspect underlying records.

## Visual Rules

- Limit first-screen modules to 5-9 to avoid information overload.
- Put the most important scorecards and charts near the top-left.
- One card should own one topic. Closely related metrics can share one card with `Divider`.
- Pick chart types by question: trend uses line/area, comparison uses column/bar, proportion uses pie, completion uses gauge.
- Keep chart panels at stable heights such as `280` or `320`.
- For latest activity, operation logs, update records, progress records, or approval opinions, use `Timeline` / `Timeline.Item` inside a panel. Do not substitute an empty Card, plain Text block, or generic Table unless the data truly needs column comparison.
- A dashboard with KPI cards and an activity area must still include a real activity component; a titled but empty "latest activity" panel fails visual review.

## KPI Row Fragment

```json
{
  "component": "Row",
  "props": {
    "gutter": 16
  },
  "children": []
}
```

## KPI Card Fragment

```json
{
  "component": "Col",
  "props": {
    "span": 6
  },
  "children": [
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
  ]
}
```

## Chart Panel Fragment

```json
{
  "component": "Card",
  "props": {
    "title": "趋势分析",
    "variant": "borderless",
    "style": {
      "borderRadius": 8,
      "border": "1px solid #edf0f5",
      "minHeight": 340
    }
  },
  "children": []
}
```
