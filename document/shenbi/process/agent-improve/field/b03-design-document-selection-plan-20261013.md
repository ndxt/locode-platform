# B03：同一资源多设计文档的独立现场方案（2026-10-13）

本文件保留当时的准备方案。后续已完成一次创建和独立回读，见 [空设计文档现场结果](b03-empty-document-result-20261013.md)；原文的“尚未操作”描述仅指准备时点。对应 [完整工件提案](b03-design-document-selection-proposal-20261013.json) 采用可直接传给 artifact validate/diff/stage 的 `artifacts` 信封；JSON 中不加入工具 schema 不支持的说明字段。Browser 未选提示、LLM 生成及 B03 全部验收仍不记为通过。

## 固定身份与边界

| 对象 | 本轮约束 |
| --- | --- |
| 账号、应用、租户 | 当前 UserD / `TestOnt01` / `Toftxj8v`；真实提交前重新原生读取，不把本方案作为登录或授权证据 |
| 已绑定资源 | `TestOnt01:H2` / `库存管理系统【内置文件数据库】`；提交前以 `db_list_resources` 核实名称与归属，不创建或修改连接 |
| 模块 | `B15UserD20261010Module`，当前应用的 O 型业务模块；提案显式携带 moduleId，必须原生读回确实绑定 |
| 新文件路径 | `/B15_20261010_UserD/B03_20261013_H2_SELECTION.db.json` |
| 提议的新 docId/fileId | `f068997d8e364ed5b3e675bf0f0a1f06`，本次离线随机分配的 UUID32；**不是已存在的原生身份，提交前主代理必须按 ID 与精确路径重新 native 查空** |
| 新画布 graph.id | `4ab7f95d63a446428c80e030a2281a18`；仅描述画布，与 docId/resourceId/tableId 不混用 |
| 既有保护文档 | `f57f68e259323e623ad0b5e256174a1f` / `tableDesign.db.json`，已知 workspace node `6b3e1f22f4a65cfebb6df27c9969faeb`；仅新鲜只读核对，禁止修改、同步或替换其本地历史冲突 |
| 允许的平台写入 | 经主代理审阅后，仅创建上述一个空 tableDesign 文档；保留为 B03 验收工件 |
| 数据库与同步边界 | 无表成员、无列、无关系；不调用 draft table create/save、metadata sync、publish、DDL、DML、业务查询、连接创建/更新或项目级 flush |

只增加一个文档即可：既有文档加新文档构成两个真实候选，不需要再建第二个新文档或第二个数据库。当前仅有一个资源，此分支不能证明多数据库选择、跨库同名表或完整 DB 生成/保存闭环通过。

## 合同及来源

- 包技能目录的 `SKILL_ROUTING.db` 为 `locode` + `locode-db`，canonical 根是 `locode-www/skills`，见 [manifest](../../../../../locode-www/packages/locode-skills/src/manifest.mjs)。已核对 [locode-db](../../../../../locode-www/skills/locode-db/SKILL.md)、[文档 schema](../../../../../locode-www/skills/locode-db/references/db-document-schema.md)、[检查表](../../../../../locode-www/skills/locode-db/references/checklist.md) 与 [验证边界](../../../../../locode-www/skills/locode-db/references/validation-rules.md)。现场还须在实际 MCP 会话读取相关 Skills，不以仓库阅读冒充该会话 readiness。
- Persisted V2 使用 `type=database-er-module-table-design`、`version=2`、`format=unified`、`resources[]`、`tables[]` 和 `graph`。空表成员合法；本提案完整提供 graph 的 id/name/tableIds/tables/relations/groups，未使用离线画布 `nodes/edges` 代替原生设计正文。核验依据：[空文档创建](../../../../../locode-www/apps/locode-shell/src/locode/database-resource-host.ts)、[原生正文 parser](../../../../../locode-www/apps/locode-shell/src/locode/database-resources.ts)、[资源身份](../../../../../locode-www/packages/editor-plugins/database-er/src/table-identity.ts)。
- 多份设计文档可引用同一 resourceId。保存设计文档只保存成员、布局与设计信息，不保存共享 `F_TABLE_STRUCT` 草稿，不创建物理表。空文档中没有 draft/metadata/physical table ID，也没有应验收的三层结构。
- MCP 的 `db` 工件要求显式 fileId、docType=`tableDesign` 和 object content；stage 按新鲜目录判断 create/update，稳定新 UUID32 可以进入 create 分支。文案中的“existing tableDesign”不等价于实际禁止新建，但只有实时查空和最终 `operation=create` 才能确定本次新增。见 [工件 schema](../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)、[handler](../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolHandlers.ts)、[stage/原生提交](../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)。

