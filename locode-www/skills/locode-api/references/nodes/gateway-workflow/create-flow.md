# 创建流程

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.CreateFlow`
- kind: `create-flow`
- nodeType: `create-flow`
- category: `gateway-workflow`
- description: 创建新流程实例

## Config Props

- `flowCode`: string; required; setter=typedValue, valueKinds=constant|template|variable, command=locode.flow.listGatewayFlowOptions - 要创建的流程，必填，可选择当前接口所属模块及通用模块的流程，或使用模板、变量
- `flowOptName`: string; expression; default==; setter=expression - 业务名称，用于显示在待办列表中，非必填
- `flowOptId`: string; required; expression; default==; setter=expression - 业务主键，必填
- `flowOptTag`: string; expression; default==; setter=expression - 业务标签，用于查询，非必填
- `unitCode`: string; setter=typedValue, valueKinds=constant|template - 业务所属机构、单位，非必填
- `userCode`: string; required; setter=typedValue, valueKinds=constant|template - 创建人员，必填
- `variables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程变量
- `globalVariables`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程全局变量
- `workTeam`: object; default={}; setter=mapTable, valueKinds=constant|template - 办件角色人员
- `flowOrganize`: object; default={}; setter=mapTable, valueKinds=constant|template - 流程机构角色
- `optParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 其他操作参数
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 参数; object

### Outputs

- `flowId`: 流程实例对象（FlowInstance）; object - flowId 是连线端口名，不是数据集包装字段；节点数据集直接为 Java FlowInstance。内部 JS 用 var flow = bizModel.getDataSet('node_create_flow') 后调用 flow.getFlowInstId() 和 flow.getInstState()，不要读取 flow.flowInstId 或 node_create_flow.flowId。typed 模板/公式仍可通过反射使用 node_create_flow.flowInstId；HTTP 序列化后的 JSON 才用 flowInstId 字段，不把整个实例做 JSON.parse 转换
