# S01 活动调用与项目写入门禁核对

日期：2026-10-02。范围：当前仓库源码的定向核对；只形成实施清单，不修改实现、不连接测试 GitLab、不使用 Token、不创建测试项目。

本清单配合 [项目版本与发布方案](./project-version-and-release-design.md) 和 [实施计划](../process/project-version-and-release-plan.md) 使用。总体背景采用 [architecture.md](../../platform/Description/architecture.md)：workspace 目录组织与业务模块权限/上下文分开，平台库定义与业务数据库、流程实例、文件库分开。

## 1. 核对结论与证据边界

1. 当前页面、API、流程和普通文档的在线保存已有 workspace 事务、修订、幂等回执、持久 Outbox 和冲突保护，必须保留这些能力。它们尚不等于本期的项目版本 revision/generation 门禁。
2. 配置与管理插件、应用设置、数据库设计、模块上下文、本体评审以及外部 MCP 存在领域接口直写。只修改 `/app/workspace/{applicationId}/commit` 或只禁止 UI 按钮不能阻断恢复前生成的旧请求。
3. 用户已确认 `GitVersionController`、`ApplicationVersionController` 的旧公开接口没有真实投入使用、没有其他调用。以该事实为准，两组旧公开接口直接按新目标整组替换，不需要的接口直接删除，不设兼容层，也不受旧代码合同约束。旧后端内部依赖随实现一起重构、适当复用或移除；只需清理代码、文档和测试引用，不作为上线兼容迁移障碍。该确认仅针对旧版本/Git 接口，不能扩展为所有领域、Workspace 或 MCP 接口无人使用。
4. 隐藏 `gitlab-sync` 仍注册；欢迎页确实使用它的 OAuth 公共客户端。在线 Locode 的旧 VFS push/pull 接线与独立 OAuth 工程功能分开处理，不能删除整个包后使欢迎页失效。
5. `ApplicationInfo.gitConfig` 当前混入运行设置；S02 必须同时调整设置保存、读取、DTO 和测试，不能让普通设置继续回写旧 gitConfig 覆盖新秘密配置。

核对使用 `rg` 的文件/路由/方法检索以及源码阅读，包含根 `AGENTS.md`、`locode-www/AGENTS.md`。本次没有运行登录、HTTP、浏览器、数据库或构建测试；下文的“活动”表示定位到注册/调用源码，不表示已通过实际运行验收。行号以本次源码为准。

## 2. 后端写入口清单

下面后端路径统一相对 `locode-platform-core/src/main/java/net/locode/platform/`。保留的设计/配置写路由接入项目写门禁；读接口、诊断接口及业务运行接口不因使用 POST 就归为设计写入。门禁要落在实际执行写入的 Manager/事务边界，Controller 同时解析请求条件和校验真实归属。

