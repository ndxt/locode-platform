# S08 同项目恢复与写入门禁核对

核对日期：2026-10-02。第 1～7 节保留前两切片核对过程，第 8 节为接线结果；第 2 节的“尚需补”是最初发现，不表示这些入口现在仍未实现。恢复持久编排与公开路由已接并通过定向 Maven 测试；三类 DDL 已实际迁移、新 API 已本地部署，登录/代理及缺 generation、非法 Restore 请求的实际拒绝检查通过。实际 MySQL 竞态、真实恢复与运行完整基线、远端 Git 和浏览器验收仍待完成，S08 尚未完成整步验收。最新证据以[当前进度](project-version-and-release-progress.md)及末节实际filter链修复为准；用户已因压缩要求暂停研发。

## 1. 当前可以复用的能力

- `ProjectArchiveIO.readTree` 对固定 Git SHA 文件树做唯一 manifest2 封套校验；`decodeDefinitions` 一次读取原生 BODY JSON，不使用页面/API/流程转换器。
- `ProjectSnapshotManager.capture` 采集 FULL DRAFT 项目保护包；归档只是原生数据库 JSON 的 PrettyFormat 序列化，恢复时才按领域规则写入。
- `ProjectVersionArtifactManager` 持久保存原操作的 source/protection ZIP，已有文件严格核验且不可换成重新采集的包。
- `GitRepoManager` 进程内仓库锁、固定 SHA 只读文件树、expectedHead CAS、新提交和普通推送；不 checkout/reset 工作目录。
- `ApplicationVersionOperationManager` 有 RESTORE 的 PREPARED→ARTIFACT_READY→DB_APPLIED→后续 Git 证据阶段；`recordDbApplied` 为 MANDATORY，领域写入、内容计数和回执必须同平台数据库事务。
- `ApplicationInfoDao.getApplicationForUpdate` 和 `advanceContentCounters` 有真实项目行锁、identity/revision/generation/active 状态 CAS。

这些能力不能替代全量恢复的领域 apply。当前 APPEND writer 的职责是所选对象追加/明确更新，不移除未选对象、不替换 workspace/settings、不复制正式事实；不能把它改名后当作 FULL_RESTORE。

## 2. 核对到的写入口缺口

以下 Java 路径相对 `locode-platform-core/src/main/java/net/locode/platform/`。行号按本次读到的实现定位，后续以方法名为准。

