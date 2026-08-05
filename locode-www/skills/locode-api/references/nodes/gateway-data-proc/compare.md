# 数据比较

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Compare`
- kind: `compare`
- nodeType: `compare`
- category: `gateway-data-proc`
- description: 比较两个数据集之间的变化

## Config Props

- `data`: string; expression; default=; setter=expression - 第一个对象,变量表达式
- `data2`: string; expression; default=; setter=expression - 第二个对象,变量表达式
- `keyFields`: array; default=[]; setter=stringList - 集合比较时用于对齐记录的主键字段；单对象模式不配置
- `compareFields`: array; default=[]; setter=stringList - 集合比较时需要比较的字段，未配置时比较非主键字段
- `tolerance`: number; default=0 - 集合数值比较容差，默认0
- `maxDetails`: number; default=1000 - 集合比较明细上限，默认1000
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `old`: 旧数据集; array
- `new`: 新数据集; array

### Outputs

- `output`: 比较结果; object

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
