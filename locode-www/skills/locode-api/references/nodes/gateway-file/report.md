# 报表

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Report`
- kind: `report`
- nodeType: `report`
- category: `gateway-file`
- description: 生成报表文件

## Config Props

- `data`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 变量， 数据集就用这个
- `fileName`: string; setter=typedValue, valueKinds=template|constant - 文书文件名
- `templateFile`: object; default={"**type**":"fileId","value":""}; setter=file, valueKinds=filePath|fileId|variable - Word 模板文件
- `toPdf`: boolean; default=false - true | false 文件是否转换为pdf
- `pictures`: object; default={}; setter=mapTable, valueKinds=constant|template - 图片MAP
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `file`: 文件; any

## Download Usage

Use `report` for Word/formatted-document downloads. The node generates a file dataset, and the final
`end` node must return that dataset as a file:

```json
{
  "kind": "end",
  "config": {
    "resultType": "file",
    "returnData": { "__type__": "variable", "value": "node_report" }
  }
}
```

Required report config:

- `data`: object data for the Freemarker template. Prefer a `script` node to merge main record,
  detail rows, totals, and display text into one object, then bind
  `{ "__type__": "variable", "value": "node_script" }`.
- `templateFile`: uploaded `.docx` template reference. Supported value kinds are `fileId`,
  `filePath`, and `variable`. Example:
  `{ "__type__": "filePath", "value": "P5r46zx8:blank-cert/templates/空白证书申领表.docx" }`.
- `fileName`: output name without `.doc`, `.docx`, or `.pdf`; backend appends `.docx` when
  `toPdf=false` and `.pdf` when `toPdf=true`.
- `toPdf`: keep `false` unless the user explicitly requested PDF.

When `report` is connected to `end`, use `sourceHandle: "file"` and `targetHandle: "result"`.
`end.returnData.value` is the report node id, not `node_report.file`.

## Anti-Patterns

- Leaving `templateFile` blank.
- Binding array rows directly to `data` when the Word template expects one main object.
- Including a file extension in `fileName`.
- Returning the report node through `resultType: "data"` or front-end JavaScript download code.