| 范围 | 实际位置与行为 | 原有保护 | S08 尚需补的内容 |
| --- | --- | --- | --- |
| 项目资料/运行设置 | `application/service/impl/ApplicationManagerImpl.updateApplicationInfo`（原约 244–289）；`ApplicationInfoDao.updateApplicationInfoFields` | App 行锁、projectRevision CAS、白名单、真实授权；成功变更 revision+1 | 请求仍没有 expectedGeneration；需接统一门禁，移除独立重复计数 |
| Workspace 批量提交 | `application/dto/WorkspaceSyncCommitCommand`；`WorkspaceSyncManagerImpl.commit`（原约 440–569） | workspace 单例行锁、独立 baseRevision、对象/节点版本、幂等回执 | 本切片已接 App 行锁/expectedGeneration/项目计数；不是原来的 workspace revision |
| Workspace 登记修复 | `WorkspaceSyncManagerImpl.reconcile`（原约 117–225） | workspace 行锁、预检摘要/baseRevision、幂等回执 | 本切片已接同项目门禁；纯回执记录不算项目内容变更 |
| 单对象草稿/回收 | `WorkspaceSyncManagerImpl.commitArtifact`（原约 229–309）；调用方 `page/controller/PageController`、`dde/controller/OptApiInfoController`、`workflow/controller/FlowDefineController`、`application/controller/ApplicationDocumentController` | 当前工作区行锁和领域身份/回收核验 | HTTP 调用尚无任务代数，现有内部路径不伪造 server generation；下一切片必须接 header 和共同 scope |
| 页面/API 正式发布 | `page/service/impl/PageDefineManagerImpl.publishPageDraft`（原约 84–142）；`dde/service/impl/OptApiInfoManagerImpl.publishOptApiDraft`（原约 178–260） | 草稿摘要/领域锁与发布校验 | 直接发布入口未拿共同 App 行锁、未计项目 revision；两者均需 generation 证据与 scope |
| 流程定义/状态/发布 | `workflow/service/impl/FlowDefineImpl.saveNewFlowDefine/updateFlowDefine/publishFlowDef/disableFlow/enableFlow`；`FlowDefineController`（发布约 194–211；状态约 231–249） | 流程自身版本、草稿摘要、实际模块/项目授权 | 草稿可经 workspace，但直接正式发布及 enable/disable 仍缺共同门禁/项目计数 |
| 模块 | `application/controller/ModuleController`；`application/service/impl/ModuleManagerImpl.createModule/updateModuleInfo/deleteModule` | 模块归属、通用模块与依赖保护 | create/update/delete 必须先锁实际 App 并计 revision，不能只校验客户端 applicationId |
| 流程上下文 | `workflow/controller/FlowModuleController`；`workflow/service/impl/FlowModuleManagerImpl` | 模块授权，角色/变量/阶段/组织定义复合主键 | 各增改删需从真实 moduleId 解析 App，加入共同 scope |
| 角色/权限 | `system/controller/RolePowerController`；`system/service/impl/RolePowerManagerImpl.saveRole/updateRole/deleteRole/saveRolePower/deleteRolePower/syncRoleApiPowers` | 租户/项目权限与领域关联校验 | 项目角色及项目目标 A/M 权限变更需共同门禁；租户角色全局操作与 UserRole 运行配置另分范围 |
| 数据范围 | `dde/controller/OptScopeController`；`dde/service/impl/OptDataScopeManagerImpl` | moduleId/应用授权 | 增改删需实际 App 行锁/代数与 revision；不能仅从输入 PO 获得目标 App |
| 项目资源关联 | `application/controller/ApplicationController` 的 `/resources`；`application/service/impl/ApplicationResourcesManagerImpl` | 服务/字典/规则/表达式授权，部分表操作联动 `commitArtifact` | 项目关联/授权配置变更需共同 scope；全局资源定义仍由原管理入口维护，以实际依赖摘要核验漂移 |
| 语言条目 | `resource/controller/I18nController`；`resource/service/impl/I18nMessageManagerImpl` | applicationId+msgKey 主键 | 项目语言增改删需共同门禁与 revision |
| 本体 | `ontology/controller/OntologyDefineController`；`ontology/service/impl/OntologyManagerImpl`，及候选/审核 store | 文档版本、审核/来源依赖证明 | 草稿/候选决定/stage/approve/publish 影响包的写入需 gate；纯 preview/validate/context 不递增 |
| ER/表草稿 | `resource/controller/TableDesignController`；`resource/service/impl/TableStructManagerImpl`、`TableBatchManagerImpl`，以及普通 `tableDesign` 文档 | 服务写权限、表基线与结构 fingerprint | 表草稿是共享对象，不能随意给它贴某个 App 代数；项目保存需明确应用绑定/其他项目共享影响，并沿共享保护规则阻断或锁定；正常结构发布/元数据刷新还需另核对实际所有权 |

普通领域 DAO 的 `updateObject` 不提供项目内容 CAS。即使 IMPORT/RESTORE 自己锁 App，只要上述普通编辑仍不拿同一把数据库行锁，领域 proof 与实际 apply 之间仍可能被并行编辑覆盖。Git 仓库锁不能解决这个问题。

`RolePowerManagerImpl.deleteRole` 会删除 UserRole（原约 74–84）；`ApplicationManagerImpl.deleteApplication` 会删角色、UserRole 和权限（原约 293–334）。恢复绝不能调用这两个通用删除方法。恢复待移除项目角色有任何 UserRole 时，应阻断整个操作。

