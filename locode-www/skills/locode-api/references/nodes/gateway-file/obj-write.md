# 对象写入

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.ObjWrite`
- kind: `obj-write`
- nodeType: `obj-write`
- category: `gateway-file`
- description: 写入序列化对象

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 数据源，可以是任何对象
- `fileType`: enum; default=json; enum=json | xml; setter=enum - 文件类型，如 json、xml，默认为 json； String
- `fileName`: string; setter=typedValue, valueKinds=template|constant - 动态的文件名模版； String
- `rootName`: string; default=object; dependsOn={"field":"fileType","value":"xml"} - XML 根节点名称，仅 fileType=xml 时有效, 默认值为object； String
- `addTypeAttr`: boolean; default=false; dependsOn={"field":"fileType","value":"xml"} - XML 是否添加类型属性，默认 false； Boolean
- `fieldAsKeyAttr`: boolean; default=false; dependsOn={"field":"fileType","value":"xml"} - XML 字段是否作为key属性，默认 false； Boolean
- `flattenArray`: boolean; default=false; dependsOn={"field":"fileType","value":"xml"} - XML是否扁平化处理数组，默认 false； Boolean
- `ignoreNullValue`: boolean; default=false; dependsOn={"field":"fileType","value":"xml"} - XML 是否忽略null值，true时值为null的字段不生成标签，false时输出空标签；默认 false； Boolean
- `prettyFormat`: boolean; default=true; dependsOn={"field":"fileType","value":"xml"} - XML 是否格式化输出，true时缩进换行便于阅读；默认 true； Boolean
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `object`: 对象; object

### Outputs

- `file`: 文件; any