| 内容 | 已定位的写路由及源码 | 保留/迁移要求 |
| --- | --- | --- |
| workspace 文件、目录、草稿及目录修复 | `POST /app/workspace/{applicationId}/commit`、`POST .../reconciliation`；`application/controller/WorkspaceSyncController.java:72,111`；`WorkspaceSyncManagerImpl.java:229,448,482` 的 `commitArtifact`、`commitArchive`、正常提交 | 保留事务与回执；外部提交和目录修复携带创建时的 generation。内部 `commitArtifact` 不能通过锁定最新 workspace 自动给旧客户端请求建立新基线。内部恢复/导入复用经权限与预检确认的事务上下文，不能成为免校验公网入口。 |
| 普通文档及系统单例正文 | `POST/PUT /app/document`、`DELETE /app/document/{docId}`、`POST .../restore/{docId}`、`DELETE .../recycle/{docId}`；`application/controller/ApplicationDocumentController.java:100,118,144,167,178` | 保留现有文档生命周期和 workspace 登记；更新/删除从实际 docId 加载应用。workspace 系统单例由协调后的项目操作处理，不能作为普通导入文档覆盖。 |
| 文档测试统计 | `PUT /app/document/test-stats/{applicationId}/{targetId}`；同类 `:90`；MCP `artifactService.ts:3487` | 现有调用保留；核对统计存储及目标类型，明确是否参与项目归档摘要。无论是否归档，不能借 targetId 写入另一项目文档。 |
| 页面草稿、发布、回收与恢复 | `POST/PUT /page/info/draft`、`POST /page/info/publish/{pageId}`、`POST .../recycle/{pageId}`、`POST .../recover/{pageId}`、`POST .../clearRecycle`；`page/controller/PageController.java:98,120,149,180,216,236` | 保留单资源发布和现有摘要条件；创建核对实际应用/模块，更新按实际 pageId 归属授权，批量清理逐项验证。发布也会改变本期正式采集源，应接门禁。 |
| API 草稿、发布、生命周期及正式元信息 | `POST/PUT /dde/info/draft`、`POST .../publish/{optApiId}`、`POST .../recycle/{optApiId}`、`POST .../recover/{optApiId}`、`POST .../clearRecycle`；`dde/controller/OptApiInfoController.java:129,148,175,217,238,259`；`PUT /dde/meta/{optApiId}`，`ApiMetaController.java:218` | 保留编辑与单资源发布；实际 API 所属项目不能仅由 body 的 topUnit/applicationId 决定，正式元信息更新同样纳入门禁。 |
| 工作流定义 | `POST/PUT /flow/define/draft`、`POST .../publish/{flowCode}`、`PUT .../disable/{flowCode}`、`PUT .../enable/{flowCode}`、`PUT .../recycle/{flowCode}`、`PUT .../recover/{flowCode}`、`POST .../clearRecycle`、`POST .../copy`；`workflow/controller/FlowDefineController.java:134,167,194,232,242,269,281,293,310` | 保留定义能力；按实际 flowCode/moduleId 授权。复制同样是设计新建，不能绕过创建门禁。发布/启停与已有实例的影响继续沿用领域保护，版本恢复不重建运行实例。 |
| 应用基础及前端运行配置 | `PUT /app/info`、`PUT /app/info/config/{applicationId}`；`application/controller/ApplicationController.java:80,197` | 分离各表单字段 ownership；普通项目信息不能读写 Git 原始凭据。S02 做运行设置一次性迁移，S08 增加 generation 条件，不保留双读双写兼容分支。 |
| 项目资源关联 | `POST /app/info/resources`、`DELETE /app/info/resources/{applicationId}/{resourceId}`；同类 `:243,255`；本地数据库创建 `POST /res/service/createH2/{applicationId}`，`resource/controller/DataServiceController.java:213` | 保留资源关联及其自动 ER 文档/workspace 登记，按数据库中的应用 topUnit 与资源授权核对；添加/删除关联是项目配置写入。创建真实数据服务的动作不是版本导入的自动步骤。 |
| 业务模块/菜单 | `POST/PUT /app/module`、`DELETE /app/module/{moduleId}`；`application/controller/ModuleController.java:67,122,89` | 保留配置与管理菜单功能；目录不是模块。已有模块更新用实际 moduleId 定位，不能靠请求更改项目；父模块、引用页面/API 一并校验目标归属。 |
| 工作流模块上下文 | `POST/PUT /flow/module/{role,variable,stage,organize}` 及各自 `DELETE /flow/module/{kind}/{moduleId}/{key}`；`workflow/controller/FlowModuleController.java:62,72,82,115,125,135,168,178,188,221,231,241` | 保留角色表达式、变量、阶段及组织表达式定义；按实际 moduleId 查项目，追加导入仅处理选中条目，不能替换目标整个上下文。这里是定义，不是组织机构运行数据。 |
| 应用角色及角色授权 | `POST/PUT /sys/power/role`、`DELETE .../role/{roleCode}`、`POST .../rolePower`、`DELETE .../rolePower/{roleCode}/{powerType}/{optApiId}`、`PUT .../rolePower/{roleCode}/application/{applicationId}`；`system/controller/RolePowerController.java:64,81,93,141,160,242` | 保留权限模块；只采集应用定义和授权，按实际 roleCode、目标应用、被授权对象校验。租户级角色不因引用关系被全量复制。`/userRole` 是运行配置，排除。 |
| 数据范围定义 | `POST/PUT /dde/optScope`、`DELETE /dde/optScope/{optScopeCode}`；`dde/controller/OptScopeController.java:58,76,94` | 保留活动数据范围 UI；由 scope 实际模块查应用，再校验 API/资源绑定。 |
| 应用国际化定义 | `POST/PUT /res/i8n`、`DELETE /res/i8n/{applicationId}/{msgKey}`；`resource/controller/I18nController.java:51,65,86` | 保留后端合同，核对具体活动前端调用再迁移；不能将未找到 UI 写成该 API 无调用。已有应用授权辅助函数 `:42` 可作为模式。 |
| 本体候选、文档评审及发布 | `PUT /app/ontology/candidates/{applicationId}/{moduleId}/{candidateId}`、`POST .../decision`、`POST /app/ontology/draft/stage/{applicationId}/{moduleId}`、`POST .../approve/...`、`PUT /app/ontology/draft/{applicationId}/{moduleId}`、`POST /app/ontology/publish/{applicationId}/{moduleId}`；`ontology/controller/OntologyDefineController.java:82,92,102,114,299,322` | 保留设计与审核语义，候选/评审状态写入同样核对项目。body 的 baseVersion 不能替代项目 generation。候选方法的授权委托需核对实际 Manager，不能只因 Controller 没有 request 参数断言无授权。 |
| 共享表草稿 | `POST/PUT /res/table`、`DELETE /res/table/{tableId}`、`POST .../updateViewSql`、`POST .../batchCreateColumns`、`PUT .../batchDeleteColumn`、`POST .../updateFromSql`、`POST .../revert`；`resource/controller/TableDesignController.java:136,176,112,157,200,207,214,66` | 活动表设计保存保留。`F_TABLE_STRUCT` 是共享服务/表草稿，应校验真实服务资源权限、项目关联、表 fingerprint；不能把同一共享表假定为单项目独占，恢复冲突见 S07/S08。 |
| 正式表元数据、关系和结构同步 | `PUT /res/meta/table/{tableId}`、`PUT .../column/{tableId}/{columnCode}`、`POST/PUT .../relation`、`DELETE .../relation/{relationId}`、`PUT .../batchUpdateTable`、`PUT .../batchUpdateColumn`、`POST .../syncTables`、`POST .../syncDatabase/{databaseId}`；`resource/controller/MetaDataController.java:311,332,374,392,409,427,434,180,208` | 保留资源域能力；它们改变正式版本采集源，按真实资源身份和摘要使预检失效。项目恢复/导入不调用物理结构同步来假装事务原子性。 |
| 表结构真实发布 | `POST /res/table/publish/{tableId}`、`POST .../publishDatabase/{databaseId}`；`TableDesignController.java:265,289` | 保留单独的数据库发布能力及确认流程；属于真实 DDL 与元数据写入，不能由 Git 恢复/ZIP 导入自动触发。 |
| 租户全局资源定义 | `POST/PUT /res/service`、`DELETE .../{resourceId}`，`DataServiceController.java:89,109,157`；`POST /res/dict`、`PUT/DELETE .../{catalogCode}`、`POST .../fromExcel/{catalogCode}`，`DictionaryController.java:116,138,158,202`；`POST/PUT /res/check`、`DELETE .../{ruleId}`，`CheckRuleController.java:43,57,76`；`POST/PUT /res/roleFormula`、`DELETE .../{formulaCode}`，`RoleFormulaController.java:74,94,120` | 保留系统资源管理。全局资源编辑按租户和资源真实权限/版本保护；不得随意选一个引用项目的 generation 充当全局锁。项目快照/导入预检记录相关资源指纹，资源变化使计划过期；项目导入只绑定经授权、兼容的已有资源或明确处理相关定义。 |

