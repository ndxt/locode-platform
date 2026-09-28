# 基础数据迁移

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.BasicDataMigration`
- kind: `basic-data-migration`
- nodeType: `basic-data-migration`
- category: `gateway-system`
- description: 按对象、目录及筛选范围预览和异步迁移，自动补齐前置；scope + planDigest 绑定预检，展示预测与实际快照；rulesPreview/rulesSave 支持 presets + decisions，返回目录/明细模拟统计及数据版本绑定 receipt，保存后统一预检；pause/resume/stop 使用 runId + controlVersion + commandId；configure: rootPlacements[源根]={mode:ROOT} 表示无父机构迁入，{mode:PARENT,parentUnit:目标编码} 表示迁入已有机构下；roots 为原有显式绑定，preserveRootAttributes=true 保留绑定目标资料；仅目标租户管理员可用

## Config Props

- `action`: enum; required; default=overview; enum=overview | configure | compare | differences | detail | decide | preview | synchronize | runs | run | pause | resume | stop | results | retry | workspace | effects | rulesPreview | rulesSave | groups | groupPreview | groupDecide | report | script-definition - 迁移操作
- `input`: any; default=; setter=typedValue, valueKinds=constant|template|variable - 迁移请求对象；应用、租户与来源由服务端确定
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `params`: 请求参数; object

### Outputs

- `result`: 迁移结果; object