## 提交前的模块归属门槛

2026-10-13 只读观察发现：`artifactService.buildArtifactDraft` 普通文档分支组装 docId/applicationId/docType/docName/docContent 时，没有带入 `artifact.moduleId`。后端 `WorkspaceSyncManagerImpl` 将 draftData 转为 `ApplicationDocument`，新建时 `ApplicationDocumentManagerImpl` 使用 input.moduleId。故当前提案虽然显式设置正确 moduleId，不能仅凭 stage 摘要或目录路径宣称原生文档已归属该模块。

真正提交前，主代理应核对当时实现是否已将明确选择的模块写入原生 document draft 并验证其应用归属；未满足则停止本提案，不删除 moduleId 或降低验收要求来绕过。此准备任务不修改生产源码。保存后须独立 `file_read` 的 ref/raw 或原生 document 元数据回读确认 moduleId=`B15UserD20261010Module`，否则该归属保持失败/未验。

依据：[MCP draft builder](../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)、[原生 workspace 保存](../../../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java)、[普通文档管理器](../../../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationDocumentManagerImpl.java)。

## 精确工具及可执行顺序

1. 最窄可立即执行的只读步骤是 `mcp__locode_db__list_resources({})` 和 `mcp__locode_file__search({fileType:"db",limit:100,offset:0})`。资源必须仍为上述绑定目标；文件检索 follow nextOffset 至结束，目录变化重新枚举。再按新 UUID32 和精确路径分别 search，结合 `mcp__locode_file_tree__list({pathPrefix:"/B15_20261010_UserD",limit:100,offset:0})` 的完整分页证明空闲；续页 echo 首次 workspaceSync.revision 的 expectedRevision。
2. 仅按 `mcp__locode_file__read({fileId:"f57f68e259323e623ad0b5e256174a1f",fileType:"db"})` 新鲜读取既有服务端文档，保存身份/完整正文摘要，核其 resourceId；不读取本地冲突副本来覆盖原生正文。核实际 UserD、应用/module/generation、B15 父目录和新路径均未改变。不能把 artifact_diff 的 changed=null 当作查空成功。
3. 读取对应 Skills，解决上节模块门槛后，用提案完整对象分别调用 `mcp__locode_artifact__validate`、`mcp__locode_artifact__diff`、`mcp__locode_artifact__stage`。stage 应只有一件 `fileType=db/docType=tableDesign/operation=create`；内部冻结当前原生 workspace/generation。审阅实际冻结目标和内容后 `mcp__locode_artifact__commit({stageId:"<本轮实际stageId>"})` 恰好一次。任何未知回执保留原 stage/operation，只读恢复；不重新分配 ID、不 fresh-stage 重发旧创建。
4. 独立 `mcp__locode_file__read({fileId:"f068997d8e364ed5b3e675bf0f0a1f06",fileType:"db"})` 与精确 file search/tree 回读。确认原生 docId、applicationId、docType、moduleId、路径、version、资源归属、全部空数组和正文相等；记录实际 generation/revisions/digest。新件保存不代表发布、DB 结构或选择门禁通过。再次读取旧文档摘要应相同；新 doc 是唯一新增工件。
5. Browser 当前应用中可使用只读 host 工具 `mcp__locode_db_host__list_design_documents({})` 和 `mcp__locode_db_host__get_selection({})`。两者 inputSchema 都只有空 object、additionalProperties=false；前者 data.documents 包含 shell command 返回的文档列表，后者 selected 返回实际上下文或 null。canonical stdio 没有这两个 host 工具，用完整 `file_search(fileType=db)` + 各 `file_read` 做独立发现。原生列表只提供文档摘要，不保证包含 resourceId/resources，不能仅凭列表证明同库归属。