明确排除：`FlowManagerController.java:132` 起的实例/节点控制与 `:481` 实例升级、`MetaObjectController.java:79–156` 的业务行数据/SQL、`RolePowerController.java:280,291` 的 UserRole、文件库与成员/组织/用户/聊天。它们保留现有运行授权，不能因为本期范围是 1 至 4 就删除功能。`PageMetaController`、`OntologyMetaController` 的读取，以及本体 reverse preview/drift/validate、表 revert preview、资源 testFormula 不能仅凭 POST 判断为项目内容写入；有诊断副作用时单独核对存储。

### 2.1 可信项目归属

采用已有良好路径：`ApplicationManagerImpl.java:359` 的字符串重载先通过 DAO 读取真实 ApplicationInfo，再在 `:350` 按真实 topUnit/applicationId 授权。`ModuleController.java:44` 从实际模块查应用；`ApplicationDocumentController.java:127,133,238` 更新/删除文档按既有记录查应用。

旧 Git Controller `:39,50,63,74,94` 直接使用 query.topUnit/applicationId；这组公开接口将直接替换或删除，新项目接口按真实存储归属授权，不另行修补旧合同。活动入口仍需同批收口：应用整体 PUT `ApplicationController.java:87` 调用的是请求实体重载；页面/API 草稿创建/更新的 `CertificateFilter` 引用 body 作用域；资源关联 POST 的注解引用 body topUnit。必须核对这些活动入口的 Manager 既有校验，保证最终授权依据来自真实存储，不能将注解执行视作已完成对象归属校验。

恢复/导入/导出计划必须从真实 applicationId 加载应用；commit/version/upload/plan/operation 要验证其存储归属和当前用户。SELECTED 工件、目录、模块、角色、API、资源逐项验证 typed key 和目标归属。跨应用引用只能是合同明确允许且用户获授权的引用；路径前缀、名称、body.topUnit、sourceApplicationId 或客户端修改的目标 ID 都不是授权证据。批量 clearRecycle 要验证全部成员，不能只检查首个对象或传入项目。

## 3. 活动前端与 AI/MCP 写调用

下面前端路径相对 `locode-www/`。领域插件通过 `editor-plugins/api` 的后端能力或宿主命令接线；本期项目语义不放进 engine/editor-ui，插件不绕过宿主直接操作 IndexedDB/VFS。

