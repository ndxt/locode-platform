# html文件解析

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.HtmlParse`
- kind: `htmlParse`
- nodeType: `htmlParse`
- category: `gateway-data-proc`
- description: 按CSS/XPath选择器从HTML文本中抽取结构化数据

## Config Props

- `htmlType`: enum; default=string; enum=string | file; setter=enum - HTML来源类型:string(字符串)|file(文件)
- `htmlString`: object; required; default={"__type__":"variable","value":""}; setter=variable; dependsOn={"field":"htmlType","op":"in","values":["string"]} - HTML字符串数据集,通常为http节点respondType=string的输出
- `htmlFile`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"htmlType","op":"in","values":["file"]} - HTML文件
- `itemSelector`: string - 列表项选择器,匹配多个item每个抽一条;留空则整篇抽一条
- `fields`: array; default=[]; setter=objectList - 字段抽取规则列表
- `nextPageSelector`: string; default= - 下一页元素选择器(可选),配合cycle实现翻页
- `nextPageAttr`: string; default=href - 下一页链接属性名,默认href
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `html`: HTML; string

### Outputs

- `rows`: 数据列表; array
