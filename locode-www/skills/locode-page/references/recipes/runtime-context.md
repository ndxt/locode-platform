# Runtime Context Recipe

Use this when writing expressions inside props, events, table renderers, dialogs,
methods, Gateway callbacks, or watchers.

## Table render context

Inside `Table.props.columns[].render`, the renderer injects:

- `text`: current cell value.
- `record`: current row object.
- `item`: alias of `record`.
- `index`: current row index.

Use row buttons like:

```json
{
  "type": "callMethod",
  "name": "handleEditRow",
  "params": { "record": "{{ record }}" }
}
```

## Component event context

- Single-argument events expose that value as `event`.
- Multi-argument events expose an array as `event`.
- Table `onChange` uses `event[0]` pagination, `event[1]` filters, `event[2]` sorter, and `event[3]` extra.
- `rowSelection.onChange` uses `event[0]` selected row keys and `event[1]` selected rows.

## Calendar date-cell template context

Inside `Calendar.children`, the renderer injects these values for each month-view date cell:

- `calendarDate`: the current Dayjs date value.
- `calendarInfo`: Ant Design cell metadata, including `type`, `originNode`, and `today`.
- `originNode`: shorthand for `calendarInfo.originNode`.

Use `calendarDate.format('YYYY-MM-DD')` to index page state. Calendar `onSelect` is a
multi-argument event, so read its date from `event[0]` and selection info from `event[1]`.
Year-view month cells keep their native content and do not instantiate the date template.

## Dialog context

Inside top-level `dialogs`, `ShenbiPage` injects:

- `dialogPayload`: payload passed by `modal` or `drawer` action.
- `dialogId`: the current dialog node id.

Pass nested page params with:

```json
{
  "component": "Model",
  "props": {
    "fileId": "5b7d2f10a005",
    "params": "{{ dialogPayload || {} }}"
  }
}
```

## Method and Gateway context

- `callMethod.params` are merged into method context and read as `params.<name>`.
- `callGateway.onSuccess` can read `response`.
- In applications runtime, `response` is already the unwrapped backend `data` payload from
  `{ code, data, message }`. Standard list APIs read `response.objList` and `response.pageDesc`;
  do not infer `response.data.*` from the browser Network preview unless the API's actual business
  payload intentionally contains a nested `data` field.
- `callGateway.onError` can read `error`.
- `callGateway.onFinally` runs after success or error.

## Watcher context

Watcher handlers can read:

- `watch.newValue`
- `watch.oldValue`
- `watchPath`
- `watchId`

Use watchers for changing `params.*` or `state.*` inputs that should re-run a method.
