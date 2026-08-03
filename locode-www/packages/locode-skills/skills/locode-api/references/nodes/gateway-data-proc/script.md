# JS 脚本

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Script`
- kind: `script`
- nodeType: `script`
- category: `gateway-data-proc`
- description: 利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理

## Config Props

- `scriptType`: enum; default=js; enum=python | js; setter=enum - python | js
- `scriptText`: string; required; setter=code - js/python 脚本，必须包含 runOpt(var bizModel) 函数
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

- `output`: 输出; any

## Hard Rules

- Generate `config.scriptText`; do not generate legacy `config.code`.
- Do not generate `config.variableName`. The backend stores a non-null script return value under
  the script node id, not under a separate variable name.
- `scriptText` must define `runOpt(bizModel)`. Backend compiles the text and calls exactly
  `runOpt` with the current `BizModel`.
- Return the data that downstream nodes or the end node should use. If `runOpt` returns `null` or
  `scriptText` is blank, backend returns success count `0` and does not store useful node data.
- Access request/body data through `bizModel.getDataSet("__request_params")`,
  `bizModel.getDataSet("__request_body")`, or upstream node ids such as
  `bizModel.getDataSet("node_query")`.
- Backend stores the current `UserInfo` Java bean in `bizModel.getDataSet("__session_user")`.
  The user's display name is `UserInfo.userName`, exposed reliably to JS as
  `sessionUser.getUserName()`. Do not rely only on `sessionUser.userName` or
  `sessionUser.get("userName")`; generated scripts that need the current operator should use the
  Java-bean-compatible helper below.
- When reading a `sql-query` result dataset, returned SQL column labels have already been converted
  from `snake_case` to camelCase. For example, `SELECT stock_num ...` is read as
  `stock.get("stockNum")`; do not use `stock.get("stock_num")`.
- In an end node, return the script node id, for example
  `{ "__type__": "variable", "value": "node_script" }`; do not return a deleted legacy
  `variableName`.

## Minimal Config

```json
{
  "scriptType": "js",
  "scriptText": "function runOpt(bizModel) {\n  var body = bizModel.getDataSet(\"__request_body\");\n  return body;\n}"
}
```

## Current User Helper

Use this exact shape when a script node needs the current operator name for backend-created
fields such as `creatorName`, `operatorName`, or `INSTOCK_USER_NAME`:

```js
function getBeanValue(obj, key) {
  if (obj == null) return null;
  if (typeof obj.get === 'function') {
    var mapValue = obj.get(key);
    if (mapValue != null) return mapValue;
  }
  if (obj[key] != null) return obj[key];
  var getter = 'get' + key.charAt(0).toUpperCase() + key.slice(1);
  if (typeof obj[getter] === 'function') return obj[getter]();
  return null;
}

function asString(value) {
  return value == null ? '' : String(value).trim();
}

function getCurrentUserName(bizModel) {
  var sessionUser = bizModel.getDataSet('__session_user');
  var userName = asString(getBeanValue(sessionUser, 'userName'));
  if (userName !== '') return userName;
  var userCode = asString(getBeanValue(sessionUser, 'userCode'));
  if (userCode !== '') return userCode;
  throw new Error('无法获取当前登录人');
}
```

Backend source facts:

- `__session_user` is `net.locode.platform.system.po.UserInfo`.
- `UserInfo.userName` maps to database column `USER_NAME` and Java getter `getUserName()`.
- `__session_login` is `net.locode.platform.system.po.LoginInfo`; it has `userCode`, `topUnit`,
  `loginIp`, etc., but no `userName`.
