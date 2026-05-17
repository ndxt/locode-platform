# 循环

Source: `packages/schema/contracts/action-contracts.ts`

- type: `loop`
- group: `flow`
- displayNameEn: Loop
- async: false
- description: 循环执行子动作列表

## Params

- `data`: PropValue; required; expression - 要循环的数据列表
- `itemKey`: string; default=item - 当前元素变量名
- `indexKey`: string; default=index - 当前索引变量名

## Sub-Chains

- `body`: 循环体 Context: item:any, index:number.

## Default Template

```json
{
  "type": "loop",
  "data": "",
  "body": []
}
```

