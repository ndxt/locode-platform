# 字段映射

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Map`
- kind: `map`
- nodeType: `map`
- category: `gateway-data-proc`
- description: 将数据集中的内容通过表达式映射生成新的数据集

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `fieldMap`: object; default={}; setter=mapTable, valueKinds=constant|template - 字段映射关系，key为字段名，value为计算表达式
- `normalize`: object; default={}; setter=mapTable, valueKinds=constant|template - 可选标准化规则，key为字段名，value为受限函数（见下方说明）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 输出; array

## Normalize

`normalize` 对 `fieldMap` 产出的字段值做轻量标准化，key 为字段名，value 仅允许以下八种受限
函数（无脚本、网络、文件或反射调用）：

- `trim`：去除首尾空白
- `lower` / `upper`：转小写 / 大写
- `collapseWhitespace`：连续空白压缩为单个空格
- `nullIfBlank`：空白转为 null
- `string` / `number`：强制转为字符串 / 数值
- `coalesce:默认值`：值为空时回退到默认值（冒号后给出）

`fieldMap` 与 `normalize` 均可绑定上游数据集作为规则来源。输入/输出行数受执行上下文限额
（`checkInputRows` / `checkOutputRows`）约束。

数据字典派生字段可在 `fieldMap` 中使用二元表达式
`dict("<catalogCode>", <codeField>)`；`userCode`、`unitCode` 是系统目录。表达式读取当前行
字段，不要把认证租户作为第三个客户端参数传入。