| 调用面 | 实际源文件/位置 | S02/S08 接入范围 |
| --- | --- | --- |
| VFS 保存与目录修改 | `apps/locode-shell/src/locode/synced-vfs.ts:1552` 初始化恢复、`:1621` 创建 Outbox、`:3552` 与 `:7274,7309` 构造持久任务；协议 `workspace-sync-protocol.ts:328` 调 commit | 在读取项目基线、文档会话创建、任务准备/持久化时保存 generation，正常保存/目录操作/批量同步统一使用该值。不能只在发送前读取当前 generation。 |
| 回收恢复和彻底清理 | `synced-vfs.ts:5986–6022` 恢复使用 snapshot 和直接 commit；`:6043,6048,6051,6054` 直接调用文档/页面/API/流程清理 | 直接 commit 和领域清理均增加同一项目条件；恢复旧请求不能通过再次读取最新 snapshot 更换 generation。 |
| 单资源发布 | `apps/locode-shell/src/locode/resource-publication.ts:142,338,487`，`apps/preview/src/components/ResourcePublication.tsx`、`App.tsx:1387,1447,3753` | 保留发布前保存/flush、expectedDraftDigest、contentRevision 检查、超时核对 publishedDigest；增加项目条件，不用全应用 tag 发布替代单资源发布。 |
| 应用设置 | `packages/editor-plugins/app-settings/src/SettingsWorkbenchView.tsx:285–315,333–350`；`settings-configuration.ts:25`；宿主 `apps/locode-shell/src/locode/admin-command-bindings.ts:2074,2102` | 运行字段迁到 appSetUp，同批调整宿主 DTO、读取和设置 tests；普通更新只写负责的字段，独立 Git 设置 DTO 保存秘密。表单初次读取时固定配置 revision/generation，过期时要求重新读取和确认。 |
| 菜单配置直写 | `packages/editor-plugins/permission/src/components/MenuManagementView.tsx:1138,1161,2010`；外部 MCP `vendor/claude-lib/packages/locode-mcp/src/menuService.ts:229,236`、`moduleService.ts:84` | 两个运行入口都需要捕获原项目基线；后端 `/app/module` 统一核对真实归属与条件，不能只改 React 按钮。 |
| 数据范围直写 | `packages/editor-plugins/permission/src/components/datascope/data-scope-backend.ts:153,171,187` | 公共 backend 请求合同提供项目写条件；读取与编辑表单保留同一 generation，scope 自身修订不替代项目条件。 |
| 角色及权限配置 | `apps/locode-shell/src/locode/admin-command-bindings.ts:1917,1927,1940`；permission 插件状态/视图接线 | 宿主命令和插件直写均覆盖；项目角色/授权与租户角色、UserRole 分开，不能全端加一个推测的项目 ID。 |
| 数据库草稿/元数据 | `apps/locode-shell/src/locode/database-resources.ts:3385,3451,3471,4145`；`database-resource-host.ts:3767,3800,3880`；`admin-command-bindings.ts:1031–1228` | 保存 expectedFingerprint 等现有并发条件保留；项目基线与共享资源指纹同时校验。ER 文档的普通保存走 VFS，表/列/ORM/关系直写走资源服务，两者均需覆盖。 |
| 模块上下文直写 | `apps/locode-shell/src/locode/flow-module-resources.ts:212,222,232,248,258,268,284,294,304,320,330,340` | 同一模块关联的变量/阶段/角色/组织表达式写入使用原项目基线；运行组织机构和流程实例不因此进入版本包。 |
| 本体评审和发布 | `packages/editor-plugins/ontology/src/ModelReview.tsx:281,346`；本体来源读取 `model-sources.ts:40,76` | 评审/发布发起时绑定读取的项目 generation 及已有本体分组修订；导入本体待审文档不能带入源项目审批结果作为目标批准。 |
| 外部 MCP/共享工具处理器 | `vendor/claude-lib/packages/locode-mcp/src/artifactService.ts:1450,1738,1750,3131,3440` workspace commit，`:3226` 草稿域直写，`:3487` 文档统计；`databaseService.ts:1050,1149,1228,1302` 表保存/发布/回退；`runtimeTools.ts:116` 和 `toolHandlers.ts` 共用服务 | 与浏览器端一并升级协议。stage/preparedRequest 与未知结果恢复持久化 generation，原 ID、请求载荷保持不变；不能在工具 retry 时给旧模型输出加新 generation。数据库/菜单直接工具同样覆盖。具体浏览器工具装配入口在接入时再按构建注册核对，不能只依据 vendor 文件存在声称它已经被 UI 执行。 |
| 项目资源绑定、全局资源管理 | `admin-command-bindings.ts:2239,2249` 绑定；`:810,819,828,944,952,961,2487,2491,2496,2509,2516,2524` 资源定义 | 项目绑定使用项目条件；全局资源沿用真实资源权限及资源并发条件，项目计划记录绑定/资源摘要。敏感连接字段不能进入普通下载包。 |

补充接线事实：`editor-plugins/api/src/context.ts` 提供公共后端 request/访问能力，`apps/locode-shell/src/locode/client.ts:549` 是授权请求实现，`:556` 支持 FormData，`:563` 添加认证头，`:650` 起支持授权 Blob 下载。新版本插件复用这些能力，Token 不进入下载 URL。配置表单、直写工具和 VFS 使用同一项目冻结状态，不能各自只禁用本组件按钮。

## 4. Outbox 与 generation 改造合同

以下路径/字段缺口为 S01 实施前基线，不代表当前 S08-A 已落盘源码。

### 4.1 现有能力必须保留

