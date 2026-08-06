# 数据脱敏

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Desensitize`
- kind: `desensitize`
- nodeType: `desensitize`
- category: `gateway-data-proc`
- description: 对数据中的敏感数据进行脱敏操作

## Config Props

- `targetData`: object; required; expression; default={"**type**":"leftValue","value":""}; setter=leftValue - 变量表达式.通常指向一个数据集
- `desensitizeFields`: any; default={"**type**":"list-as-map","value":[]}; setter=typedValue, valueKinds=list-as-map|variable|json-string - 脱敏字段规则；保留字段到规则映射，也可引用运行时 Map 或 field/rule 规则行数组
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

## Desensitize Fields

`desensitizeFields` 接受三种等价形式：

- **list-as-map**（默认编辑器）：字段名 → 规则的键值表，例如 `{ "phone": "phone", "email": "email" }`。
- **variable**：引用上游运行时 Map，例如绑定一个产出 `{ "phone": "phone" }` 的节点。
- **json-string / 规则行数组**：`[ {"field":"phone","rule":"phone"}, {"key":"email","value":"email"} ]`，
  `field`/`rule` 与 `key`/`value` 两套键名等价。

规则名必须是平台固定脱敏规则之一，共八种：

- `chineseName`、`idCard`、`phone`、`address`、`email`、`bankCard`、`account`、`password`

未知规则、字段名为空、字段重复或目标不是对象/对象数组时，**在原地修改前**直接失败。
单行缺少某字段则跳过该字段；脱敏成功后原地覆盖并保持原有输出形态。目标数据不进入日志或异常，
也不承诺 JVM 内存物理擦除。
