# 交叉制表

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.CrossTable`
- kind: `cross-table`
- nodeType: `cross-table`
- category: `gateway-data-proc`
- description: 交叉制表，主要功能是行转列

## Config Props

- `data`: object; required; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `rowFields`: array; required; default=[]; setter=typedValue, valueKinds=constant|template - fieldName，fieldName2，fieldName3
- `columnFields`: array; required; default=[]; setter=typedValue, valueKinds=constant|template - fieldName，fieldName2，fieldName3
- `filedConcatChar`: string; default=： - : 字段名之间的连接字符，默认值为 ：
- `fieldContainColumn`: boolean; default=false - true : false 属性名是否保留旧的字段名 默认为false， 用五月份的销售额为例来说明差别 false 5:sales , true month:5:sales
- `appendStatField`: enum; default=0; enum=0 | 1 | 2 | 3; setter=enum - 添加 统计字段： 0 none 没有 1 only total 只有总计 2 明细 3 cube 明细和和总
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
