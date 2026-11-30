# JS 脚本 — Usage

## Hard Rules

- Generate `config.scriptText`; do not generate legacy `config.code`.
- Do not generate `config.variableName`. The backend stores a non-null script return value under
  the script node id, not under a separate variable name.
- `scriptText` must define `runOpt(bizModel)`. Backend compiles the text and calls exactly
  `runOpt` with the current `BizModel`.
- Return the data that downstream nodes or the end node should use. If `runOpt` returns `null` or
  `scriptText` is blank, backend returns success count `0` and does not store useful node data.
- `bizModel.getDataSet(name)` reads a named dataset. Prefer the script's return value for downstream
  use; the engine stores it under the script node id. If a separate named dataset is needed,
  `bizModel.putDataSet(name, value)` is the actual Java API; `bizModel.set(...)` is not an API.
- `String(javaValue)` produces a JavaScript string. Compare it with JavaScript operators or use
  JavaScript string methods; it does not have Java's `equalsIgnoreCase` method. Read Java bean
  values through their actual getters before converting them.
- Access request/body data through `bizModel.getDataSet("__request_params")`,
  `bizModel.getDataSet("__request_body")`, or upstream node ids such as
  `bizModel.getDataSet("node_query")`.
- Backend stores the current `UserInfo` Java bean in `bizModel.getDataSet("__session_user")`.
  The user's display name is `UserInfo.userName`, exposed reliably to JS as
  `sessionUser.getUserName()`. Do not rely only on `sessionUser.userName` or
  `sessionUser.get("userName")`; generated scripts that need the current operator should use the
  Java-bean-compatible helper below.
- When business data needs the target tenant, use `bizModel.fetchTopUnit()`. The platform uses
  the target API and the authenticated caller for authorization. Keep `__session_login.topUnit`
  for login auditing. Omit scripted login-tenant comparisons, copied permission checks and
  generic security or idempotency guards. Preserve explicit business rules such as which
  records a user may see. See the Context Roots section of [Value expressions](../../value-expressions.md).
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
