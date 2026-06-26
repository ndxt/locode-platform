# Editable Detail Table Recipe

Use this when a form page contains add/remove detail rows, line items, child-table rows, or an
editable Table inside the same AntD `Form`.

## Data shape

- Keep row metadata in state, for example `state.details`: selected type id/name, remaining count,
  and any backend fields needed for submit.
- Let AntD Form collect editable cell values through named `Form.Item` fields.
- Submit from `params.values.details`, then merge each submitted value with the matching
  `state.details[index]` metadata.

Typical row state:

```json
{
  "blankCertType": "TYPE_A",
  "blankCertTypeName": "类型A",
  "remainingNum": 10,
  "applyBlankCertNum": null
}
```

## Add row selector

Normalize backend options before rendering Select options. Option `value` must be a primitive.

```json
{
  "component": "Select",
  "id": "detail-type-select",
  "props": {
    "placeholder": "请选择类型",
    "options": "{{ state.typeOptions.map(function(item) { return { label: item.typeName, value: item.typeId, disabled: state.details.some(function(row) { return row.blankCertType === item.typeId; }) }; }) }}"
  },
  "events": {
    "onChange": [
      {
        "type": "setState",
        "key": "selectedType",
        "value": "{{ event[0] }}"
      }
    ]
  }
}
```

`Select.onChange` receives `[value, option]` in ActionChain context. Do not use `event.value`.

## Add row method

Do not use `{ "type": "return" }`. Put the append logic in the success branch of `condition`.

```json
{
  "name": "handleAddDetail",
  "body": [
    {
      "type": "condition",
      "when": "{{ !state.selectedType }}",
      "then": [{ "type": "message", "level": "warning", "content": "请选择类型" }],
      "else": [
        {
          "type": "setState",
          "key": "details",
          "value": "{{ state.details.concat([{ blankCertType: state.selectedType, blankCertTypeName: state.typeOptions.find(function(item) { return item.typeId === state.selectedType; }).typeName, remainingNum: state.typeOptions.find(function(item) { return item.typeId === state.selectedType; }).remainingNum, applyBlankCertNum: null }]) }}"
        },
        {
          "type": "setState",
          "key": "selectedType",
          "value": null
        }
      ]
    }
  ]
}
```

## Editable quantity column

`Table.props.columns[].render` must be a SchemaNode object. The render context provides `text`,
`record`, `item`, and `index`.

```json
{
  "title": "领取数量",
  "dataIndex": "applyBlankCertNum",
  "key": "applyBlankCertNum",
  "width": 240,
  "render": {
    "component": "Form.Item",
    "id": "detail-qty-field",
    "props": {
      "name": ["details", "{{ index }}", "applyBlankCertNum"],
      "initialValue": "{{ record.applyBlankCertNum }}",
      "preserve": false,
      "style": { "marginBottom": 0 },
      "rules": [
        { "required": true, "message": "请输入领取数量" },
        {
          "validator": "{{ function(_, value) { if (value === undefined || value === null || value === '') { return Promise.resolve(); } if (Number(value) > Number(record.remainingNum || 0)) { return Promise.reject(new Error('领取数量不能大于剩余数量')); } return Promise.resolve(); } }}"
        }
      ]
    },
    "children": [
      {
        "component": "InputNumber",
        "id": "detail-qty-input",
        "props": {
          "min": 1,
          "precision": 0,
          "placeholder": "请输入",
          "style": { "width": "100%" }
        }
      }
    ]
  }
}
```

Do not bind the child `InputNumber.props.value` when the value is collected by `Form.Item`.

## Submit merge

Use the Form values for editable quantities, not only `state.details`.

```json
{
  "type": "callGateway",
  "gatewayFileId": "000000000000",
  "method": "POST",
  "data": {
    "details": "{{ (params.values.details || []).map(function(detail, index) { var row = state.details[index] || {}; return Object.assign({}, row, detail); }) }}"
  }
}
```

If the page validates detail rows manually before submit, the empty check and over-limit check must
not duplicate `Form.Item.rules` messages. Prefer Form validation for required values and keep custom
validators focused on cross-field rules such as `value > record.remainingNum`.
