# Component Style Map

Use this map to choose visual components that already exist in Locode page contracts. Before final JSON generation, read the matching contract in `locode-page/references/components/`.

## Layout

- `Container`: vertical page shell, background surface, section stacking, page padding.
- `Container.props.variant: "query"`: shared equal-width query condition grid inside a vertical Form; use its defaults without duplicating width/gap/label-padding styles. Do not use it on the page shell or ordinary create/edit/detail forms.
- `Flex`: toolbar alignment, header summary rows, action groups, compact horizontal groups.
- `Row` / `Col`: 24-grid dashboards, KPI rows, two-column details, responsive form group shells.
- `Space`: small static button groups, tag groups, inline action spacing.
- `Divider`: separate related blocks inside one panel without creating nested cards.
- `Tabs`: split complex details, dashboards, or settings into peer views.

## Data Display

- `Table`: primary record list, detail line items, rankings, logs that require columns and comparison.
- `Card`: KPI card, panel shell, grouped section, chart block, independent workbench module.
- `Statistic`: numeric KPI, count, amount, rate, completion value.
- `Descriptions` / `Descriptions.Item`: read-only detail fields and object summaries.
- `Tag` / `Badge`: status, category, priority, lightweight labels.
- `Timeline` / `Timeline.Item`: default for approval opinions/history, operation logs, recent activity,
  update/progress records and other time sequences, unless a tabular log is explicitly requested.
- `Progress`: completion, quota, SLA, capacity.
- `Empty` / `Result` / `Alert`: no data, exception, partial error, important feedback.

## Data Entry

- `Form`: search area, create/edit form, settings form.
- `Form.Item`: field wrapper; keep labels short and consistent.
- `Input`, `Select`, `DatePicker.RangePicker`, `InputNumber`, `Switch`, `Radio.Group`, `Checkbox.Group`: choose by data type, not visual novelty.
- `FileUpload`: default for Locode business attachments, avatars, images, certificates, and
  evidence uploads because it stores `fileId`/`fileId[]` and auto-wires Locode backend file APIs.
- `Upload` / `Upload.Dragger`: use only for explicit custom backend, third-party upload, directory
  upload, or raw AntD upload behavior.

## Charts

- `Chart.Line` / `Chart.Area`: time series and trends.
- `Chart.Column`: category comparison with short labels.
- `Chart.Bar`: ranking or long category names.
- `Chart.Pie`: proportion; prefer donut style when showing a central total.
- `Chart.Gauge`: single completion or health score.

## Common Style Snippets

Use these snippets as partial node props, not as full page documents.

```json
{
  "style": {
    "background": "#f5f7fa",
    "padding": 24,
    "minHeight": "100%",
    "boxSizing": "border-box"
  }
}
```

```json
{
  "style": {
    "borderRadius": 8,
    "border": "1px solid #edf0f5",
    "boxShadow": "0 1px 2px rgba(15, 23, 42, 0.04)"
  },
  "size": "small",
  "variant": "borderless"
}
```

```json
{
  "style": {
    "color": "#5f6b7a",
    "fontSize": 12,
    "lineHeight": "20px"
  }
}
```
