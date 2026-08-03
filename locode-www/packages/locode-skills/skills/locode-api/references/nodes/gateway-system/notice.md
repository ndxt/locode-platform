# 通知

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Notice`
- kind: `notice`
- nodeType: `notice`
- category: `gateway-system`
- description: 发送通知

## Config Props

- `sendType`: enum; default=inner; enum=email | im | inner; setter=enum - 发送类型：email(邮件) | inner(内部消息)，默认inner
- `userType`: enum; default=system; enum=system | extra; setter=enum - 接收用户类别：system(系统内用户) | extra(系统外用户)
- `receivers`: string; expression; default=; setter=expression; dependsOn={"field":"userType","value":"system"} - 接收用户代码列表，多个用逗号分隔
- `subject`: string; expression; default=; setter=expression - 消息主题
- `content`: string; expression; default=; setter=expression - 消息内容
- `msgType`: enum; default=message; enum=message | notify | warning; setter=enum - 消息类别: message 消息、 notify 通知、 warning 警告
- `optTag`: string; expression; default=; setter=expression - 关联业务主键
- `extraParams`: string; default=; setter=typedValue, valueKinds=constant|template - 其他参数，userType=extra是必填转换为字符串长度不超过500
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `notice`: 通知; object

### Outputs

- `result`: 结果; object
