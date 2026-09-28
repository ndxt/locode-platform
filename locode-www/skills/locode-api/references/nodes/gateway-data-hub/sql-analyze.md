# SQL 分析

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SqlAnalyze`
- kind: `sql-analyze`
- nodeType: `sql-analyze`
- category: `gateway-data-hub`
- description: 对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 增强语法；不执行 SQL

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/sql-analyze.md).

## Config Props

- `sql`: string; required; default=; setter=code - 待分析的 SQL 文本；支持参数驱动 SQL 增强语法（{table:alias} 外置过滤占位符、[(expr)(params)|stmt] 与 [params|stmt] 内置条件块）
- `dialect`: string; default=mysql; setter=text - 方言提示（mysql/postgresql/oracle 等，可选，当前主要用于标注）
- `defaultSchema`: string; default= - 默认 schema 标注；不拼接进 SQL，不改变原文解析结果
- `sampleParams`: object; default={}; setter=mapTable, valueKinds=variable|template|constant - 示例参数 Map；提供时额外输出按这些参数翻译后的实际 SQL（translatedSampleSql），用于预览参数驱动 SQL 的运行形态
- `expandOnly`: boolean; default=false - 仅返回增强语法全展开后的 SQL（resolvedSql），不做语句类型/表/列等结构分析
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

- `result`: 分析结果; object
