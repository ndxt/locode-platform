# 数据解密

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Decipher`
- kind: `decipher`
- nodeType: `decipher`
- category: `gateway-data-proc`
- description: 对数据进行解密

## Config Props

- `data`: object; required; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 数据集名.变量名
- `decipherObject`: enum; enum=data | file | field; setter=enum - 解密对象：field ｜ file ｜ data ： 字段｜文件｜数据
- `cipherField`: string; required; dependsOn={"field":"decipherObject","value":"field"} - 待解密的字段
- `plainField`: string; required; dependsOn={"field":"decipherObject","value":"field"} - 解密后的添加的明文字段
- `algorithm`: enum; default=AES; enum=AES | SM2 | SM4 | AES_CBC | SM4_CBC; setter=enum - 加密算法：AES | SM2 | SM4 | AES_CBC | SM4_CBC，默认AES
- `password`: string; required; setter=typedValue, valueKinds=constant|template - 密码 algorithm = AES_CBC | SM4_CBC 密码长度为32bytes
- `encodeType`: enum; default=raw; enum=raw | base64 | hex; setter=enum - 编码方式：raw | base64 | hex，默认raw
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

- `output`: 解密结果; any
