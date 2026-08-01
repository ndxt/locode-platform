# DDE 数据治理需求与现有算子差距分析（第二步）

> 状态：基于代码事实和两份现有方案的差距评审稿
> 日期：2026-08-01
> 输入：`data-governance-operators-plan.md`、`phase1-batch-operator-enhancement-plan.md`、第一步现状盘点及 DDE 后端实现
> 原则：先判断现有组合是否足够，再判断兼容增强，最后才新增算子；不把数据治理领域表结构放入 Locode 平台核心。

## 1. 评审结论

### 1.1 原方案的方向正确，但首期新增 12+5 个节点过宽

原方案正确坚持了三条边界：Locode 是研发平台，不是治理业务平台；治理业务数据存项目数据库；规则作为输入数据而不是平台固定仓库。这三点继续保留。

但把 `schemaInspect/sqlAnalyze/graphTraverse/dataSample/dataProfile/datasetCompare/valueNormalize/codeMap/similarityMatch/deduplicate/recordMerge/classify` 全部作为首期独立节点，会带来：

- AI 生成流程图可用节点数量显著增加；
- 同一能力被 `map/filter/join/check/stat/toTree` 和新节点重复表达；
- 每个新节点都要增加 Java 注册、契约、fixture、文档、测试和权限/日志语义；
- 输出形态、错误计数、离线大数据边界尚未在现有节点中稳定，新增节点会把不稳定约定复制出去。

建议首期只保留 **3 个真正的新通用原语**（结构探查、SQL 语义分析、记录相似匹配），把质量剖析、对账、标准化、分类、树/图关系、异常检测优先落到现有节点的契约增强和组合中。增量/流式能力另设门槛，不和首期批处理一起交付。

### 1.2 能力分三种处理方式

| 决策 | 判定条件 | 本次典型项 |
| --- | --- | --- |
| 现有组合 | 已有节点表达完整语义，缺点只是流程编排 | 码值映射、分类、问题台账/整改、生命周期、schemaCompare、anomalyDetect |
| 现有增强 | 算法属于现有节点职责，缺少输入来源、输出细节或规模边界 | `check`、`desensitize`、`compare`、`stat`、`map`、`toTree`、`sqlQuery/sqlWrite` |
| 新增原语 | 需要新的解析器/算法或资源游标，不能靠表达式安全可靠实现 | `schemaInspect`、`sqlAnalyze`、`recordMatch`；后续可能是 `incrementalRead` |

## 2. 数据治理能力域与现有覆盖度

评分：0=没有；1=可拼装但易出错；2=已有稳定基础但需契约增强；3=可直接作为研发原语。

| 能力域 | 现有节点 | 覆盖 | 主要缺口 |
| --- | --- | ---: | --- |
| 项目数据模型和 CRUD | `query/update/sqlQuery/sqlRun/sqlWrite` | 2 | 数组输出、分页、主键回填、事务/失败行契约不统一 |
| 多源接入 | `sqlQuery/http/esQuery/redisRead/csvRead/excelIn/objRead/sqliteIn/ftpDownload` | 2 | 数据源 schema、游标、采样和统一资源门禁 |
| 结构目录 | `query`（平台元数据）+ SQL 手工查询 | 1 | 缺少任意 DataService 的结构、索引、约束、关系探查 |
| SQL 血缘/影响分析 | `script`、`map` 可做字符串处理 | 0-1 | 缺少方言感知 SQL 解析和不可解析项说明 |
| 数据过滤/字段转换 | `map/filter/append/assignment` | 3 | 规则输入和标准化内置函数不足；全量内存 |
| 质量规则 | `check` + `filter/stat` | 2 | 当前只认平台 ruleId，失败输出与标注输出冲突，租户读取不安全 |
| 数据脱敏/保护 | `desensitize/encrypt/decipher/signature` | 2 | 策略来源、密钥引用、日志遮蔽、失败关闭 |
| 质量剖析 | `stat/interLine/crossTable/map` | 1-2 | 空值/唯一率/分位数/模式/分布没有统一摘要 |
| 源目标对账 | `intersect/minus/union/join/compare/stat` | 2 | `compare` 只支持单对象；缺 key 缺失、字段差异、容差和限制 |
| 标准化/码值 | `map/join/dictionary/check` | 2 | 规则驱动清洗和未匹配/冲突的解释字段 |
| 层级/血缘图 | `toTree/sortAsTree/cycle(traverseTree)` | 1-2 | 任意边图路径、环、拓扑和影响范围 |
| 相似匹配/去重 | `join`（严格/正则匹配）+ `script` | 1 | 无阻断、相似度、字段分和候选解释 |
| 分类/敏感发现 | `check/map/filter/dictionary` | 2 | 通用标签/置信度/待确认输出 |
| 异常检测 | `stat/interLine/filter/check` | 1 | 没有统一基线、窗口和异常原因 |
| 策略求值 | `branch/filter/check` | 1-2 | 没有主体/资源/动作/环境与 obligations 的通用输出 |
| 批处理 | `sqlQuery` 分页/离线 + `sqlWrite` 1000 行批次 | 2 | 游标/最大行/超时/取消/检查点没有明确协议 |
| 流式消费 | 当前注册表无 Kafka 消费节点 | 0 | 旧文档有 Kafka 描述，但当前代码没有对应注册实现 |
| 整改/审批/通知 | 工作流、`notice/logWrite/workCalendar` | 3 | 仅需项目业务表和组合 API，不需领域算子 |

