# 条件分支

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Branch`
- kind: `branch`
- nodeType: `branch`
- category: `gateway-flow`
- description: 根据条件走不同路径

## Config Props

- `conditions`: array; default=[]; setter=objectList - 分支条件列表，真实执行表达式仍然写在边上。
- `elseBranch`: boolean; default=true - 是否保留 else 分支出口
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `condition`: 条件; any

### Outputs

- `true`: 是; any
- `false`: 否; any

## Hard Rules

- Editor JSON writes branch rules on `config.conditions[]`; do not write `expression` directly on
  edges.
- Every condition must include stable `id`, readable `name`, boolean `expression`, and numeric
  `order`.
- Use explicit boolean expressions such as `node_sql.size > 0`, `node_sql[0].stockNum >= qty`, or
  functions like `isempty(...)` / `isnotempty(...)`; do not use raw SQL query array fields such as
  `node_sql.stockId`.
- Outgoing branch edges use `sourceHandle` equal to a condition `id`, or `sourceHandle: "else"` for
  fallback.
- Do not generate deprecated `conditions[].stepOrder`; save/sync writes backend edge `stepOrder`
  from `conditions[].order`.
