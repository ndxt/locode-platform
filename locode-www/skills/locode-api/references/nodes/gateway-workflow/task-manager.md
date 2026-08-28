# 任务管理

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.TaskManager`
- kind: `task-manager`
- nodeType: `task-manager`
- category: `gateway-workflow`
- description: 管理任务

## Config Props

- `taskType`: enum; enum=createRelegate | updateRelegate | changeRelegateValid | batchRelegateByModule | listGrantee | listGrantor | listRelegates | deleteRelegate | moveTask | urge; setter=enum - moveTask | createRelegate | updateRelegate | changeRelegateValid | batchRelegateByModule | listGrantee | listGrantor | listRelegates | deleteRelegate | urge
- `nodeInstId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"urge"} - 待办节点实例ID（urge 必填）
- `urgeUserCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"urge"} - 催办人代码（urge 可选，缺省当前用户）
- `fromUserCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 原任务处理人代码（moveTask）
- `toUserCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 新任务处理人代码（moveTask）
- `isAllApp`: boolean; default=false; dependsOn={"field":"taskType","value":"moveTask"} - 是否包含所有应用（moveTask）
- `grantor`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule","listGrantor","deleteRelegate"]} - 委托人代码（createRelegate/listGrantor/deleteRelegate）
- `grantee`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule","listGrantee","deleteRelegate"]} - 受委托人代码（createRelegate/listGrantee/deleteRelegate）
- `unitCode`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["moveTask","createRelegate","updateRelegate","batchRelegateByModule"]} - 机构代码过滤（moveTask/createRelegate）
- `applicationId`: string; dependsOn={"all":[{"field":"taskType","value":"moveTask"},{"field":"isAllApp","op":"falsy"}]} - 应用ID过滤（moveTask）（可选，isAllApp=false时默认当前应用）
- `moduleId`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"createRelegate"} - 业务模块ID（createRelegate）
- `roleType`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule"]} - 角色类型（createRelegate/updateRelegate/batchRelegateByModule）
- `roleCode`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule"]} - 角色代码（createRelegate/updateRelegate/batchRelegateByModule）
- `expireTime`: string; default=; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule"]} - 委托过期时间（createRelegate/updateRelegate/batchRelegateByModule）
- `relegateStatus`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","changeRelegateValid","batchRelegateByModule"]} - 委托状态（createRelegate/updateRelegate/batchRelegateByModule 可选默认T；changeRelegateValid 必填；T生效/F失效）
- `grantDesc`: string; dependsOn={"field":"taskType","op":"in","values":["createRelegate","updateRelegate","batchRelegateByModule"]} - 委托描述（createRelegate/updateRelegate/batchRelegateByModule）
- `relegateId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","op":"in","values":["updateRelegate","changeRelegateValid","deleteRelegate"]} - 委托ID（updateRelegate/changeRelegateValid/deleteRelegate）
- `flowCode`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"moveTask"} - 流程代码过滤（moveTask）
- `flowOptId`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"taskType","value":"moveTask"} - 流程业务主键过滤（moveTask）
- `flowInstId`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 流程实例ID过滤（moveTask）
- `flowOptTag`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"taskType","value":"moveTask"} - 流程业务标签过滤（moveTask）
- `relateType`: enum; default=module; enum=module | all; setter=enum; dependsOn={"field":"taskType","value":"batchRelegateByModule"} - 关联类型（batchRelegateByModule，默认module）
- `moduleIds`: array; default=[]; dependsOn={"field":"taskType","value":"batchRelegateByModule"} - 模块ID列表（batchRelegateByModule，relateType=module 时必填，可多选）
- `queryParams`: object; default={}; setter=mapTable, valueKinds=constant|template - 查询过滤条件（listGrantee/listGrantor/listRelegates 分页 pageNo/pageSize 等）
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
