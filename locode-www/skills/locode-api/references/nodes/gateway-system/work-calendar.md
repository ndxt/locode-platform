# 工作日历

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.WorkCalendar`
- kind: `work-calendar`
- nodeType: `work-calendar`
- category: `gateway-system`
- description: 工作日历操作

## Config Props

- `calcType`: enum; enum=isWorkDay | calcHolidays | calcWorkDays | calcWorkingDeadline | rangeHolidays | rangeWorkDays; setter=enum - 计算类型：isWorkDay | calcHolidays | calcWorkDays | calcWorkingDeadline | rangeHolidays | rangeWorkDays
- `startDate`: string; required; default=; setter=typedValue, valueKinds=template|constant - （开始）日期
- `endDate`: string; setter=typedValue, valueKinds=template|constant; dependsOn={"field":"calcType","op":"in","values":["calcHolidays","calcWorkDays","rangeHolidays","rangeWorkDays"]} - 结束日期（calcHolidays、calcWorkDays、rangeHolidays、rangeWorkDays时必填）
- `timeLimit`: string; setter=typedValue, valueKinds=constant|template; dependsOn={"field":"calcType","value":"calcWorkingDeadline"} - 时间期限，格式如'5D'表示5天（calcWorkingDeadline时必填）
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

- `calendar`: 日历; object
