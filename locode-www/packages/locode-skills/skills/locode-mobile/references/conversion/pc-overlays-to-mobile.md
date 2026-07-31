# PC Overlay To Mobile Conversion

Use this when converting common PC Ant Design overlays into Ant Design Mobile pages. Read this after
`pc-to-mobile.md` and before choosing `Dialog`, `Modal`, `Popup`, or `ActionSheet`.

## Sources

- PC `Modal`: <https://ant.design/components/modal-cn/>
- PC `Drawer`: <https://ant.design/components/drawer-cn/>
- PC `Popconfirm`: <https://ant.design/components/popconfirm-cn/>
- Mobile `Dialog`: <https://mobile.ant.design/zh/components/dialog/>
- Mobile `Modal`: <https://mobile.ant.design/zh/components/modal/>
- Mobile `Popup`: <https://mobile.ant.design/zh/components/popup/>
- Mobile `ActionSheet`: <https://mobile.ant.design/zh/components/action-sheet/>

## Decision Matrix

| PC pattern                                 | Mobile target                                        | Use when                                                              | Avoid when                                                           |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `Popconfirm` delete/submit confirm         | `Dialog`                                             | User must explicitly confirm or cancel one risky action.              | There are many actions to choose from.                               |
| `Modal.confirm/info/success/error/warning` | `Dialog` or `Result`                                 | Short blocking confirmation or status explanation.                    | Content is long or needs scrolling/editing.                          |
| `Modal` with short focused content         | `Modal`                                              | Content is compact and must interrupt the current flow.               | It contains many form fields or keyboard-heavy input.                |
| `Modal` with create/edit form              | route mobile form page                               | Form has multiple fields, needs keyboard, validation, or scroll.      | Use `Popup` only for one/two-field transient edits.                  |
| `Drawer` for filters                       | bottom `Popup`                                       | Filters belong to the current list and can be applied/reset in place. | The filter is a one-tap enum; use `Dropdown`, `Selector`, or `Tabs`. |
| `Drawer` for details                       | route mobile detail page                             | Detail is long, shareable, directly enterable, or contains actions.   | Use `Popup` only for short read-only snippets.                       |
| `Dropdown`/`Popover` action menu           | `ActionSheet`                                        | User chooses one action from several contextual operations.           | Action requires rich form content; use `Popup` or page.              |
| `Tooltip`/hover help                       | visible helper text, `Popover`, `Toast`, or `Dialog` | Help must be tap-based or always visible on mobile.                   | Hover-only interaction is required; mobile cannot rely on hover.     |

## Best Practices

- Convert by intent, not by PC component name.
- Keep mobile overlays single-purpose: one confirmation, one action set, one filter panel, or one
  short editor.
- Prefer a full mobile route page for multi-field create/edit forms. Mobile keyboards shrink the
  viewport, so heavy forms inside centered modals or bottom popups are fragile.
- For bottom `Popup` panels, provide explicit close, reset, and apply actions. Do not hide destructive
  actions in the same visual weight as safe actions.
- For `ActionSheet`, keep options short, include a clear cancel path, and mark destructive actions
  with the component's destructive/danger action styling when supported.
- For `Dialog`, keep title and content short. Use one primary action plus cancel unless the business
  flow really needs more actions.
- Preserve original ActionChain methods, primary keys, params, `callGateway` ids, and loading state.
  Only change the component event wiring and visual placement.
- Do not put ActionChains into `props.onXxx`; mobile components still use `events`.

## Common Conversion Instances

### Popconfirm Delete -> Dialog

PC shape:

```json
{
  "component": "Popconfirm",
  "props": {
    "title": "确认删除？",
    "okText": "删除",
    "cancelText": "取消"
  },
  "events": {
    "onConfirm": [
      { "type": "callMethod", "name": "handleDelete", "params": { "record": "{{ record }}" } }
    ]
  }
}
```

Mobile conversion:

