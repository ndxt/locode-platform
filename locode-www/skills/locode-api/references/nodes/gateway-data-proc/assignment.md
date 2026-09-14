# 数据赋值

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Assignment`
- kind: `assignment`
- nodeType: `assignment`
- category: `gateway-data-proc`
- description: 给一个已存在的数据集进行赋值

## Config Props

- `targetData`: object; required; expression; default={"**type**":"leftValue","value":""}; setter=leftValue - 目标数据集，指向需要添加派生字段的数据集
- `assignType`: enum; default=assign; enum=assign | append | merge | property | delete; setter=enum - 赋值方式：assign | append | merge | property | delete，默认assign
- `property`: string; setter=text; dependsOn={"any":[{"field":"assignType","value":"append"},{"field":"assignType","value":"property"},{"field":"assignType","value":"delete"}]}
- `data`: any; required; setter=typedValue, valueKinds=constant|template|variable; dependsOn={"not":{"field":"assignType","value":"delete"}} - 根据描述语言生成新的数据集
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

## Business Assignment Patterns

Use `assignment` for deterministic business mutations on an existing dataset. Do not add a `script`
node just to set a default, assign a derived field, merge extra fields, append an item, delete a
property, or generate the next code with `nextValue(...)`.

`targetData` must be a writable dataset name:

```json
{ "__type__": "leftValue", "value": "save_payload" }
```

Do not target context roots such as `__request_body` or `__request_params` directly. First create a
writable dataset with `define-data`, or assign to a prior node dataset variable.

## assignType Usage

| assignType | Use                                         |
| ---------- | ------------------------------------------- |
| `assign`   | Replace the whole target dataset/value      |
| `property` | Set one property named by `property`        |
| `merge`    | Merge object fields into the target object  |
| `append`   | Append data under the named `property` list |
| `delete`   | Delete the named `property`                 |

Assign one generated code field:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload" },
  "assignType": "property",
  "property": "certNo",
  "data": {
    "__type__": "template",
    "value": "=if(isempty(node_max_code.maxCode), \"ORD0001\", nextValue(node_max_code.maxCode))"
  }
}
```

Merge audit fields:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload" },
  "assignType": "merge",
  "data": {
    "updatedBy": { "__type__": "template", "value": "=__session_user.userCode" },
    "updatedTime": { "__type__": "template", "value": "=currentTimestamp()" }
  }
}
```

Use `template` with `=expr` when the assigned value must keep number, boolean, object, array, or
date type. Use `{expr}` (or legacy `${expr}`) only when the result should be a string.
