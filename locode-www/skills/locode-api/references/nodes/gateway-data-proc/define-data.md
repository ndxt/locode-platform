# 定义数据

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.DefineData`
- kind: `define-data`
- nodeType: `define-data`
- category: `gateway-data-proc`
- description: 根据描述语言生成一个新的数据集

## Config Props

- `jsonValue`: any; required; default={}; setter=code - 根据描述语言生成新的数据集
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- none

### Outputs

- `output`: 数据集; object

## Business Data Shaping

Use `define-data` to create a writable intermediate dataset before saving or calling another node.
This is preferred over `script` when the API only needs to copy request fields, add defaults, or
prepare a save payload.

Common pattern:

```json
{
  "id": "save_payload",
  "kind": "define-data",
  "config": {
    "jsonValue": {
      "userCode": { "__type__": "template", "value": "=__request_body.userCode" },
      "userName": { "__type__": "template", "value": "=__request_body.userName" },
      "createdBy": { "__type__": "template", "value": "=__session_user.userCode" },
      "createdTime": { "__type__": "template", "value": "=currentTimestamp()" }
    }
  }
}
```

Downstream nodes should read the dataset with:

```json
{ "__type__": "variable", "value": "save_payload" }
```

For later field changes, connect through an `assignment` node and target the same writable dataset
with `leftValue`.
