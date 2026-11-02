# HTTP 请求

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Http`
- kind: `http`
- nodeType: `http`
- category: `gateway-http`
- description: 调用第三方 HTTP(S) REST 服务

## Config Props

- `httpServiceId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - HTTP(S)服务资源ID,必填,在资源管理中配置
- `method`: enum; default=get; enum=get | post | put | delete; setter=enum - HTTP请求方法:get|post|put|delete,默认post
- `url`: string; required; setter=typedValue, valueKinds=constant|template - 相对URL路径,相对于httpServiceId配置的baseUrl的路径
- `inheritParameter`: boolean; default=false - 是否继承上游请求参数,默认false
- `parameters`: object; default={}; setter=mapTable, valueKinds=constant|template - 请求参数MAP
- `inheritHeader`: boolean; default=false - 是否继承上游请求头,默认false
- `headers`: object; default={}; setter=mapTable, valueKinds=constant|template - 自定义请求头MAP
- `inheritCookie`: boolean; default=false - 是否继承上游Cookie,默认false
- `cookies`: object; default={}; setter=mapTable, valueKinds=constant|template - 自定义Cookie MAP
- `bodyType`: enum; enum=multipart | file | json | form | soap; setter=enum; dependsOn={"field":"method","op":"in","values":["post","put"]} - 请求体类型:multipart|file|json|form|soap,仅POST/PUT有效
- `body`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=constant|template|variable|variable-template|json-string|json-string-template; dependsOn={"field":"method","op":"in","values":["post","put"]} - 请求体内容,根据bodyType格式化
- `fileFieldName`: string; default=file; dependsOn={"all":[{"field":"method","op":"in","values":["post","put"]},{"field":"bodyType","op":"in","values":["file","multipart"]}]} - 文件字段名,文件上传时的表单字段名,仅bodyType=file或multipart时有效
- `file`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"all":[{"field":"method","op":"in","values":["post","put"]},{"field":"bodyType","op":"in","values":["file","multipart"]}]} - 文件数据,仅bodyType=file或multipart时有效
- `timeOut`: number; default=300000 - 超时时间,单位毫秒,默认300000(5分钟)
- `respondType`: enum; default=json; enum=json | string | innerJson | file; setter=enum - 响应处理方式:json|string|innerJson|file,默认json
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `request`: 请求参数; object

### Outputs

- `response`: 响应结果; object