当前源码中的 `synced-vfs.ts` `workspacePullGenerationByProject`（原约 2889）只是前端 pull 任务序号；`NodeInstance` token generation 是流程实例语义；本体 generation-context 是生成资料。三者均不能当作 ApplicationInfo.generation。

## 3. 第一切片实际接口

已新增 `ProjectWriteGateManager` / `ProjectWriteGateManagerImpl`，实际依赖平台 DAO，不是空接口或成功占位。

```java
enum WriteMode { CONTENT, VERSION }
<T> T execute(String applicationId, String expectedGeneration, UserInfo user,
              WriteMode mode, Supplier<T> mutation);
void markChanged(String applicationId);
JSONObject projectState(String applicationId);
void requireScope(String applicationId, WriteMode minimumMode);
```

- 外部 execute 要求真实平台写事务（MANDATORY，核实 DataSource 的事务资源）。先 SELECT 实际 App FOR UPDATE，再验证真实 active/identity/租户/开发权限与客户端 generation。
- CONTENT 有实际变更：revision+1，generation 保留。VERSION 有实际变更：revision+1、generation+1。没有变更或只读取原回执：两者均不递增。
- 内层同 App、同用户、同事务的 CONTENT 加入外层 scope；外层 VERSION→内层 CONTENT 合法。跨 App、换用户、换事务或 CONTENT→VERSION 升级拒绝。
- markChanged 只在实际领域内容改变后调用。scope 外调用拒绝；计数达到 BIGINT 上限拒绝且领域事务回滚。
- scope 只在外层 callback 成功后 CAS 递增一次；异常、CAS 失败和外层事务后续失败均回滚。ThreadLocal 在 finally 清除，并核验实际 ConnectionHolder，防止 REQUIRES_NEW 误加入外层范围。
- projectState 在 scope 内返回本事务成功时的计数，便于将预测计数冻结进同事务 workspace 回执；scope 外返回实际已存值。不得在事务提交前把该值作为已提交成功通知其他进程。
- IMPORT writer：外层 VERSION execute→原生领域/映射写入→markChanged→execute 返回→读真实计数并 recordDbApplied；这整个链仍在同一外层平台事务。writer 不再自己重复 CAS。

本切片接入真实 `WorkspaceSyncManager.commit/reconcile`。`commitArchive` 只允许已有 VERSION scope，不以它冒充 full restore apply。`commitArtifact` 及表中其他写入口仍是明确未覆盖事项；在它们完成前，不能宣称 S08 防全部普通编辑竞态。

### HTTP 字段

| 接口/协议 | 字段规则 |
| --- | --- |
| workspace snapshot / changes / 新 commit、reconcile 结果 | 增加 `generation`、`projectRevision`，均为 canonical 非负十进制字符串；原 `revision` 继续表示 workspace 修订 |
| workspace commit body | 增加必需 `expectedGeneration`；`WorkspaceSyncCommitCommand.fromJson` 检查原 JSON 值确实是 String，拒绝 number 强制转字符串 |
| workspace reconcile body | 增加必需 `expectedGeneration`；只接受原 JSON String |
| workspace 只读 operation 查询 | 顶层给当前项目计数；原 result 保留原事务 generation，查旧回执不重新执行旧内容 |
| 后续普通 PO/发布/回收/模块等写接口 | 必需 `X-Project-Generation` header；Controller 从请求显式传入共同 scope。不得给 PO 增加可落库的客户端控制字段，也不设 body/header 双别名 |

机器诊断包括 `PROJECT_GENERATION_REQUIRED`、`PROJECT_GENERATION_CHANGED`、`PROJECT_WRITE_REQUEST_INVALID`、`PROJECT_WRITE_SCOPE_CONFLICT`、`PROJECT_REVISION_CHANGED`。generation 不匹配不是网络瞬时错误，不自动重试。

