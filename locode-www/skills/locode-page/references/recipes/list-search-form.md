# List Search Form Recipe

Use this when a custom list page has filters. Add the methods to `methods` and place
the Form inside the full-width `search-card`, above `table-card`.

## Methods

```json
{
  "handleSearch": {
    "params": ["values"],
    "body": [
      { "type": "setState", "key": "filterValues", "value": "{{ params.values || {} }}" },
      {
        "type": "setState",
        "key": "pagination",
        "value": "{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}"
      },
      {
        "type": "callMethod",
        "name": "query",
        "params": {
          "filters": "{{ params.values || {} }}",
          "pagination": "{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}"
        }
      }
    ]
  },
  "handleReset": {
    "params": [],
    "body": [
      { "type": "resetForm", "formRef": "search-form" },
      { "type": "setState", "key": "filterValues", "value": {} },
      {
        "type": "setState",
        "key": "pagination",
        "value": "{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}"
      },
      {
        "type": "callMethod",
        "name": "query",
        "params": {
          "filters": {},
          "pagination": "{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}"
        }
      }
    ]
  }
}
```

## Form skeleton

```json
{
  "id": "search-form",
  "component": "Form",
  "props": {
    "layout": "vertical",
    "initialValues": "{{ state.filterValues }}",
    "style": { "width": "100%" }
  },
  "events": {
    "onFinish": [
      { "type": "callMethod", "name": "handleSearch", "params": { "values": "{{ event }}" } }
    ]
  },
  "children": [
    {
      "id": "search-layout",
      "component": "Container",
      "props": { "variant": "query" },
      "children": [
        {
          "id": "filter-keyword",
          "component": "Form.Item",
          "props": { "label": "关键词", "name": "keyword" },
          "children": [
            {
              "id": "filter-keyword-input",
              "component": "Input",
              "props": {
                "placeholder": "请输入关键词",
                "allowClear": true,
                "style": { "width": "100%" }
              }
            }
          ]
        },
        {
          "id": "filter-actions",
          "component": "Form.Item",
          "props": { "style": { "justifySelf": "start" } },
          "children": [
            {
              "id": "filter-actions-space",
              "component": "Space",
              "props": { "wrap": false, "style": { "whiteSpace": "nowrap" } },
              "children": [
                {
                  "id": "btn-search",
                  "component": "Button",
                  "props": { "type": "primary", "htmlType": "submit" },
                  "children": "查询"
                },
                {
                  "id": "btn-reset",
                  "component": "Button",
                  "props": { "htmlType": "button" },
                  "events": { "onClick": [{ "type": "callMethod", "name": "handleReset" }] },
                  "children": "清空"
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

## Rules

- Use a vertical Form with a `Container.props.variant: "query"` around the filter and action items. Read `references/components/layout/container.md` for this public query-only layout contract. The shared runtime owns equal-width columns with a 220px minimum, `8px 12px` gap, zero label padding and compact item margins. Do not repeat those defaults in page `style`, `labelCol.style` or `Form.props.theme`.
- Keep control-specific widths, action placement and behavior explicit: fill ordinary text/select/date controls with `style.width: "100%"`; leave compact controls such as Switch natural-width. Use `justifySelf: "start"` for the action item and a non-wrapping Space. A wider action group may retain its required `gridColumn` span. Do not apply the query variant to create/edit/detail forms, page shells or table containers.
- Add one `Form.Item` per filter and bind its `props.name`.
- If a filter comes from DB metadata, set `props.name` from column `propertyName`. The page sends that key in `callGateway.params`; the Gateway list API reads it from `__request_params.<propertyName>` and maps metadata `queryParams` with backend suffixes such as `(like)<propertyName>_lk` or `<propertyName>_eq`.
- Search Form must have a stable `id`, usually `search-form`, so reset actions can target it.
- Search button uses `htmlType: "submit"`; `Form.events.onFinish` receives AntD Form values in `event` and must pass them into `handleSearch`.
- Filter child controls should not bind `props.value` or `events.onChange` for normal collection; the named `Form.Item` owns collection and `handleSearch(event)` owns filter state updates.
- Search must reset `pagination.pageNo` to `1`. Do not generate `pagination.current`; it is only an AntD event/prop field.
- Query must merge `params.filters || state.filterValues` with pagination before `callGateway`.
- Reset must call `resetForm`, clear `filterValues`, reset pagination, and call `query` with `{}` filters; do not rely on `htmlType: "reset"` alone and do not call `query` with no params right after `setState`. Keep `Form.props.initialValues` bound to `{{ state.filterValues }}` so runtime clears any stale Select/Input UI values when filters become `{}`.
- Do not place the search Form in a narrow side card beside the table.