- `workspace-sync-protocol.ts:79` 的命令有 operationId、transactionId、clientId、baseRevision；`:27` snapshot 返回 workspace revision；`:220` 查询原提交回执。当前协议未定义项目 generation。
- `packages/editor-core/src/workspace-sync.ts:194` 的持久 Outbox 有 projectId、完整 payload、localRevisions、状态/次数/时间；当前类型没有项目 generation。`indexeddb-fs.ts:2159` 写任务，`:2511` 原子应用恢复，相关 CAS/备份合同保留。
- `workspace-sync-outbox.ts:58` 使用 Web Locks 序列化跨标签发送，`:174` flush、`:187` recover、`:201` 先确认不确定发送。现有跨标签发送锁仍保留；一期不另外新增跨标签消息协作框架。
- `workspace-sync-outbox.ts:474–491` 首次发送会使用发送时 workspace revision，重试保留已发送载荷。新增 generation 必须保留任务创建时值；不能复制这段 baseRevision 更新逻辑给 generation。
- `editor-core` 的 `generationUpdatedAt` 是文档生成展示元信息；它不是项目恢复 generation。workspace `baseRevision`、node/contentRevision、本体 baseVersion、表 fingerprint 也各有自己的语义，不能复用名称或换掉已有保护。

### 4.2 S08 必须实现的链路

1. 定义独立项目 generation 及项目版本 revision；普通写入更新项目 revision，恢复/导入按主方案递增 generation。既有 workspace revision 继续负责文件目录与草稿同步。
2. 项目 session/VFS/配置表单/工具 stage 初始化时捕获 generation；待保存数据、Outbox/preparedRequest 与生成中的文档绑定该值。新协议 DTO、公共插件 backend 写选项、持久任务及外部 MCP 同步调整。
3. 后端在真实项目授权后的同一事务内检查 expectedGeneration、冻结状态和相应内容条件，再写数据、修订、映射及回执。缺失/过期 generation 直接拒绝；服务端不能在 `commitArtifact` 内获取最新值替旧请求补齐。
4. 既有无 generation 的持久任务先保留完整备份并标为需人工处理/失效，不能自动迁移为新 generation 再发送。现有本地恢复和 rejected replacement 流程若创建替代请求，也必须保留原会话代际及显式确认边界，不能绕过项目恢复屏障。
5. 当前项目执行前检查脏标签、正在保存、Outbox、冲突及 recoveryRequired；未处理就阻断，使用现有保存/同步/导出功能处理。确认干净后冻结 VFS 保存、配置写入、领域插件直写及 Agent 工具新写任务。
6. 恢复/导入成功后重建 workspace、VFS、DraftLink 和会话基线，失效旧任务；不能只调用 `workspace.refreshRemote` 或刷新文件树解除冻结。其他旧标签页由后端拒绝旧 generation。
7. 客户端发起项目操作前持久保存幂等键；超时/断网保持冻结并按原键/operationId 查询。读取和备份导出仍允许；确认成功后重载，确认未落库或已完整回滚才解除冻结。不得把 unknown 当未提交并换 ID 重试。

S08-A 前端已落盘并定向验证：Workspace snapshot/changes/commit/reconcile 读取 `generation/projectRevision` 原生字符串；创建 commit/reconcile 时冻结 `expectedGeneration`，Outbox payload 与元数据同存原值。缺少原证据、代数改变和机器写门禁拒绝不会走网络自动重试；不确定发送与回执仍保留原身份/载荷。旧 preparing 队列在核实 generation 前不会删掉或激活，也不再自动删除旧 generated DB 缓存请求。

已打开编辑器见新代数保持阻断。仅无待同步和冲突内容的冷启动可替换缓存代数；核心 `applyRemoteMetadataSnapshot` 的 `projectVersion/replaceGeneration` 在同一真实 IndexedDB 事务检查旧锚点、队列、冲突、文件状态，替换目录与较低 Workspace revision、失效 tracked 正文并保存新锚点。事务内出现本地工作或代数竞争时完整拒绝。

证据是新增 `workspace-project-generation.test.ts`、`workspace-sync-outbox.test.ts` 和 `indexeddb-generation.test.ts`，以及现有目录修复/排序/保存竞争/未知回执测试；3 包 typecheck、files 修复窗口与插件边界验证已通过。具体测试数/命令见当前会话进度记录。本段记录 S08-A 当时结果；普通领域、共享资源、MCP 和真实 replacement 的后续接线见第 8 节，完整 S08 与真实 TestDB 验收仍未完成。

## 5. 旧 Git / Version / Exchange 的替换与复用

### 5.1 已定位合同及处理决定

本节旧路由仅用于定位待替换代码，不构成新方案约束。依据用户确认，两控制器的旧公开接口可以整组替换或删除；不保留路由 alias、旧请求 DTO、旧包兼容分支或上线兼容迁移步骤。内部工具代码符合新目标且修改成本合适时复用，否则随调用方一起重构或移除。

