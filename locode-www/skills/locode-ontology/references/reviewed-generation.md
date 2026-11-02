# Draft generation helpers

Use these helpers with the selected source's current native scope/hash/revisions. The source may
be unapproved or incomplete; review status is not a generation prerequisite. Preserve the source
and report unknowns without fabricating model rules. If the selected plan also requires native
publication, track that separately and do not claim it completed merely because a draft was generated.
These helper drafts are not an ontology publication receipt.

For a design transition, use `ontology_candidates` to discover candidate IDs and optional review notes when needed. Select relevant action/lifecycle hints explicitly; do not bulk-select candidates or treat acceptance as publication. Call `ontology_transition_draft` with moduleId, lifecycleId, transitionId, verified storage binding (serviceId/tableId/tableName), storedKeyExpression referencing a loaded record, and optional candidateIds. Both the browser runtime and external MCP use the same handler.

The tool loads the current source, generates the supported conditional state update, and rereads native source hash/revisions to reject concurrent source changes. It returns designContentHash, draftRevisions, candidateEvidence, trace and unresolved checks; no review ID is an authorization proof. This is not an atomic database snapshot: revalidate actual metadata and source freshness before integrating or publishing the artifact.

The returned fragment is always `runnable=false`. It does not save files or platform drafts, approve a model, publish an API, execute SQL, check the current workflow task, or grant business authority. Integrate it only into an enclosing graph that authorizes the actor, binds the persisted record to the task, checks affectedRows equals one, and rolls back on error. Record unresolved workflow outcome and cross-resource recovery checks; do not silently remove the blockers.

For a single-reviewer terminal approval, `ontology_approval_draft` generates the enclosing graph from the same source context. Supply explicit options for lifecycle/transition, storage, persisted applicant property, reviewer userCode, flowCode/nodeCode, agree/reject outcome, API ID and route. Its supported graph still requires executable storage and workflow parameters; unsupported cases must be reported, not invented. The graph checks persisted record/task/flow binding, uses session identity, rejects self-review, rereads the workflow outcome, conditionally updates the business state and reconciles matching completed decisions on retry. Locode reject=end uses flow state F; normal agreement completion uses C. A stopped flow alone is not an approval result.

This tool returns a draft with blockers, not an execution permission or acceptance receipt. Before publication verify the actual workflow has one reviewer, dedup=false and reject=end, assign API permissions and test recovery with the actual storage. Test fixtures derived from user decisions must not be presented as an approved saved ontology or a successful autonomous Agent generation run.

### 按申请人范围生成查询片段

`mcp__locode_ontology__query_draft` 从已评审对象设计生成 `sql-query` 片段，不接受未被查询生成消费的 candidateIds。必须显式给出输出属性、ownerProperty、timeProperty、同表存储绑定及1~200的pageSize；不默认输出全部字段。所有字段与筛选属性必须绑定同表的独立合法列，按时间和主键稳定排序，仅生成第一页，不执行总数查询。

归属条件固定绑定 `__session_user.userCode`，时间区间固定为 `[validatedQuery.fromTime, validatedQuery.toTime)`，关闭请求参数自动合并。调用方必须先以服务端校验生成 typed `validatedQuery` 数据集，落实会话、业务数据及字段权限，再装配为完整API。此工具只生成草稿，不查询业务数据；必须核验数据库时间类型、时区、别名大小写与真实结果后发布，不能据此宣称M5对象门面完成。

提供 `options.api={apiId,routeUrl,timeContract:"server-local-calendar-date"}` 时返回完整GET图，自动装配会话检查和 `fromDate/toDate` 日期校验。日期必须为 `yyyy-MM-dd`，按后台JVM时区解释为午夜，起日包含、止日不包含，且起日必须早于止日。该时间约定需与数据库存储核对，不支持调用方指定时区。完整图使用已有JSON模板组件把内部 `ontocolN` 列映射为本体属性名，保留大小写；片段消费者须使用返回的 `outputRowTemplate`，不能把原始SQL列直接当业务属性返回。完整图同样不自动发布或授予业务权限。
