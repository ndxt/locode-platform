# 领域知识公开检索索引设计

网页、MCP 和 ShenBi 通过 Java 查询最新已发布知识。Elasticsearch 中每个可公开使用的条目有一份文档。修订覆盖该文档，撤回或管理员删除条目时移除对应文档。正文的历史差异和变更原因在领域 Git 仓库查看。[知识存储与发布](domain-knowledge-storage.md) · [关系表结构](relational-schema.md)

## 1. 索引名称与规模

读别名为 `locode-specialty`。物理代使用 `locode-specialty-v001` 至 `locode-specialty-v999`。全新安装可从 `v001` 开始。文档 `_id` 为稳定的 `entryId`。100 万个可公开条目对应 100 万份检索文档，反复修订一个条目仍占一份。项目内整理和正式申请均不产生 ES 文档。审核采纳的新增或修订条目在发行确认后由索引任务写入。复用现有知识沿用目标条目的索引文档。[项目草稿与正式申请](domain-knowledge-storage.md#5-项目草稿与正式申请)

服务复用平台 `framework.elastic-search` 连接。单节点试点采用 1 个主分片、0 个副本。上线设备的分片、副本根据节点数、负载和故障恢复目标确定。改变分词、字段映射、主分片数或恢复损坏索引时可建立新代。日常发布使用增量更新。[平台连接设置](../../../locode-background-apis/src/main/resources/application.yaml) · [容量验收](../process/catalog-scale-plan-20261125.md)

## 2. 文档结构

| 字段 | 映射与用途 |
| --- | --- |
| `entryId`、`version`、`contentHash` | `keyword`。稳定 ID 同时用作 ES 文档 ID。版本和摘要仅存作返回元数据，摘要响应中的 `ref` 由 ID 和版本组成。详情按 `entryId` 读取。 |
| `releaseSeq` | `long`。该条目的实际发布确认序，用于排序。ES 批写版本取本次投影所用的确认序，以支持同批重试。 |
| `validityDays` | `integer_range`，记录此版业务有效区间，以日为单位，含起日、不含截止日。`reference` 覆盖可表达的业务日期，`unknown` 省略此字段。 |
| `citations` | `nested`。每处引用分别保存 `ref`、锚点、条款键 `citations.clauseKeys`、编号键 `citations.numberKey`、用途、结论、对象、所支持字段及适用期。日期搜索使用条目和本处引用适用期的交集。旧引用缺少的字段保持缺省。 |
| `kind`、`generationTargets`、`sourceRegions`、`customerType`、`customerOwnership`、`customerSize` | `keyword`。分类与精确过滤。来源地区同时包含省与完整市路径。 |
| `industryKeys`、`businessKeys`、`industryLabelKeys`、`businessLabelKeys` | `keyword`。前两项为维度和标签 ID 组成的稳定键摘要，后两项索引当前词表中的 ID、显示名与别名。 |
| `title`、`aliases`、`summary`、`body`、`tagText`、`sourceText`、`characterText` | `text`。索引题名、异名、摘要、正文、公开结构化业务内容、当前标签与实际引用的公开条款。主分词器采用 ES 内置 CJK 双字处理，辅助字符字段用于短词和自然语言问句补充召回。 |
| `nameKeys`、`documentNumberKeys`、`fieldCodeKeys`、`sourceRefs`、`sourceAnchorKeys` | `keyword`。分别用于精确匹配规范化名称、文号或标准号、表字段代码、引用的公开来源版本及锚点。 |

随包 JSON 定义完整字段、分析器和严格映射。搜索结果提供标题、摘要、版本和命中理由。带来源筛选时，每项的 `matchedSourceRefs` 列出实际命中的引用，包含已登记的结论、用途、适用对象、时间、定位及条目字段指针。选定结果后，Java 从已确认的 Git 提交读取当前正文与来源。[实际映射](../../../locode-platform-core/src/main/resources/specialty/elasticsearch-index.json) · [投影与查询实现](../../../locode-platform-core/src/main/java/net/locode/platform/specialty/service/impl/search/)

## 3. 查询与分页

- 普通检索和发布前查重都查询最新已发布内容。可按标题、别名、正文、业务标签、行业标签、客户类型、来源地区、文号和条款匹配。文号及条款可同时传 `documentNumber` 和 `clause`。
- 单独按业务日期 `date` 检索时匹配当前条目的有效期。日期范围 `dateFrom`、`dateTo` 两端包含，按日期浏览时与条目适用期相交即可命中。带自由文本的发现模式按主题相关性查找，同时显示 `entryDateMatch` 与条目级 `entryValidity`；匹配到关键词和日期后仍须精读条款。确定需要排除其他时段时选择严格模式。历史 Git 修订保留在版本记录，当前条目也可以明确描述多个历史版次。
- 默认 `sourceMatchMode=discovery` 用于设计选材，完整匹配优先于相关候选；普通搜索框或文号框输入完整国家标准号时均可发现同前缀、同标准编号和分部的其他年代版本。只输入标准系列号且未给日期时，逐一显示实际版次作为候选。政策文号沿用其完整编号。结果的 `sourceMatch` 与每处引用的 `match` 区分准确命中和仅备选。`reasons` 提供版次不同、条目或引用时段不同、仅作换版依据、旧引用时效待核等原因。始终显示实际出处和已知时段。指定 `sourceMatchMode=strict` 核定正式依据时，`documentNumber` 或 `sourceRef` 配合日期默认取 `sourceRole=primary`。显式选择 `transition` 或 `context` 可追查换版或解释。`sourceSubject` 按规范化对象名精确过滤。`sourceRef` 支持卡版本及可选的 `#锚点`，适用于没有文号的文件。`clause` 可以配合文号或卡版本。要认定完全匹配，同一组来源条件必须由同一处引用、同一相交时段满足。只给文号可发现历史未标注的依据，精读后再决定是否采用。
- 相关度相同时按发布确认序和条目 ID 排序。浅页使用 `offset + limit ≤ 10000`，深页用同一条件及上一页 `nextCursor`。游标绑定 ES 点时快照、查询条件、代标识和可见水位。过期、换代或修订与撤回使旧视图失效时，客户端从首屏重查。
- 分类计数以公开条目为单位，按同一快照聚合。搜索列表与分类页共用该确认点的 Git 词表缓存。相同词表的名称可跨发行复用，计数仍按索引代和可见水位缓存。准备发布前查重时核对返回的 `watermark` 与 `confirmedSeq`。尚有未索引发行时，追平或补查后再做判断。[成条标准](authoring-standard.md)

## 4. 发布与撤回

Java 消费关系库已经确认的发行批，在该批 Git 提交中按稳定 ID 取当前正文及公开来源。新增和修订写入整份公开投影，使用 ES `external_gte` 与发行序号。撤回或从工作台删除当前公开条目时，索引任务使用同一个 ID 和发行序号移除 ES 文档。词表发生改名时，用稳定标签键查找受影响的当前条目，刷新它们的搜索词和分类计数。

工作者核对 Git 清单和 SQL 变更摘要，按批刷新 ES 并核对索引 UUID 后推进连续水位。批写失败保留原水位，按原批次重试。修订或撤回已确认但投影尚未追平时，旧查询快照停止供应。纯新增批可以暂时返回上一个完整读视图。

## 5. 重建核验

启用引用级检索时，从当前已确认的 Git 内容重建独立索引代。已有知识无需重新导入；需要精确核对的旧引用可在原条目 ID 上逐项核证、发布后继版本，避免重复建条。切换前对既有库分别核对一般发现、带文号日期的已核依据和未标注来源的检索覆盖，避免将历史引用批量推定为直接依据。

在固定的 SQL 确认位置枚举 Git 的当前正文文件，逐条读取所引用的公开依据并批写新代。完成基线后按发行序追平增量。切换前比较 SQL 中未撤回的当前头、Git 当前文件以及新代 ES 文档的条目 ID、版本、内容摘要和准确数量。隔离测试另外覆盖修订、重复操作号、撤回、修改业务有效期与标签改名。

## 6. 影子建索引与换代

部署人员使用 Java 启动参数管理新代。每个物理代按当前映射建立，并登记实际索引 UUID。每个物理代的状态和水位使用现有 `F_SPECIALTY_CONTROL` 的 `index:<物理代>` 记录保存。

| 部署动作 | 参数与核验 |
| --- | --- |
| 创建 | `--specialty-index-command=create --specialty-index=locode-specialty-v002 --specialty-index-shards=1 --specialty-index-replicas=0`。绑定实际 UUID，登记当前数据库确认位置。 |
| 接管已建成的空代 | `--specialty-index-command=adopt-empty --specialty-index=<物理代> --specialty-index-uuid=<已核对的UUID>`。校验空索引、映射及 UUID。 |
| 切换 | `--specialty-index-command=activate --specialty-index=<物理代> --specialty-verified-seq=<已核验的发行序>`。SQL 确认位置与新代已刷新位置一致后，原子更新别名并核对实际结果。 |
| 退役 | `--specialty-index-command=retire --specialty-index=<已移出的物理代> --specialty-index-uuid=<已核对的UUID>`。切换后原代在回退窗口内继续追平。结束回退窗口后，命令核对索引 UUID、读别名和控制状态，将该代标为退役并停止追平。物理索引由部署人员另行清理。 |