| 旧入口/实现 | 证据 | 处理及后续步骤 |
| --- | --- | --- |
| 单对象 Git HTTP | `GitVersionController.java:32,44,55,68,88`：`GET /app/git/{history,content,diff}`，`POST /app/git/{rollback,commit}`；`GitVersionServiceImpl.java:39,63,74,96,102` | 旧公开接口整组替换或删除；实现主方案的项目限定 commit/detail/diff、全量保存/恢复，不保留旧单对象写入口。历史读取、archive codec、GitRepo 等内部能力适当修改后可复用，不符合目标则连同内部调用与旧测试一起移除。 |
| 草稿版本/正式版本 | `ApplicationVersionController.java:44,64,84`：`POST /app/version/draft/{applicationId}`、`POST .../published/{applicationId}`、`GET .../list/{applicationId}` | 全量 Git 开发保存与正式 tag 发布分开；正式版本记录只指向冻结正式 commit。CURRENT 开发导出不再创建草稿应用版本。公开 PO 请求改为白名单 DTO。 |
| sync/pull | 同类 `:101,116`：`POST .../sync/{applicationId}`、`POST .../pull/{applicationId}` | 仅重试既定 operation 的补同步；取消直接 pull 当在线数据库恢复的公共入口，改 restore plan/apply。 |
| 草稿/运行导入 | 同类 `:135,152`：`POST .../import/draft/{applicationId}/{versionId}`、`POST .../import/published/{applicationId}/{versionId}` | 统一完整包校验、ALL/SELECTED 预检和显式追加/所选更新；取消运行导入通道，不能自动发布或物理 DDL。保留同来源同目标映射与相同内容复用。 |
| 下载/上传/删除版本 | 同类 `:168,188,206`：`GET .../download/{versionId}`、`POST .../upload/{applicationId}`、`DELETE .../{versionId}` | 旧接口直接替换或删除；下载用授权 ZIP 流，上传用 multipart 及存储归属校验；正式版本记录/远端 tag 按新合同处理。不为未投入使用的旧版本合同增加兼容转换或备份迁移步骤。 |
| Exchange 内部能力 | `application/service/ExchangeManager.java`、`impl/ExchangeManagerImpl.java`；旧 `ApplicationVersionManagerImpl.java:62,243,255,258,269,273,282,286,521,525,535,798,820,886` 的代码依赖 | 这些是旧版本实现的内部依赖，随全量/所选采集和导入共同核心一起重构或移除，不构成上线兼容障碍。适合新 DTO/来源映射的领域能力可以修改后复用；移除全 ApplicationInfo 覆盖、运行发布和文件库/附件版本通道，保留活动运行文件服务与实际用户数据。 |

静态检索范围为 `locode-www/apps`、`packages`、`skills`、`vendor/claude-lib/packages/locode-mcp`，检索 `/app/git`、`/app/version`、`/app/exchange`、`GitVersion`、`ApplicationVersion`，未定位旧 HTTP 调用；用户关于未投入使用且没有其他调用的确认作为处理依据，不再将未知外部调用列为删除旧接口的前置条件。替换时一并重构或移除旧内部服务调用、测试和文档引用，使当前代码可构建、新目标可验证；不增加旧合同兼容层。第 2 至 4 节的活动领域/Workspace/MCP 写入口及保存保护继续按真实用途保留和改造。

### 5.2 GitLab/OAuth 的真实用途

| 接线 | 当前证据 | 处理 |
| --- | --- | --- |
| 隐藏插件注册 | `packages/editor-plugins/gitlab-sync/src/plugin.tsx:14,38` order=1000、hidden=true；`apps/preview/src/preview-plugin-registry.tsx:500,773` 工厂及注册；`hooks/usePreviewPlugins.tsx:302` adapter 创建 | 隐藏不等于未加载。在线 Locode 的 VFS 文件 push/pull 接线在 S12/S15 替换，不能再暴露绕过完整项目预检的入口。 |
| 独立 OAuth 客户端及欢迎页 | `gitlab-client.ts:100,125` 使用 `/api/gitlab` 代理/OAuth；`WelcomeScreen.tsx:46,572,648,665` 登录、工程选择、认证通知；`App.tsx:3874,3882` 实际渲染并传 service；`services/gitlab/previewGitLabService.ts:53,67`；`usePreviewProjectState.ts:147` | 保留已定位独立 OAuth 工程登录/选择用途。若拆出公共客户端，更新欢迎页、服务、hook、测试及导出，不能只删除 plugin 包使 import 悬空；不把 OAuth browser GitLab projectId 自动当作 ApplicationInfo Git 配置。代理运行可用性尚未实测。 |
| 旧 VFS 同步行为 | `GitLabSyncPanel.tsx:523,558` push/pull；`:567–600` 遍历远端写入/删除本地 VFS；adapter `:20,21` 读浏览器 gitlabProjectId/branch，`:39` 只导出 object，`:53` JSON.parse，`:42,96,110` 捕获失败 | 与服务端 1 至 4 全量采集/恢复不同；字符串 Markdown/源码、类型和 DB 内容完整性不足。不能复用 pull 作为全项目恢复。样式可以参考主题变量，数据路径替换为新后端计划合同。 |
| 旧独立工程组件 | `apps/preview/src/ProjectListPage.tsx:41,47,236` 有代理与登录代码 | 定向 TSX 搜索只定位组件定义，未定位它的渲染引用；不要标为当前活动欢迎页，也不要据此误删已确认活动的 WelcomeScreen OAuth。删除该组件前按实际路由/动态装配复核。 |

