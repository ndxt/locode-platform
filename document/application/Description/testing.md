# 应用与版本验证指南

领域：application。本文维护版本管理、模块交换及项目写入保护的验证方法与有效入口。
现行行为以 [业务合同](contracts.md)、[操作合同](operation-contract.md)、[工作区与模块交换](workspace-exchange.md) 和 [写入边界](write-boundaries.md) 为准。

按日期记录的测试结果、公司环境部署、操作回执和验收限制保存在 [版本验证过程记录](../process/version-validation-records.md)。该记录中的不同验证窗口不能累加为一次全仓通过，旧规则下的结果不能替代现行合同验收。

## 1. 验证层次与代码归属

| 层次 | 有效入口 | 主要验证内容 |
| --- | --- | --- |
| 归档与机器合同 | [归档格式](archive-format.md)、[合同校验脚本](../../../locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs)、[状态与表结构校验脚本](../../../locode-platform-core/src/test/scripts/project-version/validate-version-schema-checks.mjs) | manifest、对象索引、typed key、路径、文件长度与摘要；请求、阶段和状态声明一致性 |
| 后端版本和交换 | [application 测试目录](../../../locode-platform-core/src/test/java/net/locode/platform/application) | 来源采集、开发/发布分支、正式 tag 投影、来源映射、原生草稿写入、事务回滚、幂等与原操作续办 |
| 资源和表结构 | [resource 测试目录](../../../locode-platform-core/src/test/java/net/locode/platform/resource) | 真实服务归属、共享草稿覆盖、关联锁序、物理结构核验、DDL 回执及迟到结果隔离 |
| 前端业务面板 | [工作台测试](../../../locode-www/apps/preview/src/project-version-workbench.test.tsx)、[导入会话测试](../../../locode-www/apps/preview/src/project-import-session.test.tsx)、[诊断展示测试](../../../locode-www/apps/preview/src/project-version-diagnostics.test.tsx) | 预检确认、来源库逐项映射、冲突处置、提示定位、阶段推进和明确退出 |
| 宿主与持久工作区 | [版本绑定测试](../../../locode-www/apps/locode-shell/src/locode/project-version-bindings.test.ts)、[VFS 测试](../../../locode-www/apps/locode-shell/src/locode/synced-vfs.test.ts)、[IndexedDB 测试目录](../../../locode-www/packages/editor-core/src/adapters) | 原请求身份与 generation、未知回执、Outbox、干净替换、持久缓存 CAS 和旧异步任务隔离 |
| 真实部署验收 | [运行操作](operations.md) | 实际登录、前端代理、来源/目标数据库、Git refs、持久回执及导入前后独立读回 |

项目导入/恢复的缓存替换须覆盖“完整快照不再包含已缓存的 clean 文件且无 tombstone”：已提交回执后的显式 generation 替换应原子移除该镜像，不先制造 recovery；真实 recovery、dirty、outbox 和 conflict 仍阻断。回执展示须覆盖缓存替换失败但后端已提交、尚未确认和原回执为空三种情况；只读原操作证明 dbApplied 后才关闭恢复预览并展示实际回执，不重新发起恢复。定向入口为 shell 的 `workspace-project-generation.test.ts`、`project-version-bindings.test.ts` 及工作台测试。

在 Git 保存、版本发布、导出内容和导入模块四页，分别验证正常、报错及有待处理原操作时均通过“异常处理”菜单执行核对或重载。点击菜单才显示两项操作，开关浮层时标题栏和下方内容应保持原位。核对须读取未结束的服务器操作，重载须遵守原操作和工作区写入保护。“刷新”按钮只应出现在 Git 保存和版本发布的标题栏。

成功卡回归须验证：无异常 SNAPSHOT/RELEASE 按回执 operationType 显示对应成功标题，不受当前页签影响；仅有完成动作，operationId 及已有统计默认折叠且展开可读。RESTORE/IMPORT 和 FAILED/UNKNOWN/NEEDS_REVIEW/ABANDONED 仍保留各自核对、续办、结束与干净重载保护，完成动作不新增写请求或绕过原跟踪确认。

