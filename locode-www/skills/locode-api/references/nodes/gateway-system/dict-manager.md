# DictManager

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.DictManager`
- kind: `dict-manager`
- nodeType: `dict-manager`
- category: `gateway-system`
- description: 维护字典条目或目录。条目写入要求执行接口所属应用与同租户字典存在 W 关联。新增和更新返回实际对象，删除返回数量，删除目录会同时删除其条目。

## Config Props

- `optObject`: enum; default=item; enum=item | catalog; setter=enum - 操作对象：item 字典条目，catalog 字典目录，默认 item
- `optType`: enum; required; enum=create | update | delete; setter=enum - 操作类型：create 新增，update 更新，delete 删除；删除目录时同时删除其全部条目
- `catalogCode`: string; setter=typedValue, valueKinds=constant|template|variable - 字典目录编码；条目操作及目录更新、删除必填，新增目录时可省略并返回生成的编码
- `dataCode`: string; required; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"field":"optObject","value":"item"} - 字典条目编码；仅操作条目时必填
- `data`: object; required; setter=typedValue, valueKinds=constant|variable|template; dependsOn={"field":"optType","op":"in","values":["create","update"]} - 新增或更新的属性对象，不含主键或嵌套条目集合；更新仅修改已提供字段，可空字段显式 null 表示清空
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

- `result`: 维护结果; any
