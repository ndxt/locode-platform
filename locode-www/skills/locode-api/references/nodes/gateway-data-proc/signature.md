# 数字签名

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Signature`
- kind: `signature`
- nodeType: `signature`
- category: `gateway-data-proc`
- description: 对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法

## Config Props

- `optType`: enum; default=sign; enum=sign | verify; setter=enum - sign | verify，默认sign
- `dataType`: enum; default=data; enum=file | data; setter=enum - file | data，默认data
- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template; dependsOn={"field":"dataType","value":"data"} - 待签名或者验证的数据，dataType=data时有效
- `file`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"dataType","value":"file"} - 文件数据，dataType=file时有效
- `password`: string; setter=typedValue, valueKinds=constant|template - 签名时是私钥，验证时是公钥
- `signatureValue`: string; dependsOn={"field":"optType","value":"verify"} - 签名值，只有验证时有这个值
- `encodeType`: enum; default=hex; enum=raw | base64 | hex; setter=enum - 签名值编码方式 raw | base64 | hex，默认HEX
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; any

### Outputs

- `output`: 签名结果; any