MCP 适配回归还须区分：项目 Git 保存采集全部已保存草稿、单文件创建版本只提交已保存对象、应用版本发布采集发布来源，以及单文件恢复只生成 stage 后按普通草稿提交。原计划、幂等与未知回执验证见[MCP 测试指南](../../mcp/Description/testing.md)，不能用一次项目快照通过代替单文件恢复的身份与 CAS 验证。

版本发布表单回归应覆盖打开时创建计划、读取期间编辑和取消、修改字段时保留预览计数、空版本号禁用确认，以及说明为空或达到 2000 字的情况。检查下载 ZIP 的对象数、文件数和内容摘要与该计划一致。确认请求须带原计划及最后填写的版本号和说明，提交期间锁定表单。覆盖版本号冲突后修改再确认、过期或内容变化后重新预览、请求结果未知时按原幂等键核对、切换项目后忽略迟到结果，以及成功列表显示已保存的说明。

Git 保存表单回归须验证：备注只在预览框内出现，读取快照计划时可编辑或取消；取消后重开不保留旧备注，迟到的旧计划不会覆盖新预览。确认后在提交历史中显示本次备注。单文件创建版本还应核对默认备注中的原生对象 ID，确认后才保存；未知回执重试沿用原备注。Git 保存和版本发布两处“手动同步”在未启用远程时均禁用，修改项目 Git 配置后两处状态同步更新。

源码中的测试方法是具体场景入口。修改某一层后先执行相应测试；跨越归档、原生写入或工作区替换时，同时验证关联层，不用面板通过替代数据库和 Git 结果证明。

归档布局调整必须覆盖：DRAFT/RELEASE 和 ZIP 往返的原生身份/正文保持；角色基本信息和权限列表的成对文件；同模块多条流程配置的列表定位；表草稿与 metadata 同 ID 时的独立路径；字典等大对象保留单文件。用多行聚合列表做 SELECTED 导出与导入验证，确认只选中记录进入包且 `/index` 重新编号；对未声明行、重复 BODY 行归属、指向行内字段的 BODY 和无真实角色支撑的空文件做拒绝检查。大小分类按字段/结构固定，不能只凭某次测试数据短小就将大对象聚合。

项目静态资源回归使用子目录中的二进制文件。对同一路径依次上传 A、B、A，核对 Git 保存、发布和当前内容导出都采集 A。再上传 B，核对已发布版本的导出仍包含当时的 A，完整及部分选择均保留其原始字节。将包反复导入目标项目，检查同一路径同 MD5 复用目标 `fileId`，不同 MD5 成为另一个当前版本，目标独有文件仍可读取。模拟内容事务失败时验证静态文件元数据与导入回执一同回滚。

本体归档须分别覆盖三条路径：DRAFT/CURRENT 仅有每文档 `info_0.json`，不读正式表或依赖、不重复 workspace 正文；RELEASE 仅有正版本 info/dependency 配对，definitionJson 是对象，info 顶层无 dependencyEvidence；恢复将正版本正文投影为根文档草稿，始终不写正式表/索引。FULL/PARTIAL/RELEASE 夹具与 Git/ZIP/选择性导出需核对原生身份、JSON/null、配对文件、摘要及版本形状。正式导入须验证跨应用身份与声明外部引用转换、删除同一本体 version≥N 后写 N、低版本保留、依赖整体替换、根草稿复用/新建、完整正文覆盖、旧分组软删及节点同步、草稿手工修改确认及并发拒绝、失败全部同事务回滚及无 publisher 调用；版本 0 仍沿文档草稿写入链。

跨项目模块验收还须读回本体草稿的类型化 `source` 引用，确认已绑定数据库等身份真正转换，普通说明和未绑定辅助字段仍保持。内置数据库 ID 中的冒号只能在自动生成的 ER 文件名中转义，正文资源 ID 不变；“打开表结构文件”回归应验证真实页签及正文加载，不能只校验某条命令被调用。