## 3. 对原方案 17 个新增算子的逐项判断

### 3.1 结构、血缘和探查

| 原方案类型 | 现有能力/组合 | 判断 | 处理建议 |
| --- | --- | --- | --- |
| `schemaInspect` | `query` 只能读平台 `MetaTable`；`sqlQuery` 可以由项目手写数据库方言的 `information_schema` 查询，但不能统一索引/约束/关系 | **新增** | 首期新原语。输入资源 ID、对象范围和字段白名单，输出中性结构数据集；不写平台 `MetaTable` |
| `sqlAnalyze` | `script`/`map` 可做简单正则，无法可靠解析 CTE、子查询、方言、别名和不可解析位置 | **新增** | 首期新原语。解析失败也要返回安全的不可解析项，不伪造血缘 |
| `graphTraverse` | `toTree`/`sortAsTree` 可构建森林；`cycle.traverseTree` 只遍历嵌套 children；`join` 只连两表 | **增强/暂缓新增** | 先扩展 `toTree` 或提供项目侧图算法组合，统一节点/边字段、环检测和最大深度；只有路径/拓扑需求无法用组合时再独立 `graphTraverse` |
| `schemaCompare` | `schemaInspect` 输出是普通结构数据集；增强后的 `compare`、`minus/intersect/join` 能计算对象/字段差异 | **不新增** | `schemaInspect(A) → schemaInspect(B) → compare/joins → map → sqlWrite` |

### 3.2 质量、采样和对账

| 原方案类型 | 现有能力/组合 | 判断 | 处理建议 |
| --- | --- | --- | --- |
| `dataSample` | `sqlQuery` 已有分页/离线，`sort/filter` 可做 head/区间；随机和分层可由 SQL 或 `script` 原型实现 | **现有增强** | 先给 `sqlQuery` 增加明确的 `sample` 语义或提供受限抽样配置，不再新增通用节点；集合随机抽样若没有稳定算法再评估独立节点 |
| `dataProfile` | `stat` 有分组统计，`map` 能计算字段，`crossTable` 能做分布；没有统一空值率/唯一率/分位数/长度/模式摘要 | **现有增强，必要时新增** | 首先给 `stat` 增加 `profile` 模式且输出固定摘要；若实现造成 `stat` 职责膨胀，再拆成一个 `dataProfile`，不同时增加 sample/profile 两个节点 |
| `datasetCompare` | `intersect/minus/union/join` 已有 key 集合运算；`compare` 能做单对象字段 diff；`stat` 可计数 | **增强 `compare`** | 支持 `keyFields/compareFields/tolerance/mode/maxDetails`，输出 summary、missing、extra、changed；不创建质量问题 |
| `anomalyDetect` | `stat`、`interLine`、`filter`、`check` 可实现阈值/IQR/Z-score 流程 | **现有组合/后置** | 先通过项目基线表 + `stat/map/check` 组合；稳定算法和基线模型被两个以上场景复用后再决定新节点 |

### 3.3 标准化、分类和策略

| 原方案类型 | 现有能力/组合 | 判断 | 处理建议 |
| --- | --- | --- | --- |
| `valueNormalize` | `map` 表达式、`append`、`script`，可处理空白/大小写/日期/数字；`check` 可标记无法转换 | **增强 `map`** | 增加受限内置转换函数和规则数据集输入，返回字段处理统计/失败明细；不再复制一个“字段映射节点” |
| `codeMap` | `query/sqlQuery` 读项目码表，`join` 按 key 连接，`map` 选择目标码，`dictionary` 读平台字典 | **现有组合** | 提供标准模板 API；只有未匹配/多匹配/冲突在组合中无法解释时，才给 `map` 增加 lookup 模式 |
| `classify` | `check` 可按规则返回真假和消息，`map` 可映射标签，`filter` 分流 | **增强 `check`** | 增加 `resultMode=boolean|labels`、规则命中列表/置信度/待确认项；避免独立分类节点固化治理术语 |
| `policyEvaluate` | `check/filter/branch` 可以求值，`query` 读项目规则，`desensitize` 处理结果 | **后置评估** | 首期只定义项目侧组合约定；若确实需要 deny + filter/mask obligations 的统一决策输出，再新增中性策略节点，不能先建治理策略仓库 |