## 4. 前端与其他调用者面积

Workspace 第一切片的实际文件为：

- `locode-www/apps/locode-shell/src/locode/workspace-sync-protocol.ts`：读/写 DTO、输入严格字符串验证。
- `workspace-sync-outbox.ts`：任务创建时的 generation 保存在原 durable payload；发送/重试不重新贴当前 generation。
- `synced-vfs.ts`：snapshot/changes baseline、直接 commit/reconciliation、Outbox 创建/恢复、项目重载。
- `locode-www/packages/editor-core/src/workspace-sync.ts` 与实际 IndexedDB persistence/adapters：generation 元数据与持久任务一起保存、备份与事务恢复。
- `draft-link-store.ts` 及普通页面/API/流程/ER/本体/设置保存宿主命令：后续单对象 header 接入要锚定编辑创建时的代数，不能只在 HTTP 全局 interceptor 发送前读取“最新”代数。

首次打开或恢复队列必须核对已持久化代数与当前服务端值。旧队列没有 generation、旧代数或结果未知时，保留本地正文及原任务，停止入队/发送；可以只读查询原 operationId、备份/导出。只有显式恢复/重载形成新 baseline 后，才允许为新编辑创建新任务。获取新 generation 后不重标旧任务。

MCP、AI/技能与直接 HTTP 调用者也必须携带原编辑 generation；不能只改浏览器按钮。修改普通 Controller 时应 rg 实际活动调用者及注册工具契约，删除过期签名，更新技能/样例。第 5/6 类运行接口、纯 GET/只读 POST、Git 保存/下载/操作状态更新不加入内容计数。

## 5. FULL DRAFT 原键恢复的最小真实实现

只有原键领域 apply 和全部必要写门禁完成后才接 Restore execute。当前不新增调用不存在 apply 的成功 stub。

1. 固定 sourceCommitId，读取唯一包；只接受 FULL DRAFT，核验 sourceProjectIdentity/applicationId/sourceTopUnit 全部等于真实目标。RELEASE/PARTIAL/跨项目包不能进入原键恢复。
2. decode 原生 definitions，按完整 sourceKey 保留原键。检查硬删除后原键是否被其他作用域占用，角色/模块/本体/文档等实际容量与 native PK 冲突；冲突阻断，不分配新 ID。
3. 建立覆盖项目开发态的 CREATE/UPDATE/REMOVE 清单及所有权证明。DRAFT 优先；仅有正式补充定义时可构建草稿，不能直接发布；必要旧 formal 只是来源/引用证明。当前正式页面/API/流程历史、流程实例及物理 metadata 均不得借“恢复”回写成历史事实。
4. 表 FORMAL_BASELINE 是设计来源，写草稿并重算当前表状态；不改物理库、不运行 DDL、不伪造正式元数据。共享表草稿影响其他项目或资源权限不成立时阻断全部恢复。租户服务/字典/规则/表达式/外部角色只核对授权与实际定义，不自动创建或覆盖。
5. 项目配置、模块/流程上下文、项目角色/权限/数据范围/语言、文档与完整工作区开发内容按清单写入。移除角色先查 UserRole，外部/运行引用阻断；禁止普通级联删成员、组织、用户、IM、实例、文件及业务数据的方法。
6. 计划固定源 SHA/digest、目标 revision/generation、配置修订/仓库 key/head、全部依赖 proof、移除保护及输入 fingerprint；保护包采自执行前真实目标 FULL DRAFT，保存到原 operation 的 protection artifact。
7. VERSION scope 内重新核实 target revision、generation 与实际依赖/引用保护后，执行全量原键 apply。workspace docContent 的来源业务 fileTree 保留；目标同步控制、changes/receipts/outbox 身份重建，不重放来源命令。目标 projectIdentity/gitConfig/gitConfigRevision 不被包修改，在线 revision/generation 只增不回退。
8. apply、一次计数及 DB_APPLIED 回执同事务提交；afterCommit 失效权限/本体/页面/API 等缓存。随后用确切恢复结果创建新开发提交；Git 失败显示 DB_APPLIED_GIT_PENDING，按原 artifact/checkpoint 补 Git，不重复领域 apply、不重采样。

