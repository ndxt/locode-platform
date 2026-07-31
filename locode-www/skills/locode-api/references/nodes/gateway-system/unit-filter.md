# 单位筛选

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.UnitFilter`
- kind: `unit-filter`
- nodeType: `unit-filter`
- category: `gateway-system`
- description: 按单位筛选

## Config Props

- `filterType`: enum; enum=express | properties | roleFormula; setter=enum - 查询方式：express | properties | roleFormula
- `unitFilter`: string; dependsOn={"field":"filterType","value":"express"} - 机构过滤表达式，支持模板变量
- `propertyFilter`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"filterType","value":"properties"} - 机构属性过滤
- `formulaCode`: string; default=; dependsOn={"field":"filterType","value":"roleFormula"} - 权限表达式
- `calcParams`: object; default={}; setter=mapTable, valueKinds=constant|template; dependsOn={"field":"filterType","op":"in","values":["roleFormula","express"]} - 参数列表，支持模板变量
- `includeSubUnits`: boolean; default=false - 是否包含子机构
- `includeUsers`: boolean; default=false - 是否包含用户列表
- `asTree`: boolean; default=false - 是否返回树形结构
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

- `units`: 单位列表; array