### 3.4 匹配、去重和合并

| 原方案类型 | 现有能力/组合 | 判断 | 处理建议 |
| --- | --- | --- | --- |
| `similarityMatch` | `join` 支持严格相等或右值正则；`script` 可写任意原型，但无候选阻断/分数解释 | **新增** | 首期新增一个 `recordMatch`，覆盖候选对、字段分、总分、阈值、拒绝原因；输入/输出必须业务中性 |
| `deduplicate` | 对同一数据集自连接、排序、分组可以做简单重复；复杂匹配需要脚本 | **由 `recordMatch` + 组合替代** | `recordMatch(data,data)` 输出候选组，再 `stat/map` 生成组摘要；不新增第二个去重节点 |
| `recordMerge` | `assignment.merge`、`map`、`update`、工作流人工确认可生成黄金记录 | **现有组合** | 匹配候选交给页面/工作流确认；字段生存规则用项目规则表驱动 `map`，结果用 `sqlWrite/update` 存项目表 |

## 4. 对 phase1 六算子方案的代码核对

phase1 的“数据集与 ResponseData 分离、不引入统一 OperationResult envelope、sqlQuery/sqlWrite 承担批处理”与当前引擎契约一致，应保留。但其中一些“现状判断”或实现要求必须按代码重新排优先级。

### 4.1 `check`

方案提出 `platformRules/metadataTableIds/rules` 三种来源、输出同形标注数据。这是合理目标，但当前代码实际是：

- 读取 `checkRules` 数组和 `ruleRefTableMate`；
- 通过 `DataCheckRuleManager.listRulesByIds` 查询规则，该查询只按 ruleId，不带当前 `topUnit`，不能直接满足 system 公共规则边界；
- `appendResult/appendMsg` 默认均为 false；
- 逐条把失败明细 `{data,ruleId,ruleName,checkField,checkValue,errorMsg}` 收集到新的 `errorDataList`，节点数据集不是原数据集；
- `DataCheckResult.checkData` 对空值是否通过由传入的 `nullAsTrue=false` 固定决定，规则/字段/重复 key/公式异常没有统一预校验。

因此实现顺序应是：

1. 先增加租户限定的规则读取服务，并覆盖 system 规则；
2. 明确 `resultMode=annotated|errors`，不要在一个默认值里同时改变旧语义；
3. 增加输入规则模型和受限公式校验；
4. 以计算阶段和应用阶段避免 `stop` 时半写入；
5. 最后才加入标签/分类输出。

### 4.2 `desensitize`

当前只接受 `leftValue + desensitizeFields`，调用固定 `DesensitizeOptUtils` 并原地覆盖；没有 `policies` 数据集、密钥引用、未知规则预校验或统一失败关闭。phase1 的方向正确，但“规则字段在整个数据集中从未出现视为配置错误”需要明确是否适用于稀疏对象；更安全的默认是：规则定义错误失败，单行缺失字段跳过并计数。

### 4.3 `query/update`

- `query` 已支持 get/list、分页对象和数据范围，但仍保留 `desensitize` 参数，且列表可从 `queryParams` 读取旧的 `pageNo/pageSize`；应先确定新字段优先级，再删除隐式来源。
- `query` 的级联默认 `withChildrenDeep=1`；phase1 提出的 `relations` 尚未实现，不能只更新 Gateway 默认值。
- `update` 当前默认 `withChildrenDeep=1`；数组循环内每次 `putDataSet`，最终数据集只剩最后一个对象；`JSONObject.from(currentUserDetails)` 在无用户时有空值风险；`updateWithVersion` 的原子条件更新需要检查底层 `MetaObjectService`，不能只在节点层补判断。
- `update`、`sqlWrite` 是否保留输入顶层形态、生成主键何时回填、回滚后内存主键如何解释，必须用测试 fixture 固定。

### 4.4 `sqlQuery/sqlWrite`

- `sqlQuery` 已经有分页、首行对象、离线 CSV/JSON/Excel和数据范围 SQL 翻译；没有 phase1 示例中的 `fetchSize/limit/timeoutSeconds/runTag` 统一参数。
- `sqlQuery` 分页是 offset/pageNo/pageSize，不是游标；持续变化的大表不能只靠 pageNo 保证一致性。
- `sqlWrite` 已按固定 `INT_BATCH_NUM=1000` 做 JDBC batch，`saveAsWhole=false` 时逐行 `conn.commit()` 并追加 `__rmdb_writer_result`/`__rmdb_writer_result_msg`；没有可配置 batchSize，且批量失败通常抛异常，不是逐行结果。
- `sqlRun` 也能批量执行，但不是 `sqlWrite` 的替代：它不按 MetaTable 映射、主键回填或统一行结果。

