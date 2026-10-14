# 流水号

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SerialNumber`
- kind: `serial-number`
- nodeType: `serial-number`
- category: `gateway-system`
- description: 生成流水号

## Config Props

- `codeCode`: string; required; setter=typedValue, valueKinds=constant|template - 序列号代码（必填）
- `optTye`: enum; default=new; enum=new | view; setter=enum - 序列号类型：new(生成) | view(预览)，默认new
- `baseDateType`: enum; default=Y; enum=Y | M | W | D | N; setter=enum - 基准日期类型：Y(年) | M(月) | W(周) | D(日) | N(无周期)，默认Y
- `lshField`: string; default=lsh - 返回结果中序列号字段名，默认lsh
- `owner`: string; default=; setter=typedValue, valueKinds=constant|template - 序列号拥有者代码，默认空
- `isBaseDate`: boolean; default=false - 是否使用自定义基准日期，默认false
- `codeBaseDate`: string; default=; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"isBaseDate","value":true} - 自定义基准日期，默认当前时间
- `template`: string; default=lsh - 序列号模板，支持变量替换
- `databaseId`: string; setter=typedValue, valueKinds=constant|template - 可选数据库资源；配置后流水号与该资源业务写入使用同一事务，留空沿用平台流水号
- `serialTable`: string; default=LOCODE_OPT_NUMBER_POOL; setter=typedValue, valueKinds=constant|template - 资源流水池表名；必须有 OWNER_CODE、CODE_CODE、CODE_DATE、CUR_NO、CREATE_TIME、LAST_CODE_TIME 列及三列主键
- `minValue`: number; default=0; setter=typedValue, valueKinds=constant|template - 资源模式已使用序号下限，默认0；只提高下限，不重置已有流水号
- `maxValue`: number; setter=typedValue, valueKinds=constant|template - 资源模式序号上限；留空为Long.MAX_VALUE，达到上限后拒绝分配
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

- `serialNo`: 流水号; string
