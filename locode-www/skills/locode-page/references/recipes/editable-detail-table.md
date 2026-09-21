# Editable Detail Table Recipe

Use for add/remove line items inside an AntD Form. Form owns editable values; state owns
row identity, order and verified metadata. Never submit unsynchronized state as user input.

## Stable row identity

Keep a non-numeric, client-only key on each row. Use it for both Table.rowKey and the
Form.Item name path. Do not use the display index: deleting/reordering rows must not rename
surviving fields. Set preserve:false and do not bind the child input's value separately.
Keep Form initialValues fixed; do not rebuild it from row metadata after each change.

Use an actual array NamePath such as `["rowValues", "{{ record.rowKey }}", "quantity"]`.
The string `"{{ 'rowValues.' + record.rowKey + '.quantity' }}"` produces a literal dotted
field key, not a nested object. It will not populate `values.rowValues[rowKey].quantity`.
Check the collected payload, not only that every cell visibly contains a value.

The following fragments form one recipe. Replace itemId/quantity and validation rules with
actual model/API fields. The example quantity rule is illustrative, not a business default.

```json
{
  "state": {
    "rows": { "default": [] },
    "nextRowId": { "default": 1 }
  },
  "methods": {
    "addRow": {
      "params": ["itemId"],
      "body": [
        { "type": "setState", "key": "rows", "value": "{{ state.rows.concat([{ rowKey: 'row_' + state.nextRowId, itemId: params.itemId }]) }}" },
        { "type": "setState", "key": "nextRowId", "value": "{{ state.nextRowId + 1 }}" }
      ]
    },
    "removeRow": {
      "params": ["rowKey"],
      "body": [
        { "type": "setState", "key": "rows", "value": "{{ state.rows.filter(function(row) { return row.rowKey !== params.rowKey; }) }}" }
      ]
    },
    "save": {
      "params": ["values"],
      "body": [
        {
          "type": "condition",
          "if": "{{ state.rows.length === 0 }}",
          "then": [{ "type": "message", "level": "warning", "content": "请至少添加一条明细" }],
          "else": [
            {
              "type": "callGateway",
              "gatewayFileId": "REPLACE_WITH_VERIFIED_API_ID",
              "method": "POST",
              "data": {
                "details": "{{ state.rows.map(function(row) { var values = (params.values.rowValues || {})[row.rowKey] || {}; return { itemId: row.itemId, quantity: values.quantity }; }) }}"
              }
            }
          ]
        }
      ]
    }
  }
}
```

Keep save inside the condition's else branch. A message action does not stop subsequent
sibling actions. Use an actual verified API ID and its request/response contract; do not
publish the placeholder. Whitelist request fields; omit rowKey and removed rows.

```json
{
  "id": "detail-form",
  "component": "Form",
  "events": {
    "onFinish": [{ "type": "callMethod", "name": "save", "params": { "values": "{{ event }}" } }]
  },
  "children": [
    {
      "id": "detail-table",
      "component": "Table",
      "props": {
        "rowKey": "rowKey",
        "dataSource": "{{ state.rows }}",
        "pagination": false,
        "columns": [
          {
            "title": "数量",
            "key": "quantity",
            "render": {
              "id": "detail-quantity-field",
              "component": "Form.Item",
              "props": {
                "name": ["rowValues", "{{ record.rowKey }}", "quantity"],
                "preserve": false,
                "rules": [{ "required": true, "message": "请输入数量" }]
              },
              "children": [{ "id": "detail-quantity", "component": "InputNumber" }]
            }
          },
          {
            "title": "操作",
            "key": "operations",
            "render": {
              "id": "remove-detail",
              "component": "Button",
              "children": "删除",
              "events": {
                "onClick": [{ "type": "callMethod", "name": "removeRow", "params": { "rowKey": "{{ record.rowKey }}" } }]
              }
            }
          }
        ]
      }
    },
    { "id": "save-details", "component": "Button", "props": { "htmlType": "submit" }, "children": "保存" }
  ]
}
```

Call addRow from the actual item selector or add button with verified metadata. Select.onChange
provides event[0] as its value. For manually entered fields, add keyed Form.Item cells and
read each value from params.values.rowValues; do not copy it from state.rows.

## Verify the actual generated page

- Enter distinct A/B/C values, delete B, add D: A/C retain values, D starts empty.
- Submit in current row order: A/C/D only, exact entered values, no rowKey or removed B.
- Empty rows and invalid required/quantity values produce zero requests.
- One valid submit produces exactly one request; only Form.onFinish calls save.
- Use the API response contract for success/failure messages. Static validation alone does
  not prove request payload or business execution correctness.