内容导入须覆盖“预检因未确认更新而阻塞→全选确认→重新预检→执行”：模拟 `importPlan` 增加 `sessionRevision`，验证后续决策保存使用重新读取的修订号，并保留工作区 generation/revision 拒绝检查。弹窗取消与执行收尾需要回归；真实写入结果仍以持久操作回执和独立读回为准，不能仅凭弹窗消失判断成功。

## 2. 常用命令

后端使用 JDK 17，在仓库根目录执行。仓库测试配置可能跳过测试，因此测试命令明确传入 `-DskipTests=false`：

```powershell
mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=Project*Test,ReleasedDraftProjectionTest,Git*Test,ApplicationImportSessionH2Test,ApplicationVersionOperation*Test' '-Dsurefire.failIfNoSpecifiedTests=false' -B
node locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs
node locode-platform-core/src/test/scripts/project-version/validate-version-schema-checks.mjs
```

上述 Maven 选择器覆盖版本/交换主体，并非所有 Controller、资源或 Workspace 测试。涉及相关入口时另行选择对应测试类，例如 `ApplicationResourcesWriteGateH2Test`、`ProjectResourceWriteManagerH2Test`、`TableDesignDocumentWriteGuardTest`、`WorkspaceDocumentModuleH2Test`、`MetadataPublishReceiptTest`；以 Surefire 报告确认实际执行范围。

前端在 `locode-www` 中执行对应宿主测试和类型检查：

```powershell
pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx src/project-import-session.test.tsx src/project-version-diagnostics.test.tsx
pnpm --filter @shenbi/locode-shell test src/locode/project-version-bindings.test.ts src/locode/synced-vfs-generation-recovery.test.ts src/locode/synced-vfs-native-reload.test.ts
pnpm --filter @shenbi/editor-plugin-app-settings type-check
pnpm --filter @shenbi/preview type-check
pnpm --filter @shenbi/locode-shell type-check
```

设置插件自身没有 `test` 脚本，其业务 UI 测试由 preview 宿主承载。宿主测试脚本允许零匹配，因此必须检查实际测试文件与用例数量，不能只凭进程退出码判断验证完成。涉及 editor-core、资源发布、MCP 或其他宿主时，补其实际测试入口和类型检查。

## 3. 必须区分的验证结果

- 单元测试和 H2 事务测试证明相应实现路径；不能推出公司数据库、所有 JDBC 方言或所有角色组合已验证。
- 机器合同校验证明结构和枚举一致；不能替代真实包读取、目标写入或界面联调。
- 类型检查、lint 和生产构建分别记录。被忽略或未选择的文件不计入通过范围；`-DskipTests` 打包不计为测试通过。
- 全量与所选导入分别验收。表设计生成、物理 DDL 发布、元数据核验、内容导入是不同结果；设计成功不能称为模块导入完成。
- 每次执行保存命令、环境、代码基线、报告路径、成功/失败/跳过范围及已知限制。重跑只替换相应失败窗口，不重复累加未重新执行的结果。

## 4. 真实导入与历史 tag 恢复的验收方法

使用已获授权的来源和目标项目。执行前记录项目身份、revision/generation、草稿与正式内容、运行数据、所关联物理表及业务数据的基线；完成后用同一口径独立读回。私有环境证据写入本机验收目录，仓库过程记录只保留必要定位和结论，不保存凭据。

1. **来源与包**：分别验证当前开发内容和冻结发布 tag 来源；核对选择范围、对象/文件索引、长度与摘要。全量结果与显式跳过结果必须区分。
2. **数据库映射与设计**：每个来源库单独指定目标，允许多个来源映射同一目标库。验证同名目标表的显式来源选择、共享 TableStruct 草稿按源覆盖，以及 ER 文件按来源身份导入。物理结构已匹配与需要正常 DDL 发布分别记录；内容导入不得暗中执行 DDL。能力不足应如实报告核验范围。
3. **开发态写入**：页面/API 导入草稿，流程导入 0；源来自发布版本时结果也相同。核对来源映射、目录、原生主键、字段引用及保留/覆盖/跳过报告，不只检查文件树可见。
   草稿提交后验证本次 CREATE/UPDATE 的页面、接口和流程独立发布，失败继续后续项；发布队列随导入提交保存，成功项不重复，修复后显式重试使用当前草稿。用 `ProjectImportPublicationRunnerH2Test` 验证事务回滚与续办，`FlowDefineImplTest` 验证正式版本生成不改草稿节点身份。本体及表结构不进入该队列。