新入口在 Issues 下、项目组员上：`issues/src/plugin.tsx:39` order90，IM 插件提供项目组员（`im/src/plugin.tsx`），新 `version-release` order95。复用工作台注册和主题；三个页面为 Git 保存/恢复、正式版本、功能复用。Git 配置只保留一个表单，其他页面链接它。`app-settings/README.md:9` 提到“版本”等设置 UI，但当前设置实现没有旧版本页，不能记录“清理旧版本页面”作为已查到事实。

## 6. 文档、README、Skill 与测试更新清单

本步骤只列迁移清单，不提前把目标行为写成这些旧文档已实现；实际合同替换时同步更新。

| 文件/范围 | 必须同步的内容 | 对应步骤 |
| --- | --- | --- |
| `document/platform/Description/file-and-permission-organization.md` 第 5 节 `:87–97` | 根包结构改为本期 `.locode` 合同；Git FULL 与交换 ALL/SELECTED 分开；墓碑、附件、运行导入、旧单对象回滚入口、archiveSources 存储与新来源身份合同的变化；保留其他在线目录/权限不变式 | S04/S06/S08/S11 |
| `document/platform/process/workspace-organization/workspace-archive-format.md` `:7–30,53–70` | 从现有实现状态迁到本期 manifest/index、补充对象、typed key、依赖闭包、固定 commit、主键/来源映射与保留目标对象合同；删除运行导入和附件通道的现行承诺；历史验收记录标清当时基线 | S04/S06/S10/S11 |
| `document/shenbi/Description/prompt/git-file-struct.md` | 旧 module 目录、全应用实体、附件及“导入表并发布”内容退出活动合同，引用本期权威文件格式；不维护另一个手写版本布局 | S04/S15 |
| `document/platform/process/framework-improvement/用Git进行版本控制.md` | 历史需求保留记录，标明旧 apps/ai-api 路径和旧方案不再作为现行接线依据，链接本期方案/验证结果 | S15 |
| `locode-www/packages/editor-plugins/app-settings/README.md:9,24` | 修正并不存在的版本页；更新 appSetUp 运行字段 ownership、Git 专用 DTO 及单一表单入口，不再承诺回写整个 gitConfig | S02/S12 |
| `locode-www/packages/editor-plugins/api/README.md`、公共类型 | 增加项目写条件/冻结及重初始化能力合同，规定 session/stage 原 generation 与失败恢复；保持插件边界 | S08/S12 |
| `locode-www/packages/editor-core/README.md:83–95,121,156–174`；`apps/locode-shell/src/locode/README.workspace-sync-conflicts.md` | 在既有保存 CAS、备份、未知回执和冲突合同上补 generation，不把文档生成展示字段混为项目代际；说明无标记旧队列的备份/失效和当前项目重载 | S08/S14 |
| `locode-www/apps/locode-shell/src/locode/resource-publication.md` | 单资源发布仍保留；增加项目条件，区分单资源发布与应用正式 tag，保留摘要与超时核对要求 | S08/S09/S13 |
| 新 `packages/editor-plugins/version-release/README.md`（实施时创建）及 preview 插件说明 | 入口 order95、唯一 Git 设置表单、三个工作台页面、HTTP Token、全量恢复/部分交换边界、冻结/未知结果行为 | S12–S14 |
| `locode-www/skills/locode/SKILL.md` 与 `references/artifact-identity.md`、`locode-api`、`locode-page`、`locode-react-page`、`locode-flow`、`locode-ontology`、`locode-db`、`locode-menu` 的实际保存/发布/冲突参考 | 按涉及的活动合同更新原 generation、保留请求、人工处理失效 stage、模块/资源绑定语义；不把 Git/tag/ZIP 操作塞入每个领域 Skill，不为浏览器与 MCP 维护两份内容 | S08/S11/S15 |
| `locode-www/vendor/claude-lib/packages/locode-mcp` 的 tool definitions、handlers/runtimeTools、stage/receipt/persistence 测试；生成 Skills 的实际源包 | 协议和工具代码同步升级，产物由既有生成/安装流程更新；`vendor/claude-lib/skills/locode/SKILL.md` 是否为活动发布源须按治理文档复核，不能手工复制兼容资源 | S08/S15 |
| 现有 Java GitVersion/ApplicationVersion/WorkspaceArchive/WorkspaceSync/资源授权测试、前端 Outbox/恢复/配置/权限/工具测试 | 旧公开合同测试随接口替换或删除，不要求新实现继续满足旧合同；同步清理文档/Skill 中旧引用。适合新目标的来源映射、正文转换、真实授权和回滚测试调整后复用；活动 Workspace/领域/工具测试保留，补缺失/过期 generation、旧持久请求、直接域写入、批量跨项目对象拒绝 | 各实现步骤 |

设置包 `package.json:11–12` 只有 build/type-check，没有 `test` script；配置测试应在实际宿主现有测试或实施时新增的有效测试入口执行，不能列不存在的包 test 命令。根 Maven 默认跳过测试的配置要在实际测试命令中明确关闭；`-DskipTests` 打包不作为测试通过证据。

