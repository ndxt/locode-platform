# 任务管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.TaskManager`
- kind: `task-manager`
- nodeType: `task-manager`
- category: `gateway-workflow`
- description: 管理任务

## Config Props

- `taskType`: enum; enum=createRelegate | listGrantee | listGrantor | deleteRelegate | moveTask; setter=enum - moveTask | createRelegate | listGrantee | listGrantor | deleteRelegate
- `fromUserCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 原任务处理人代码（moveTask）
- `toUserCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 新任务处理人代码（moveTask）
- `isAllApp`: boolean; default=false; dependsOn={"field":"taskType","value":"moveTask"} - 是否包含所有应用（moveTask）
- `grantor`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["createRelegate","listGrantor","deleteRelegate"]} - 委托人代码（createRelegate/listGrantor/deleteRelegate）
- `grantee`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["createRelegate","listGrantee","deleteRelegate"]} - 受委托人代码（createRelegate/listGrantee/deleteRelegate）
- `unitCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["moveTask","createRelegate"]} - 机构代码过滤（moveTask/createRelegate）
- `applicationId`: string; dependsOn={"all":[{"field":"taskType","value":"moveTask"},{"field":"isAllApp","op":"falsy"}]} - 应用ID过滤（moveTask）（可选，isAllApp=false时默认当前应用）
- `moduleId`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"createRelegate"} - 业务模块ID（createRelegate）
- `roleType`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"createRelegate"} - 角色类型（createRelegate）
- `roleCode`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"createRelegate"} - 角色代码（createRelegate）
- `expireTime`: string; default=; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"createRelegate"} - 委托过期时间（createRelegate）
- `relegateStatus`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"createRelegate"} - 委托状态（createRelegate）
- `grantDesc`: string; dependsOn={"field":"taskType","value":"createRelegate"} - 委托描述（createRelegate）
- `relegateId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"deleteRelegate"} - 委托ID（deleteRelegate）
- `flowCode`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"moveTask"} - 流程代码过滤（moveTask）
- `flowOptId`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"moveTask"} - 流程业务主键过滤（moveTask）
- `flowInstId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 流程实例ID过滤（moveTask）
- `flowOptTag`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 流程业务标签过滤（moveTask）
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 查询过滤条件
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `task`: 任务; object

### Outputs

- `result`: 结果; object
