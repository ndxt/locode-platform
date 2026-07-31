# 会话数据

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SessionData`
- kind: `session-data`
- nodeType: `session-data`
- category: `gateway-system`
- description: 会话数据操作

## Config Props

- `optType`: enum; enum=login | logout | kickOthers | sessionData; setter=enum - 操作类型：login(登录) | logout(登出) | kickOthers(踢掉其他会话) | sessionData(修改会话数据)
- `userId`: string; default=; setter=typedValue, valueKinds=template|constant - 用户ID（登录名 loginName 、用户代码 userCode、 电话号码 phoneNumber、 emailId），用于login操作
- `sessionData`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 会话数据JSON，用于sessionData操作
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

- `result`: 结果; object

## Runtime Notes

- This node is not a "get current session" node.
- To read the current login context in normal APIs, use value expressions such as
  `__session_user.userName`, `__session_user.userCode`, or `__session_login.topUnit`.
- Backend defaults missing `optType` to `sessionData`, which means "modify session data".
  `optType=sessionData` must provide non-empty `config.sessionData`; otherwise backend reports
  `sessionData` as blank.
- Use this node only for `login`, `logout`, `kickOthers`, or explicit session data modification.

## Config Props

- `optType`: enum; enum=login | logout | kickOthers | sessionData; setter=enum - 操作类型：login(登录) | logout(登出) | kickOthers(踢掉其他会话) | sessionData(修改会话数据)
- `userId`: string; default=; setter=typedValue, valueKinds=template|constant - 用户ID（登录名 loginName 、用户代码 userCode、 电话号码 phoneNumber、 emailId），用于login操作
- `sessionData`: object; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template - 会话数据JSON，用于sessionData操作
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 结果; object
