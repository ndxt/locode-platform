# JS 脚本

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Script`
- kind: `script`
- nodeType: `script`
- category: `gateway-data-proc`
- description: 仅开发者明确要求使用或修改脚本时选用；默认使用原生算子，能力不足先说明缺口。使用 Graal JavaScript 或 Python 执行 runOpt(bizModel)，读取真实 Java 数据集并返回当前节点结果

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-proc/script.md).

## Config Props

- `scriptType`: enum; default=js; enum=python | js; setter=enum - python | js
- `scriptText`: string; required; setter=code - js/python 脚本，必须定义 runOpt(bizModel)。JS 使用真实 Graal，引擎直接传入 BizModel 与当前 Java 宿主对象，不是 HTTP JSON。`__session_user` 为 UserInfo：用 `bizModel.getDataSet('__session_user').getUserCode()/getUserName()` 读取必要字段，禁止返回或序列化整个用户对象。分页 PageQueryResult 用 getObjList()/getPageDesc()；create-flow 的 FlowInstance 用 getFlowInstId()/getInstState()；JSONObject/Map 字段可用 get('字段')，JSONArray/List 可用 Array.isArray、length、索引和 map。跨脚本的对象数组返回值会脱离脚本上下文成为 Java ArrayList<Map>；直接 JSON.stringify 可能产生 [{},{}]，须按已知业务字段显式投影为普通 JS 对象，再 JSON.stringify 投影结果；Long 主键从原值转精确字符串，不做 Number 转换。不得整体 JSON.parse(String(javaObject))、导出未知字段或将 typed 模板/公式的反射点路径当作 JS 属性语法；HTTP JSON 的字段访问保持原合同
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 输出; any
