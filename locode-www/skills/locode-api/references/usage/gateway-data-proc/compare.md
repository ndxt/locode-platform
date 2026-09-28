# 数据比较 — Usage

## Modes

**单对象模式**（不配置 `keyFields`）：比较 `data` 与 `data2` 两个对象，输出字段级差异。这是
默认的旧语义，用于单个对象前后比对。

**集合模式**（配置 `keyFields`）：按主键对齐 `data`/`data2` 两个对象数组，输出整体差异。
`keyFields` 必填；重复 key 时失败。任一明细超过 `maxDetails` 上限时截断并在 `summary.truncated`
标记，不失败。数值字段差异在 `tolerance` 之内视为未变化。

集合模式输出结构：

```json
{
  "summary": {
    "oldCount": 12,
    "newCount": 12,
    "missingCount": 0,
    "extraCount": 0,
    "changedCount": 2,
    "truncated": false
  },
  "missing": [],
  "extra": [],
  "changed": [
    { "key": { "userCode": "U1" }, "fieldName": "amount", "oldValue": 10, "newValue": 12 }
  ]
}
```

- `missing`/`extra` 明细为 keyDetail（仅主键字段）；`changed` 明细为字段级差异
  `{ key, fieldName, oldValue, newValue }`，不回传完整记录。
- 输入行数受执行上下文 `maxInputRows` 限制（`checkInputRows`）。