所以 phase1 的首要交付不是增加一组参数，而是给两种批处理明确命名：

```text
page batch      = sqlQuery 的 pageNo/pageSize，调用方循环控制
JDBC batch      = sqlWrite 的 saveAsWhole/固定批次，节点内部控制
offline stream  = sqlQuery 的 offlineFile，返回文件引用
```

后续再根据实际吞吐和数据库方言增加 `fetchSize/limit/timeout`，避免一次定义无法证明的“大批处理 envelope”。

## 5. 原方案能力与现有组合的推荐流程

### 5.1 元数据目录（不需要治理专用 CRUD）

```text
schemaInspect
  → map（转为项目自定义资产/字段模型）
  → sqlWrite/update（写项目数据库）
  → query + 页面（目录、搜索、详情）
```

### 5.2 质量检查和整改

```text
query 项目规则
  ┐
sqlQuery 分批 → check(resultMode=annotated) → filter（通过/失败）
                                      ├→ stat（摘要）→ sqlWrite 项目运行结果
                                      └→ sqlWrite 项目问题表 → createFlow/notice
```

### 5.3 标准/码值转换

```text
query/sqlQuery 项目码表 ─┐
业务数据 → map（受限 normalize）→ join（码值匹配）→ check（未匹配/冲突）
                                                        → sqlWrite/http
```

### 5.4 主数据候选和确认

```text
多源 sqlQuery/http
  → recordMatch（候选对、字段分、总分）
  → sqlWrite 项目候选表
  → 页面/工作流人工确认
  → map/assignment 生成合并对象
  → sqlWrite/update 项目主数据表
```

### 5.5 血缘和影响分析

```text
query 项目 API/SQL 定义 → sqlAnalyze → map 生成项目节点/边
                                → sqlWrite 项目血缘表
                                → toTree/增强后的图遍历组合 → 页面展示
```

## 6. 新增原语的最小契约（不绑定治理领域）

### 6.1 `schemaInspect`

- 输入：`serviceId`、对象范围、字段/索引/约束/关系开关、名称过滤、最大对象数；
- 输出：`source`、`objects`、`columns`、`indexes`、`constraints`、`relations` 的普通数据集，附 `summary`；
- 不写 `MetaTable`、`DataAsset` 或平台治理表；
- 结构标识使用资源/数据库方言生成的稳定键；未知/无权限对象进入错误明细而不是静默丢失；
- 大对象采用分页/上限/离线文件；
- 资源检查沿用 `MetaDataCache`、租户和应用资源绑定。

### 6.2 `sqlAnalyze`

- 输入：SQL 文本、方言、默认 schema、是否提取字段级引用；
- 输出：语句类型、源/目标对象、引用字段、别名、过滤/聚合摘要、解析警告和不可解析片段；
- 纯解析，不执行 SQL，不访问项目业务表；
- 不把解析结果写平台库；项目自行 `map → sqlWrite`；
- 解析库和方言版本必须固定并纳入契约测试；
- SQL 中的字面量/凭据不写普通日志，失败返回脱敏片段。

### 6.3 `recordMatch`

- 输入：左右数据集、阻断字段、比较字段/权重、算法、阈值、最大候选数；支持同集自匹配；
- 输出：左/右稳定标识、字段分、总分、命中/拒绝原因、候选状态；
- 不自动写“主数据”“黄金记录”或人工确认状态；
- 必须限制候选爆炸，报告输入、阻断、候选数、耗时和截断标识；
- 相似度算法和字符串归一化版本必须在结果摘要中可追溯；
- 对敏感字段只接受已脱敏/哈希/受控比较数据，日志不得记录原值。

## 7. 设计门禁和淘汰条件

新增一个节点前必须同时满足：

1. 至少两个非治理场景无法通过现有节点组合安全完成；
2. 算法有明确的资源上限、错误明细和可解释输出；
3. 输入/输出能使用普通数据集，不依赖 `dg_*` 表或平台治理 PO；
4. 可在不改变现有 `BizModel/ResponseData/DataOptResult` 契约下接入；
5. Gateway 节点数量增加带来的 AI 生成成本已用示例流程评估；
6. 至少提供一项组合替代方案，并解释为什么不采用。

若新能力只是“把现有三个节点连在一起”或“把某个规则字段换成项目表”，应写成组合模板/文档，不应注册新类型。

## 8. 本步输出

本文件完成了原方案 17 个新增节点逐项决策，并识别出首期必须先解决的契约问题。下一步文档将把决策收敛为分阶段工程方案、验收矩阵、代码落点和 Gateway/fixture 更新顺序。
