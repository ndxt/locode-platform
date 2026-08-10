# Calendar Date-Cell Template Recipe

Use this recipe for scheduling, attendance, duty rosters, booking, and other month views whose
date cells need business content.

## Contract behavior

- `Calendar` remains the single palette component and resolves to `antd.Calendar`.
- Omit `children` for native Ant Design Calendar behavior.
- A non-empty `children` array is the visual template for every month-view date cell.
- The template receives `calendarDate`, `calendarInfo`, and `originNode` expression variables.
- Year-view month cells keep the native `originNode`; the date template is not applied.
- If both `children` and `props.fullCellRender` exist, `children` wins and validation reports a
  warning. Generate only one mechanism.
- `fullscreen: false` is the compact card Calendar. Use `fullscreen: true` for a large month grid.

## Template context

Use `calendarDate.format('YYYY-MM-DD')` as the stable data key. Safe attendance lookup:

```text
state.attendanceByDate?.[calendarDate.format('YYYY-MM-DD')]
```

`Calendar.onSelect` has two callback arguments, so ActionChains receive an `event` array. Read the
date from `event[0]` and the selection metadata from `event[1]`.

```json
{
  "events": {
    "onSelect": [
      {
        "type": "setState",
        "key": "selectedDate",
        "value": "{{ event[0].format('YYYY-MM-DD') }}"
      }
    ]
  }
}
```

## Minimal visual template

```json
{
  "id": "attendance-calendar",
  "component": "Calendar",
  "props": {
    "fullscreen": true,
    "mode": "month",
    "value": "{{ state.selectedDate ? utils.dayjs(state.selectedDate) : undefined }}",
    "styles": {
      "content": { "borderTop": "1px solid #e5e7eb", "borderLeft": "1px solid #e5e7eb" },
      "item": {
        "margin": 0,
        "borderRight": "1px solid #e5e7eb",
        "borderBottom": "1px solid #e5e7eb"
      },
      "itemContent": { "height": 126 }
    }
  },
  "children": [
    {
      "id": "attendance-cell",
      "component": "Container",
      "style": {
        "position": "relative",
        "height": "100%",
        "minHeight": 124,
        "padding": 10,
        "backgroundColor": "{{ state.selectedDate && calendarDate.isSame(utils.dayjs(state.selectedDate), 'day') ? '#e6f4ff' : '#ffffff' }}"
      },
      "children": [
        {
          "id": "attendance-cell-header",
          "component": "Flex",
          "props": { "align": "center", "justify": "space-between" },
          "children": [
            {
              "id": "attendance-cell-kind",
              "component": "Badge",
              "props": {
                "status": "{{ [0, 6].includes(calendarDate.day()) ? 'success' : 'warning' }}",
                "text": {
                  "id": "attendance-cell-kind-text",
                  "component": "Typography.Text",
                  "children": "{{ [0, 6].includes(calendarDate.day()) ? '休' : '班' }}"
                }
              }
            },
            {
              "id": "attendance-cell-date",
              "component": "Typography.Text",
              "children": "{{ calendarDate.format('D') }}"
            }
          ]
        },
        {
          "id": "attendance-cell-status",
          "component": "Tag",
          "props": {
            "color": "{{ state.attendanceByDate?.[calendarDate.format('YYYY-MM-DD')]?.status === 'missing' ? 'red' : 'green' }}"
          },
          "show": "{{ Boolean(state.attendanceByDate?.[calendarDate.format('YYYY-MM-DD')]) }}",
          "children": "{{ state.attendanceByDate?.[calendarDate.format('YYYY-MM-DD')]?.statusText ?? '已记录' }}"
        }
      ]
    }
  ]
}
```

For a complete validation fixture, read `../examples/attendance-calendar.json`.
