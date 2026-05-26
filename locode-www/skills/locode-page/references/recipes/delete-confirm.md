# Delete Confirm Recipe

Use this for destructive row or batch operations. Replace the sample
`gatewayFileId` with the actual delete API id.

## Single-row delete method

```json
{
  "params": ["record"],
  "body": [
    {
      "type": "confirm",
      "title": "删除确认",
      "content": "{{ '确认删除该记录？' }}",
      "onOk": [
        {
          "type": "callGateway",
          "gatewayFileId": "6c5f8d20",
          "data": "{{ { id: params.record.id } }}",
          "onSuccess": [
            { "type": "message", "level": "success", "content": "删除成功" },
            { "type": "callMethod", "name": "query" }
          ],
          "onError": [
            { "type": "message", "level": "error", "content": "{{ '删除失败: ' + error.message }}" }
          ]
        }
      ]
    }
  ]
}
```

## Batch delete method

```json
{
  "params": [],
  "body": [
    {
      "type": "condition",
      "if": "{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}",
      "then": [{ "type": "message", "level": "warning", "content": "请先选择记录" }],
      "else": [
        {
          "type": "confirm",
          "title": "批量删除确认",
          "content": "{{ '确认删除选中的 ' + state.selectedRowKeys.length + ' 条记录？' }}",
          "onOk": [
            {
              "type": "callGateway",
              "gatewayFileId": "6c5f8d20",
              "data": "{{ { ids: state.selectedRowKeys } }}",
              "onSuccess": [
                { "type": "message", "level": "success", "content": "删除成功" },
                { "type": "setState", "key": "selectedRowKeys", "value": [] },
                { "type": "setState", "key": "selectedRows", "value": [] },
                { "type": "callMethod", "name": "query" }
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

- Use `confirm` before every destructive request.
- For single-row delete, pass `{ id }`; for batch delete, pass `{ ids }`.
- Always refresh the list after success.
- Clear selection after successful batch delete.