4. **非阻断提示**：显式 `optParams.flowVersion` 原样保留；目标缺少指定运行版本时报告运行风险。无效业务引用与本体辅助资料按现行合同处理，不能用旧规则的完整性拒绝断言替代当前期望。

5. **角色与字典**：验证同一缺失角色的一次映射、新建项目角色后绑定、按角色批量跳过授权，以及模块授权空范围的统一语义。普通字典覆盖新建、再次导入、跨租户代码占用和预检后的并发创建。五种内置字典验证目标租户代码、目标配置保留、目标独有条目保留、来源独有补充及同码覆盖；GW/XZ 的提示应考虑本次导入条目，并按流程/引用合并节点。正常动态表达式不得伪装为静态缺失 ID。
6. **保护范围**：独立核对源项目、目标正式页面/API、正版本流程、运行实例、物理表与业务行是否符合操作边界。只读取平台元数据不足以证明物理库未变。
7. **Git 路径**：分别核对本地保存、正式内容发布、远程自动推送和手动同步。历史 tag 恢复必须写入开发态并生成开发分支结果；原 release/tag 和正式运行态保持。远端失败后的重试核对原操作，不重新采集或重复应用内容。
8. **并发与恢复**：覆盖 stale generation/revision、共享关联变化、重复请求、未知回执和重启后的原操作核对；检查用户可见的继续、重新预检、跳过或显式结束出口，以及干净工作区重载。

字典、页面、接口和流程的实时项目采集还需验证 SOURCE_ID 在 null 时持久化为原生 ID、既有值保持、重复采集摘要稳定，以及字典的直接关联和引用发现两种来源。`ProjectSnapshotSourceIdentityH2Test` 覆盖真实 DAO 与事务提交；固定 Git 读取及单对象查看的只读边界分别验证。角色重复绑定使用 `ProjectImportRoleMappingH2Test`，核对第二次导入复用目标 ID，且目标角色修改不会被来源角色定义覆盖。

成功操作和未知操作均不能为复现而直接重放。读取历史证据与执行新测试分开，按新的有效计划和操作身份开展复验。

## 5. 临时目录与可选环境

归档符号链接测试分别覆盖：归档根自身为链接时拒绝、存储树内链接越界时拒绝、配置根祖先的合法链接允许。这些测试验证文件系统边界，普通目录写权限不能代替 Windows 创建符号链接的权限。

需要指定归档临时根时，在 JVM 启动前将 `JAVA_TOOL_OPTIONS` 的 `java.io.tmpdir` 指向独立测试子目录，例如 `D:/projects/RunData/locodeHome/temp/locode-version-tests-<本次标识>`，执行结束恢复原环境变量。不要仅在已启动 JVM 内修改临时路径，也不要使用实际项目归档作为可清理夹具。

Windows 明确缺少符号链接特权时可按测试既有条件跳过，并记录待具备权限的环境复验；其他文件系统错误应失败。可选 MySQL 测试未配置专用测试库时同样记录跳过，不能算通过，也不能改用公司控制库执行破坏性夹具。

## 6. 文档与证据维护

当前方法、命令及覆盖边界更新本文；日期、测试计数、部署过程、现场故障、操作 ID 和验收结论写入 `document/application/process/`。未完成事项统一维护 [backlog](../backlog.md)。历史写入口审计见 [写入边界评审过程](../process/version-write-boundaries-review.md)，现行约束见 [写入边界](write-boundaries.md)。