## 7. 迁移顺序与交接阻断

1. S02 先建立专用 Git 配置 DTO、脱敏普通输出、运行字段数据迁移和唯一表单；旧设置全字段 gitConfig 回写一并移除。
2. S03/S04 固定真实全量/所选采集、正式来源、包合同和目录索引，保留有效转换器；S06/S07 固定来源映射/资源绑定/选中更新与保护规则。
3. S08 在后端所有上表项目写入口及 Manager 写事务、前端 session/Outbox/直写表单/工具 stage 同批接 generation；缺失条件不得通过自动补新 generation 绕过。项目操作实现复用共同事务核心。
4. S09–S11 建立 tag 发布、无 Git 的 CURRENT 交换、固定 commit 的 RELEASE 交换及追加导入；两控制器旧公开 API 直接整组替换或删除，内部依赖按新目标重构/复用/移除，同批清理旧文档和测试引用。保留活动领域行为与实际用户数据，不为未使用旧接口增加兼容步骤。
5. S12–S14 接入新工作台和完整冻结/结果核对/重载；移除在线 Locode 旧 VFS GitLab 文件同步接线，保留实际 OAuth 工程用途。S15 按真实构建/运行检索收尾清理，不留旧写入口兜底。

进入实际恢复/导入验收前的阻断项：仍有任一项目直写缺失 generation；旧 Outbox/stage 被重新贴新 generation；配置表单可覆盖 Git 秘密字段；内部 commitArtifact 可接受未受门禁保护的外部旧请求；项目未知操作解除冻结；共享表/资源冲突被视为项目独占；旧 GitLab pull 仍能作为在线恢复替代入口。上述是后续实施验收条件，不表示 S01 静态审计已实现这些保护。

实施对应直写接线时按当前源码核对路由，例如 `admin-command-bindings.ts:1045` 的 `/res/table/updateFromSql` 对应 `TableDesignController.java:214`；不能根据旧 README 猜路由或新增兼容 alias。此处不修改实现，实际可用性由对应测试确认。

本文件的 S01 交付表示完成定向调用盘点与接入清单，明确旧版本/Git 接口直接替换决定；它本身不是 generation 实现或实际运行验收。后续实现证据见第 8 节与当前进度。其他领域/Workspace/MCP 调用继续以源码和实际运行证据为准，不能将旧版本/Git 接口未使用的事实扩大到这些入口。

## 8. 2026-10-02 当前实际接线

单项目设计写使用初次读取或编辑任务创建时的 `X-Project-Generation`。已接 Workspace、页面/API/流程/文档、设置、模块/流程上下文、scope、i18n、资源绑定与本体六个实际写路由。Controller 先以 NOT_SUPPORTED 定位真实原键，再在 App 行锁与平台事务内重核归属；不以 body.applicationId 代替证明。

共享 Role/RolePower 和 table/meta 写请求使用唯一 `X-Project-Generations`，值为 JSON 对象 `{applicationId: canonicalDecimalString}`，缺失、number、溢出或真实影响项目集合改变均拒绝。角色基线读取为 `/sys/power/role/{roleCode}/writeState`、`/sys/power/application/{applicationId}/writeState`；资源基线读取为 `/res/service/{serviceId}/write-state`。基线在读取时冻结，写入和重试不查询新代数。租户角色锁真实租户 App 集合，实际计数依据原生权限和 typed Flow、本体角色引用；UserRole 仍为运行配置。

表/列/关系保存、回退、发布及元数据同步按真实旧、新服务及 relation 端点定位，App 排序锁后再锁资源服务、表和关系。资源关联建立/移除也锁同一服务行；仅实际变化服务所关联的 App 计数。`updateViewSql`、`updateFromSql` 只解析内存 PO，不执行 DAO 写；表发布预览已移除状态自愈写入。正常物理发布仍有数据库外部副作用，恢复/导入不调用它。

前端 shell/native database client 与 MCP 都冻结原 App map；replacement 后新宿主更换 client，旧异步任务仍保留旧 client/map。真实 `withProjectReplacement` 已接干净编辑器、outbox/conflict 保护及 IndexedDB CAS；未知结果保留原操作身份并冻结。工作台已接更新确认后的重新预检，使用原 revision/generation。MCP 最终 627 项中 626 通过、1 既有跳过；前端与 Java 定向验证及未部署边界见[当前进度](../process/project-version-and-release-progress.md)。

FULL RESTORE 已接固定历史 SHA 计划、源/保护双包先持久、实际原键事务与同事务准确结果树冻结、DB_APPLIED 后前向 Git、原操作阶段重试及公开路由。大树使用原操作 checkpoint 的不可变原生 UTF-8 tree，普通日志字段继续受大小限制；重试不重新 Apply、不回采后来编辑。恢复 UI 复用真实 clean workspace replacement，Git 待补与未知回执分别保留原操作。相关 Java/前端测试与尚未部署边界见当前进度，不能据此宣称一期实际验收完成。