需要新建的真实最小实现是 `ProjectRestoreManager/Impl`、其原键领域 apply/安全删除方法及测试；可以复用共同 archive/model、typed proof、write scope、artifact store 和 operation，不新建另一套包格式/映射算法。Controller 由根会话在真实能力可执行时接入。

## 6. 后续工作切片与检查

| 切片 | 实际工作 | 完成条件 |
| --- | --- | --- |
| S08-A | 共同 gate、Workspace commit/reconcile、原 JSON String 验证、Outbox 固定代数 | H2 真 App 行锁/同事务计数/回执/rollback；前端旧/无代数队列阻断、原回执只读查询；已接真实门禁；后端首批 67 项集中检查通过，新增覆盖另行集中验证 |
| S08-B | commitArtifact 四类活动 Controller、页面/API/流程发布与状态、资源绑定及内置 H2/迁移资源绑定链 | 原 header 证据贯通 Controller→共同 scope；内部嵌套不多计；过期代数在所有这些入口不能写 |
| S08-C | 普通项目 settings、模块/流程上下文/角色权限/scope/i18n/本体/ER 等其余实际写入口及 MCP/技能 | 每个调用者有归属与代数证明，直接领域写不会绕开 App 行锁；共享对象单独保护 |
| S08-D | FULL 原键领域 replace、差异移除/运行引用保护、恢复保护包、持久编排与后续 Git | 真 apply/回滚/DB_APPLIED 后仅补 Git；完整 1～4 内容核对、5/6 基线完全不变 |

已新增 `ProjectWriteGateManagerH2Test`：CONTENT 嵌套一次增量、VERSION 加入真实 workspace、无变化/幂等回执不增、领域及 scope 返回后异常完整回滚、缺失/非法/数字代数、旧代数/权限/不可用 App、跨 App/事务/模式拒绝、真实 App 行锁并发旧请求阻断与 BIGINT 溢出。既有 workspace 算法测试通过显式 mock gate 保持算法隔离，不能把它们当作真实门禁证据。

未运行的新测试不写“已通过”；真实 TestDB 及全部跨入口覆盖完成前不标 S08 完成。

## 7. S08-B 实际接线与仍待验证的边界

四个活动 Controller（PageController、OptApiInfoController、FlowDefineController、ApplicationDocumentController）所有单对象创建/更新/回收/恢复/清除及页面/API/流程发布、流程启停/复制采用必需 `X-Project-Generation`。原 header 必须是 canonical decimal string，缺失或溢出不从服务端补值。`ProjectWriteTargetResolver` 在 App 锁前只做原生键归属定位；独立 Spring bean 的 public 定位方法使用 NOT_SUPPORTED 挂起外层事务，避免 MySQL REPEATABLE_READ 的普通 SELECT 提前建立旧 read view。随后同事务先 App FOR UPDATE，再核对真实 PK 归属并读取正文。H2 能证明挂起/回滚/顺序和 App 互斥，不能作为实际 MySQL read-view 时序已验证的证据。

`commitArtifact` 本身在任何 workspace/正文读取前要求外层 CONTENT scope，内部写入只加入原 scope 并一次标记计数；已删除无门禁分支。`commitArchive` 继续要求 VERSION scope。纯 testStats 缓存更新仍排除归档，不借此宣称其他设计入口已覆盖。

