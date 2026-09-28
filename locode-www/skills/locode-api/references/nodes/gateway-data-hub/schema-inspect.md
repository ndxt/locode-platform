# 结构探查

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.SchemaInspect`
- kind: `schema-inspect`
- nodeType: `schema-inspect`
- category: `gateway-data-hub`
- description: 探查数据源的表/视图、列、主键、外键、索引结构；只读，不依赖元数据表

Before generating with this contract, read [Usage rules](skill://locode-api/references/usage/gateway-data-hub/schema-inspect.md).

## Config Props

- `databaseId`: string; required; setter=commandEnum, command=locode.database.listBoundResourceOptions - 数据库资源ID
- `catalog`: string; default=; setter=text - catalog 名过滤（MySQL 中 catalog=database）；省略探查所有 catalog，MySQL 跨库时用此项限定单库
- `schema`: string; default=; setter=text - schema 名过滤；省略时探查当前连接可访问的全部 schema（系统库默认排除）
- `objectName`: string; default=%; setter=text - 对象名过滤，支持 % 通配，默认 %
- `objectTypes`: string; default=TABLE; setter=text - 对象类型，逗号分隔，如 TABLE,VIEW；默认 TABLE
- `maxObjects`: number; default=200 - 最大对象数，默认 200，上限 2000；超过截断并标记 truncated=true
- `maxDetailsPerObject`: number; default=500 - 单个对象每种明细(列/索引/外键)的采集上限，默认 500，上限 5000；超过截断并在对象 truncatedDetails 标记
- `includeColumns`: boolean; default=true - 是否输出列、主键
- `includeIndexes`: boolean; default=true - 是否输出索引
- `includeForeignKeys`: boolean; default=true - 是否输出外键
- `includeSystemSchema`: boolean; default=false - 是否包含 information_schema/mysql/pg_catalog 等系统 schema
- `requiredCatalogs`: string; default=; setter=text - 调用方声明本次必须可见的 catalog 列表，逗号分隔；元数据未返回其中任一 catalog 时记入 inaccessibleObjects 并令 totalKnown=false，避免权限过滤被误判为对象删除
- `flattenDetails`: boolean; default=false - 为 true 时附加有界的 indexSummaries/indexColumns/foreignKeyRelations/detailIssues 扁平数组，便于通用 cycle/map 逐行投影，不改变 tables 原有结构
- `maxFlatDetails`: number; default=5000; dependsOn={"field":"flattenDetails","value":true} - flattenDetails 所有扁平数组共享的总行上限，默认 5000，上限 20000；超限时 flatTruncated=true 并按部分扫描处理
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

- `result`: 结构信息; object
