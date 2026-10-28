# 流程查询

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FlowQuery`
- kind: `flow-query`
- nodeType: `flow-query`
- category: `gateway-workflow`
- description: 按时间、应用、业务、节点和状态等条件查询当前租户的流程实例或节点

## Config Props

- `queryType`: enum; default=flow; enum=flow | node | definition; setter=enum - 查询对象：流程实例、流程节点实例（待办）或可启动的正式流程定义
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template|variable - 查询条件；租户 topUnit 由运行上下文强制提供。支持时间、应用、业务、节点、状态、部门和用户等条件。definition 使用 flowCode、可选 flowVersion（0/省略为最新版本）、moduleId；应用和模块范围来自当前接口，默认返回 1 条可启动的正式版本摘要。includeDefinition=true 在记录的 definition 中附带同一版本的原生 firstNodeId、nodeList、transList 和归属字段；查询的 flowVersion 只选择读取的定义版本。create-flow 未指定 optParams.flowVersion 时启动最新正式版本，显式正数则启动指定版本；不自动固定查询版本或混用不同版本的节点ID
- `sortField`: enum; default=createTime; enum=createTime | lastUpdateTime | flowInstId | flowCode | flowOptName | applicationId | unitCode | userCode | nodeInstId | nodeCode | nodeName | nodeState | instState; setter=enum - 排序字段
- `sortOrder`: enum; default=desc; enum=asc | desc; setter=enum - 排序方向
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template|variable - 页码，默认1
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable - 每页数量，默认20
- `isReturnPageInfo`: boolean; default=false - flow/node/definition：false 时节点数据集根为 JSONArray，内部脚本可对 bizModel.getDataSet('node_query') 使用 Array.isArray、length、索引和 map；true 时内部数据集为 Java PageQueryResult，脚本先取 var q = bizModel.getDataSet('node_query')，列表用 q.getObjList()，分页用 q.getPageDesc().getTotalRows()、q.getPageDesc().getPageNo() 和 q.getPageDesc().getPageSize()。内部不要读取 q.objList/q.pageDesc；只有 HTTP 序列化后的 JSON 才使用 {objList,pageDesc} 字段（node_query 替换为实际节点 ID）
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 执行输入; any - 确定执行先后；queryType 和 queryParams 从 config 读取

### Outputs

- `records`: 查询结果（数组或分页对象）; any - records 是连线端口名，不是数据集包装字段；false 时为根数组，true 时内部 Java PageQueryResult 用 getObjList()/getPageDesc()，HTTP JSON 才为 {objList,pageDesc}；不使用节点 ID.records，不把 JavaBean 当普通 JSON 对象或用 JSON.parse 整体转换