资源绑定的 POST `/app/info/resources`、DELETE `/app/info/resources/{applicationId}/{resourceId}` 以及 POST `/res/service/createH2/{applicationId}` 同样传入原 header。配置绑定保持实际 App.topUnit 的 ResourceAdmin 权限，专用 `executeResourceConfiguration` 只允许 CONTENT，不能开放 VERSION；删除保持原项目开发权限。GET `/app/info/resources/{applicationId}/state` 在同一真实 ResourceAdmin 读取权限内返回 applicationId/generation/projectRevision，不额外授权项目开发。绑定本体和自动 ER 文档创建/恢复/删除在同一个 App 行锁与平台事务内，只增一次 projectRevision。

内置 H2 的连接测试/物理文件创建仍有平台事务之外的真实副作用。请求先核验 header、原项目权限/资源管理员及 generation；物理创建不占长时间 App 行锁，随后平台绑定再次检查原代数。此时若发生版本变化，绑定失败可能留下已创建的物理文件或资源服务，不能声称平台事务能回滚外部 DDL/文件，也不得作为导入/恢复的原子写入链复用。

原有 MigrationManager 后台迁移有第四个资源绑定调用者：新 run 创建时在真实平台事务内 App FOR UPDATE 冻结 `data.targetAppGeneration`；字典/岗位 stage 1 chunk 在所有原生域锁/写之前进入专用资源 CONTENT scope，并传原冻结值到 associateCatalog/configure。既存幂等 run 复用原事实，不升级代数；无冻结代数的旧任务在执行该 stage 前明确拒绝重新规划。没有新增迁移 worker，也没有改组织/用户等非项目阶段的业务结构。

新增 `ProjectArtifactWriteControllerH2Test` 覆盖四类真实 request header 拒绝、actual-module 归属/代数、实际发布域写+项目计数同事务回滚、NOT_SUPPORTED 定位挂起与锁后 PK 再核对；`ApplicationResourcesWriteGateH2Test` 覆盖实际 ER 文档/工作区/计数单 scope、原 ResourceAdmin 权限和平台完整回滚；`MigrationResourceWriteGateH2Test` 覆盖原任务代数冻结、两绑定一次计数、版本变化后原代数不被服务端替换。结果按进度中的实际集中测试记录；S08-C 与恢复后续接线见第 8 节，不能把这些测试称为 S08 全面验收。

## 8. 当前切片结果与恢复起点

已接设置、Module 三写、FlowModule 十二写、OptScope/I18n 各三写及 ontology 六写。`ProjectStructuralWriteControllerH2Test` 三项和 `OntologyWriteControllerH2Test` 三项通过，覆盖缺失/非法/过期原代数、真实归属重核、事务计数与回滚。本体候选、审核、stage、approve、publish 继续保留各自原版本保护，纯读取不计数。

共享 gate 只允许 CONTENT，按 App ID 排序拿真实行锁；嵌套范围不得扩展项目或升级 VERSION，且按本次要求再次检查资源配置权限。BIGINT 数值比较不依赖 Long 对象地址。`X-Project-Generations` 是冻结的 canonical string map，单项目接口仍只有 `X-Project-Generation`，不增加替代字段。Gate 最新 16 项全部通过。

Role/RolePower 六组实际写入口通过真实角色及 A/M 目标证明。租户全局角色保护实际租户全部 App；任一未迁移 App 直接拒绝，不自动迁移或构造虚拟 App。仅真实受角色定义影响的 App 递增，引用源为原生 A/M 权限、草稿/正式 Flow RO 和 ontology `policies[].roles`、`policies[].propertyRules[].roles`。Role H2 五项、typed references 四项通过；UserRole 的运行授予仍排除内容计数。

`ProjectResourceWriteManager` 在 App 行锁前只冻结服务/原键归属，锁内按服务行、表/meta/relation 键重核真实租户、权限及关联 App 集合。table/meta 保存、批量列、回退、物理发布与正式同步均使用原 map；关系修改包含旧、新端点服务。原生完整 LOB 参与变化摘要，真正无变化不计数。资源关联建立/移除锁同一服务行；提交或失败回滚后失效元数据缓存，避免留下未提交缓存内容。该真实 H2 scope 五项通过；本轮门禁/资源绑定集中 38 项通过，后续新增 Gate/Role 以最新 42 项集中轮为准，计数有重叠不相加。

