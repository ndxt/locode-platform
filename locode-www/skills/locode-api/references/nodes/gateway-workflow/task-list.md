# 任务列表

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.TaskList`
- kind: `task-list`
- nodeType: `task-list`
- category: `gateway-workflow`
- description: 获取任务列表

## Config Props

- `taskType`: enum; enum=static | dynamic | grantor | staticGrantor | all | complete | nodeOperators | unit; setter=enum - static | grantor | dynamic | staticGrantor | all | complete | nodeOperators | unit
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 查询过滤条件（static/grantor/dynamic/staticGrantor/all 必须包含 userCode；unit 需 unitCode 或 userCode 至少其一）
- `sortField`: string; default=createTime - 排序字段
- `sortOrder`: enum; default=desc; enum=asc | desc; setter=enum - 排序方向
- `pageNo`: number; default=1; setter=typedValue, valueKinds=constant|template|variable - 页码，默认1
- `pageSize`: number; default=20; setter=typedValue, valueKinds=constant|template|variable - 每页数量，默认20
- `isReturnPageInfo`: boolean; default=false - 常规任务查询：false 时节点数据集根为 JSONArray，内部脚本可对 bizModel.getDataSet('node_tasks') 使用 Array.isArray、length、索引和 map；true 时内部数据集为 Java PageQueryResult，脚本先取 var q = bizModel.getDataSet('node_tasks')，列表用 q.getObjList()，分页用 q.getPageDesc().getTotalRows()、q.getPageDesc().getPageNo() 和 q.getPageDesc().getPageSize()。内部不要读取 q.objList/q.pageDesc；只有 HTTP 序列化后的 JSON 才使用 {objList,pageDesc} 字段（node_tasks 替换为实际节点 ID）。taskType=nodeOperators 始终直接返回数组，isReturnPageInfo 不改变数组根；pageNo/pageSize 不参与分页，但仍须通过公共参数校验（pageNo>=1，1<=pageSize<=1000）；此时直接引用 node_tasks，不读取 node_tasks.objList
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

- `tasks`: 任务列表（数组或分页对象）; any - tasks 是连线端口名，不是数据集包装字段；常规查询按 isReturnPageInfo 返回根数组或内部 Java PageQueryResult（getObjList()/getPageDesc()），HTTP JSON 才为 {objList,pageDesc}；nodeOperators 始终返回数组，不使用节点 ID.tasks，不把 JavaBean 当普通 JSON 对象或用 JSON.parse 整体转换