上述 `file_read` schema 是 `{fileId?,path?,fileType?}`；`file_search` 为 `{query?,fileType?,offset?,limit?}`；`artifact_stage` 使用本提案的 `{artifacts:[{fileType,fileId,docType,moduleId,name,path,content}]}`，没有自行添加 docId、proof 或 expectedGeneration 字段。

## Browser 未选反例与明确选择

实际函数 [autoHydrateLocodeDatabaseContext](../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeDatabaseAutoHydrate.ts) 每次发现资源与文档；一个 resource、多个 documents 且没有当前/明确既往 docId 时，应返回 `selectionRequired:"document", resourceId:"TestOnt01:H2"`，不调用 `locode.database.openResourceDraft`，不以默认标记、首项或隐藏 AI context 补目标。

- 未选反例前先离开/关闭全部 DB 设计标签，选择普通页面，再重新挂载/刷新 Agent panel，避免保留显式 priorSelection。普通 tab 切换不会清除已明确的开发者选择；此前 active-document/developer-selection 被复用是正常行为，不能算门禁失效。single-candidate 的自动选择不会作为下一轮的明确既往选择。
- [LocodeAgentPanel](../../../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/LocodeAgentPanel.tsx) 在宿主初始化与每次发送前运行 auto-hydrate。初始化不需要模型生成，但必须观察真实宿主结果/调用边界；selected=null 本身不能区别多候选阻断与发现失败。只有记录真实候选、实际 selectionRequired 和未发生 draft-open/写入，才可限定地验收发现/选择阻断。
- 现有 UI 没有独立“多设计文档选择”弹窗；开发者明确选择入口是 5173 文件树点击本轮精确新 `.db.json`，使其成为 active DB design tab。[文件树打开](../../../../../locode-www/packages/editor-ui/src/hooks/useWorkspaceHost.ts) 经 `locode.database.openTableDesignNode({docId:"<精确新docId>",openTab:false})` 读取所选文档；模型下一轮前会重新发现并绑定该 active document。宿主内部 opener 为 `locode.database.openResourceDraft({resource:<实际H2对象>,docId:"<精确新docId>",openTab:false})`，不可省略 docId。
- 明确选定后可观察 get_selection 的 docId/fileId/resourceId/selectionSource，离开 DB tab 后下一轮应复用 developer-selection 并重新验证候选。空文档打开只读取关联资源及所含成员；本提案没有表成员，不点击 Diff、扫描、反向工程、建表、生成或发布。
- “请开发者选择”的要求注入 Agent prompt 的 `databaseSelectionRequired` 标记；未真正观察 Browser 回合的提示，或 GLM 调用失败时，不能宣称用户提示、LLM 生成或所选文档自动挂载通过。静态函数与夹具已有结果保留其原范围，不升级现场分数。

## 保留及结果记录

完成后保留新文档作为可重用 B03 验收工件，正文仍为空。当前 public file_operation 只支持 mkdir/rmdir/rename/move/copy，没有文件删除；Browser deleteTableDesignDocument 会进入共享 workspace outbox，不能为了清理新文件执行全项目 flush 或顺带重放旧 tableDesign 冲突。本轮不清理平台文档，不删除 H2 资源，也不删除共享表。

| 验收项 | 本方案生成时状态 |
| --- | --- |
| 仓库提案 JSON、V2 空文档 envelope 与工具字段核对 | 仅准备/静态核对，尚无平台回执 |
| 真实原生文档创建、模块归属、唯一节点与内容回读 | 未执行 |
| Browser/stdio 两候选发现及两个文档的真实同资源归属 | 未执行 |
| Browser 未选时实际 selectionRequired、提示及无隐式 draft-open/写入 | 未执行 |
| 手动指定、active document 绑定与下一轮明确选择复用 | 未执行 |
| LLM 按所选文档生成/挂载、多个数据库选择与跨库同名表 | 未执行；不由本空文档分支替代 |
| 既有原生文档/历史 outbox 冲突保持、无 DB 副作用 | 后续须真实前后观察；此仓库准备没有调用平台 |

后续实际执行另存现场证据，追加成功与失败事实，不把本准备文件或预检结果记为 B03/B15 整体通过。
