# 元数据更新

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.Update`
- kind: `update`
- nodeType: `update`
- category: `gateway-database`
- description: 根据元数据中的表结构自动更新数据库，支持级联更新

## Config Props

- `tableId`: string; required; setter=commandEnum, command=locode.database.listMetadataTableOptions - 元数据表ID
- `updateType`: enum; default=update; enum=new | update | delete | merge | softDelete | updateWithVersion; setter=enum - 修改类别
- `data`: object; required; default={"**type**":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 待更新的数据集。new/update/merge/updateWithVersion 使用对象字段，delete/softDelete 使用主键 Map；都必须使用原始元数据 propertyName，例如 userCode、userName；只有元数据字段名就是 id 时才用 id。不要使用过滤后缀 id_eq / userCode_eq，也不要使用物理列名。删除主键字段应和请求参数同名，例如 userCode -> \_\_request_params.userCode，不要改成 id。
- `withChildrenDeep`: number; default=1 - 级联查询深度，默认1
- `relations`: array; default=[]; setter=stringList - 按精确关系路径级联更新，例如 items、items.details；与 withChildrenDeep 互斥，空数组仅更新根对象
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

- `result`: 更新结果; object

## Relations

`relations` 按元数据中已定义的精确关系路径级联写入子表，例如 `["items", "items.details"]`，
语义与 `query.relations` 对应。它与 `withChildrenDeep` 互斥：显式配置两者会失败。

- `relations` 缺省 = `withChildrenDeep=1` 的旧级联语义。
- `relations: []`（空数组）只更新根对象，不级联。
- 配置 `relations` 时会校验写权限；根对象与子对象主键在写入后回填到输出。
- 路径存在性、深度、数量与循环在写入前校验。

输入对象的子数据属性名必须与真实元数据关系名称逐段一致。例如关系为 `items`，
`data` 必须包含 `{ "items": [...] }`；请求若使用 `lines`，先用 `map` 转成 `items`。
`relations: ["items"]` 只选择关系，不会把 `lines` 自动改名；改为 `withChildrenDeep`
同样不会改名。缺少子数据时可能只保存根对象，不能以返回数组或 HTTP 成功证明级联成功。
经授权执行写入测试后，按返回主键回读主表和子表，核对行数、外键及字段值。

## tableId Resolution

`tableId` is the published metadata table id. For bound DB resources, use
the target `database-er-ai-table-context.metadataTableId` when the index and table context have
`classification: "metadata_backed"`. Use the `database-er-ai-context` index only to locate the
target table context file.

Do not read ER raw graph JSON, module `table-design`, or old `__db` / `__meta` sidecars to infer
this value. If metadata was just synchronized, refresh/re-read the derived index and target table
context and then use its `metadataTableId`.

Never use the API document id, Gateway node id, generated short DB table id for an already synced
table, parent/display id such as `table:USERS`, `physicalTableId`, physical id such as
`<resourceId>:users`, or `draftTableId`.

## Ports

### Inputs

- `data`: 数据; object

### Outputs

- `result`: 更新结果; object