metadata 发布预览已删除 GET 自愈写入，明确发布才改变状态。已有 precision 归一化和缺失主键恢复行为保留，针对 field-only DDL planner 用脱离持久行的 projection，随后现有显式 PK SQL 补键。metadata/回执/索引 52 项全部通过；外部物理 DDL 不受平台回滚保证，不是恢复事务的一部分。

真实前端 replacement 在 POST 前核对 clean tabs、全局 maintenance、持久 outbox 和冲突；DB_APPLIED 后验证原回执 generation、读取新 snapshot 并以 IndexedDB CAS 原子替换目录/正文/代数，关闭 clean 文件 tab。成功后轮换 native client/context epoch，旧异步任务不取得新 map；未知结果保持冻结。MCP 627 项为 626 通过、1 既有跳过；活动 README/skills 已同步，发送时不取新代数。

Restore 原键事务及准确采集最新 16 项 H2 全通过：CREATE/UPDATE/REMOVE/REUSE、一次计数和回执同事务、异常回滚、实际 UserRole/正式模块/共享表阻断、先证明旧表再移除关联、仅控制字段变化无计数，以及锁内配置 revision 再核验。`captureInVersionTransaction` 必须已有 VERSION scope 与平台事务，复用同一原生 loader/assemble，读取自己的未提交正文及预计计数；已在实际 Apply callback 内采集，并与 DB_APPLIED checkpoint 同事务保存。它不能在 CONTENT/no-scope 或独立读事务使用。

`ProjectRestoreManager/Impl` 已实现固定历史 SHA、源/保护两包先持久、锁内原键 apply、DB_APPLIED 后确切产物与前向 Git。不可变恢复结果树在同一数据库事务内存入原 operation CLOB，后续 Git 失败显示 DB_APPLIED_GIT_PENDING；显式重试只补原产物/原 Git 阶段，后来的普通内容编辑不会被回采。准确大树与普通日志限额分开，公开回执隐藏树及路径。原结果损坏、已经记录的 ZIP 丢失/损坏或配置/generation/HEAD 漂移都拒绝继续，不增加自动恢复。已同步严格七字段合同、Controller、恢复预览/确认和真实 replacement/UI。两轮当前定向 Maven 分别 31/31（Apply/operation/decoder）和 31/31（编排/Artifact/CLOB），均无跳过；H2/本地 bare 不是实际 MySQL read-view/gap/collation、运行行完整基线、远端或浏览器验收。

## 9. 实际结构化header过滤链修复与暂停边界（2026-10-02）

真实TestDB独占数据服务的表草稿POST虽携带原冻结X-Project-Generations，但XssHttpServletRequestWrapper把JSON引号转成HTML entity，ProjectWriteTargetResolver因无法解析返回611。已仅对该结构化header（大小写无关）保留raw；统一resolver继续严格验证canonical string map，普通文本header和参数的HTML转义保留。没有绕开门禁、补GET新generation或放宽资源App集合。

真实XssFilter链4项与Gate H2 16项合计20/20通过、0跳过，日志project-generation-xss-filter-tests.log。随后双阶段构建并在8080部署PID25944；相同冻结TestDB:'0'创建/发布类别表实际成功。发布客户端超时后只读核实publishStatus S、正式metadata/物理3列与验证成功，未重放。申请表未创建，B/C未绑定；原专用test六表三视图最终DDL/原行摘要不变。

local-mysql使用已有H2 session，领域数据仍locodetest；本地Redis rate-limit关闭避免原登录500，生产默认未改。7账号真实登录通过。用户现在要求暂停，后续MySQL竞态、实际Restore与运行数据完整保护仍是未完成验收，不以本次header/单表发布证明整步完成。秘密与receipt只留ACL私有目录，精确恢复点见当前交接。