```json
{
  "component": "Button",
  "props": { "color": "danger", "fill": "none", "size": "small" },
  "children": "删除",
  "events": {
    "onClick": [
      {
        "type": "callMethod",
        "name": "confirmDelete",
        "params": { "record": "{{ record }}" }
      }
    ]
  }
}
```

Then put the blocking confirmation in a method. Use the current action contract from `locode-flow`;
when generating visible nodes instead of an action helper, use `Dialog` with confirm/cancel actions.

### Table Operation Menu -> SwipeAction Or ActionSheet

- One primary action: keep a visible `Button` in `List.Item.extra`.
- One destructive secondary action: wrap the item with `SwipeAction`.
- Three or more contextual actions: open `ActionSheet` from the item action.

Mobile `ActionSheet` action model:

```json
{
  "component": "ActionSheet",
  "props": {
    "visible": "{{ state.actionSheetVisible }}",
    "actions": "{{ state.currentActions }}",
    "cancelText": "取消"
  },
  "events": {
    "onAction": [
      { "type": "callMethod", "name": "handleRowAction", "params": { "action": "{{ event }}" } }
    ],
    "onClose": [{ "type": "setState", "key": "actionSheetVisible", "value": false }]
  }
}
```

### Drawer Filter -> Bottom Popup

PC `Drawer` filters usually become a bottom `Popup` with a vertical form:

```json
{
  "component": "Popup",
  "props": {
    "visible": "{{ state.filterOpen }}",
    "position": "bottom",
    "showCloseButton": true
  },
  "events": {
    "onClose": [{ "type": "setState", "key": "filterOpen", "value": false }]
  },
  "children": [
    {
      "component": "Form",
      "id": "filter-form",
      "props": { "layout": "vertical", "initialValues": "{{ state.filterValues }}" },
      "events": {
        "onFinish": [
          { "type": "callMethod", "name": "handleSearch", "params": { "values": "{{ event }}" } }
        ]
      },
      "children": []
    }
  ]
}
```

Rules:

- Use `SearchBar` outside the popup for keyword search.
- Put enum filters in `Selector`, `CheckList`, `Radio.Group`, or `Picker`.
- Apply/reset must call query with explicit filters and reset `pagination.pageNo` to `1`.

### Modal Form -> Route Form Page Or Short Popup

Use a route/mobile page when:

- Form has more than three fields.
- It contains text input that may trigger keyboard scrolling.
- It needs validation, upload, date picker, or secondary sections.
- The user may navigate to detail/edit directly from other entry points.

Use `Popup` only when:

- The form has one or two fields and is local to the current list.
- The parent list must remain visible after save.
- The popup can close immediately after successful submit.
- It does not need a direct URL, long scrolling, upload, validation sections, or keyboard-heavy
  input.

Keep the same submit method shape as `locode-page`: validate, set loading, `callGateway`, success
feedback, navigate back for route pages or close the popup for the explicit short-popup exception,
and loading cleanup in `onFinally`.

### Drawer Detail -> Route Detail Or Short Popup Detail

- Important or long detail: create a mobile detail page with `NavBar`, `Card`, `List.Item`, and
  optional `Collapse`.
- Short contextual detail: use `Popup` with `position: "bottom"` and a few `List`/`Card` rows.
- Do not squeeze PC `Descriptions` into a centered modal. Convert fields into grouped rows.

### Static Status Modal -> Toast, Dialog, Or Result

- Short success/failure message: `Toast`.
- Important blocking explanation: `Dialog`.
- Page-level operation result: `Result` or `ResultPage`.

## Review Checklist

- The selected mobile overlay matches the original intent, not just the component name.
- Keyboard-heavy forms were converted to a route page or bottom popup, not a centered modal.
- Destructive actions require explicit confirmation or destructive action styling.
- List item actions remain reachable by touch: visible primary button, swipe action, or action sheet.
- Popup panels include close behavior, and filters include apply/reset behavior.
- Original business methods, primary keys, Gateway ids, and expression contexts are preserved.
