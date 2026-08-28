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
- `isReturnPageInfo`: boolean; default=false - 是否返回分页信息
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

- `tasks`: 任务列表; array
