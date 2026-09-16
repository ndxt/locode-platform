# 文件组织方式重构方案审核

> 2026-09-12 修订：取消本文早期方案中的固定“未归类/未分类”目录及孤儿扫描。所有设计文件创建时必须登记 workspace 节点；开发库存量通过 SQL 修复。回收站继续保留，展示 is_deleted='T' 的文档、页面、接口和流程。离线包只采用新格式，不保留旧版本兼容。详见 [反省与修正](workspace-refactor-retrospective.md)。

> 审核日期：2026-09-11。
> 基线：当前 `codex/refactor-project-structure` 分支代码、[总体架构](../../Description/architecture.md)及[最新重构方案](./workspace-file-organization-refactor-plan.md)。
> 状态：方案审核意见，尚未实施。以下建议不替代用户已确认的需求，也不表示已获得实施授权。
> 最新前提：用户已明确项目尚未正式上线，后续不再创建 `_files`、`_flow`；开发库直接用 SQL 修复，不要求兼容旧客户端、旧接口或旧离线包。本记录和主方案已据此收敛。

## 1. 结论

总体合理，建议保留当前方向。workspace 负责目录；对象 ID 负责稳定身份；模块保留业务类别、接口权限编排和既有流程上下文；角色授权明确区分菜单与 API。这能解除文件移动与业务模块之间的耦合。

`F_ROLE_POWER` 只增加 `POWER_TYPE`、复用 `OPT_API_ID` 和原复合主键，在用户已明确的 UUID 全局唯一约定下可以成立。不需要再增加 MODULE_ID 列、修改主键结构或增加跨类型 ID 冲突处理。应通过类型明确的服务方法和目标归属校验保持可读性。

保留通用模块、取消文档/页面模块必填、API 直接维护所属模块、流程保持原语义，也比新增 `moduleConfig.apiRefs` 更容易维持一致性。以下六项中，R2 已按用户补充简化为开发库 SQL 清理；其余是新模型本身的行为与一致性要求，无需引入旧版兼容层。

## 2. 需要补齐的六项

### R1：API 的 moduleId 已有运行时用途，不能承诺修改归属只影响权限页

**代码事实：**

- `TaskManagerOperation.handleCreateRelegate` 在没有显式节点参数 moduleId 时，将当前 API 的 moduleId 写入新建委托记录。
- `SaveFileOperation` 将当前 API 的 moduleId 写入文件记录。
- `RunOptApiImpl`、`LogWriteOperation`、`NotificationOperation` 将其用于日志、通知的模块归属。

**影响：** 仅将 API moduleId 定义为权限页分组还不完整。新系统中修改 API 草稿并发布，仍会改变后续执行产生的部分记录。这里确认的是委托记录默认模块会变化，不推断所有委托鉴权都会因此变化。主方案已删除“只改变权限页分组”的过强表述。

**建议：**

1. 将“文件位置”“API 业务类别”“流程业务范围”分别表述清楚。API 业务类别可以继续用于日志、通知归类，并明确随发布版本生效，历史记录不回写。
2. 对会影响业务范围的节点优先使用显式参数或实际流程上下文，不让权限页上的接口归类成为隐含业务参数。现有委托节点已经有 moduleId 参数，可先使用现有能力。
3. 开发库已有节点可直接修正参数与归属，不做旧行为兼容。新建节点的业务范围应有明确来源，不能无意依赖权限分组。
4. 将这些运行节点加入关键文件范围；在实施前确定哪些归属随 API 改变、哪些使用独立业务参数。

**验收：** 对含委托、文件保存、日志节点的 API，在改变归属前后分别执行草稿/发布版本，核对新增记录的模块值和预期行为；文件路径、API ID、A 授权和数据范围保持不变。

### R2：清理内部模块后，维持每个应用唯一通用模块

**重构前代码事实：** `ModuleInfoDao.getCommonModule` 只按 applicationId、moduleType=C 查找；但 shell 的 `ensureLocodeInternalModules` 创建 `_files`、`_flow` 时也使用 C。`ApplicationManagerImpl.createDefaultModules` 创建的真正通用模块同样是 C。

**处理结论：** 此项不再需要兼容设计。按用户最新前提，开发库修复引用后删除 `_files`、`_flow`，其他误用 C 的记录按实际用途整理；之后保证每个应用仅一个 C，通用模块 ID 固定为 `applicationId + "_common"`；`getCommonModule` 按该主键查询并校验所属应用和 C 类型。删除同时检查固定 ID 和 C 类型，普通模块不得占用固定 ID。

不增加 commonModuleId 配置指针、历史别名或查找兜底。后端、shell、MCP、Agent 的创建/保存入口全部停止补建内部模块；正常模块管理也要维持 C 的唯一性。

**SQL 修复范围：** 文档/页面对应 moduleId 可以置空；API 改到通用或实际业务模块；`_flow` 中流程及变量、角色、机构、阶段按明确映射转到真实业务模块，必要测试运行引用一起整理，再删除内部模块。保持流程按业务模块组织的语义，无需保持旧内部模块 ID。

**验收：** 数据库中已无 `_files`、`_flow`，每个应用只有一个规范 C；人工、Agent、REST、流程公共定义查询及导入使用同一通用模块，操作后也不会重新创建内部模块。

### R3：workspace 作为普通文档存储时，需要封住全文覆盖入口

**代码事实：** `ApplicationDocumentController.updateDocument` 可以按 docId 或旧元组保存正文；`ApplicationDocumentManagerImpl.updateDocumentByDocId` 直接更新内容。这里没有 workspace revision 校验。相对地，`WorkspaceSyncManagerImpl.updateFileTree` 会拒绝对已启用 V2 的工作区使用旧树更新接口。

**影响：** 即使不兼容旧客户端，新版仍保留普通文档更新入口时，也不能允许它任意覆盖 workspace，丢失目录、同步状态和回执。主方案第 5.4 节已补充“workspace 自身的写入口”保护；废弃接口直接删除，保留入口统一更新。

**建议：**

- 按数据库中实际文档类型识别系统单例，不能只信任请求中的 docType。
- workspace 的树和同步状态由专门服务维护。普通文档 POST/PUT/DELETE 应拒绝这些变更，或转交带预期版本的专门命令；确需更新其他工作区设置时只合并允许的字段。
- 新格式导入使用受控入口，并重建目标环境同步状态；不能把源环境回执直接写回。开发库一次性 SQL 整理不作为正常运行接口。

**验收：** 客户端甲提交目录移动后，客户端乙用过期全文向文档接口 PUT，必须被拒绝或得到明确冲突；revision、目录、tombstone 和回执均不能倒退。

### R4：权限查询要按用途拆分，应用清理与统一权限页不能统一限制为 A

**代码事实：** `RolePowerDao.listRolePowersByRoleAndApplication` 目前仅通过草稿/发布 API 查找应用权限；`deleteRolePowersByApp` 只通过已发布 API 删除权限。M 改存 moduleId 后，这两条 API 关联路径都无法覆盖 M。

**影响：** 如果把“应用权限清理”和通用角色方法也统一补 A 条件，会导致统一授权页漏菜单或删除应用后残留菜单授权。主方案第 6.1 节已按用途区分；此项与旧版兼容无关。

**建议契约：**

| 操作 | 应处理的目标 |
| --- | --- |
| API 执行、API 数据范围和工具发现 | 只查询 A，并按 API 校验所属应用 |
| 菜单查询 | 只查询 M，并按 ModuleInfo 校验所属应用 |
| 统一角色授权页及其快照 | A 与 M 分别查目标归属后合并 |
| 删除角色 | 删除该角色全部 A/M 授权 |
| 删除应用 | 清理该应用草稿/发布 API 的 A，以及该应用模块的 M；在目标记录删除前获得完整目标集合 |
| 彻底删除 API / 模块 | 分别清理目标 A / M，并更新相关权限缓存 |

不需要扩大 UUID 冲突校验；这里的问题是查询和清理覆盖范围。仅发布、仅草稿、回收对象以及内置角色也要按同一契约处理。

**验收：** 同时包含 A/M、仅草稿 API 和内置角色授权的应用，保存统一权限后两类授权完整；删除应用或角色后无残留，其他应用授权不受影响。

### R5：回收、恢复和发布之间的行为需要写成明确状态转换

**代码事实：** 页面和 API 的 `moveToRecycleBin` 当前都会同时标记草稿与发布记录；API 方法还会重建路由。另一方面，`PageDefineDao.getPcPageDefJson/getAppPageDefJson` 按 pageId 读取正文时没有过滤 IS_DELETED。因此不能仅凭回收标记就认定所有运行读取已停止。

**影响：** “文件保存与草稿提交”“删除文件进入回收站”并未回答删除已发布对象是否立即影响运行。文档也加入统一回收站后，这个差异会更明显。

**建议：** 本轮明确约定回收已发布对象是否禁止新访问，恢复是否重新启用旧发布版本，并在运行读取与路由上贯彻；不要只改列表显示。若沿用当前同时标记草稿/发布的方式，应补齐删除状态校验。运行中的流程实例按既有版本和生命周期约束单独处理，不用文件回收直接删除实例。

授权生命周期也应明确：建议回收期间保留授权以便恢复，彻底删除才清理对应授权；恢复保持对象 ID，不通过重建对象实现。菜单 pageCode、页面/API/流程间引用应给出失效提示或阻止有依赖的彻底删除，不能无声悬空。

**验收：** 已发布页面/API 的回收、按 ID 读取/调用、恢复和彻底删除形成完整用例；目录回收与对象状态一致；恢复不会获得新授权，也不会丢掉既有授权。

### R6：跨应用“再次导入”还需要稳定的来源身份

**代码事实：** `PageDraftDao.findSimilarPage` 优先按 SOURCE_ID 匹配，兜底按 moduleId + pageName 查找；`ExchangeManagerImpl.fetchPageDraftId` 再根据原 ID 所属应用决定是否生成新 ID。已有 SOURCE_ID 可继续用于新格式导入；不再保留 moduleId + 名称的旧兜底匹配。

**影响：** 单次 doc/page/api/flow ID 映射不足以定义下次跨应用导入的目标。没有来源身份时，重新导入修改后的同一文档可能生成第二份；按同名匹配又可能错误合并不同文件。这是新版导入的正常使用场景。

**建议：** 保留并验证已有 SOURCE_ID；为缺少该能力的普通文档建立可持续使用的来源对象到目标对象映射，优先利用交换元数据/既有配置，不急于新增一套表。将“作为新副本导入”和“更新已导入对象”明确区分。名称、路径和页面 moduleId 不承担身份；新格式要求完整身份，不实现旧包读取兼容。

**验收：** A 应用导入 B 后，在 A 修改内容并移动文件，再导入 B，更新原目标且不增加重复对象；同名不同目录保持两个对象；同应用导入保持 ID；删除对象不会被普通更新无意恢复。

## 3. 已经覆盖，但应保留为验收约定的事项

以下并非本次新发现的遗漏，现有方案已有处理方向，应避免执行时弱化：

- 菜单按显式 M 授权；旧开发角色需要的菜单可用 SQL 或新权限页配置，不要求保持旧 API 推导出的隐式可见性。
- M 控制菜单可见，A 控制接口调用。隐藏菜单不等于禁止通过其他页面、流程或入口调用 API；若需要额外的页面访问权限，应另立明确规则，不能重新依赖页面 MODULE_ID 或文件目录。
- 草稿与发布 API 的模块可以暂时不同。权限页若按草稿分组，应清楚表达待发布归属；运行使用当前发布记录。修改归属不自动转移或增删 A 授权。
- 取消默认应用入口后，仍需验收首页选择、无菜单空状态、菜单引用已删除页面等运行入口行为。
- 文档/页面旧 MODULE_ID 无需全量清空；存量 docId 不重算；资源解绑不能因取消模块判定而扩大删除范围。
- 配置根路径、无 workspace 对象进入未归类、工作流本模块与通用模块组合、Agent 保存与目录原子提交，均维持原方向。旧离线包兼容已移除。

文档的 creator/createTime 还应注明历史回填策略：有可靠来源则回填，没有则保留未知或明确标记迁移来源，不把 lastUpdateTime 无条件当成真实创建时间。新建时由服务端设置，修改/恢复不覆盖。

## 4. 对执行计划的调整建议

保留原 P0–P7 分步执行，无需推倒重来：

| 阶段 | 建议补充 |
| --- | --- |
| P0 | 确定 API moduleId 运行语义、内部模块 SQL 修复映射、回收/恢复与重复导入契约 |
| P1–P2 | A/M 查询、统一授权、应用/角色清理形成闭环；验证 API 归属变更的实际运行结果 |
| P3–P4 | 系统单例写入保护、删除状态读取校验、普通文档身份；删除内部模块创建及旧路由/同步降级 |
| P5 | Agent 使用同一通用模块解析和 workspace 写入契约；不重新生成内部存储模块 |
| P6 | 增加同一来源的多次导入、同名文件、改名移动后的来源匹配用例 |
| P7 | 开发库执行一次性 SQL，整理流程上下文并删除内部模块，更新全部客户端、重建开发缓存；完成回归与平台开发说明 |

主方案已按最新前提移除旧客户端、旧文档路由、旧离线包、旧缓存迁移和生产灰度回退等兼容工作；不再为旧内部模块增加配置指针或保留运行时分支。

本轮新增审核记录并修订主方案，未改业务代码或数据库。核查方式为代码与方案静态对照，未连接业务数据库、执行 SQL 或运行实现测试；数据修复脚本在方案确认后依据实际开发库编写。

## 5. 代码定位

下列链接相对仓库文件，实施时以符号定位为准：

- [API 委托默认模块](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/TaskManagerOperation.java)：`handleCreateRelegate`。
- [API 文件归属](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/SaveFileOperation.java)：`fileInfo.setModuleId`。
- [通用模块查询](../../../../locode-platform-core/src/main/java/net/locode/platform/application/dao/ModuleInfoDao.java)：`getCommonModule`。
- [内部模块创建](../../../../locode-www/apps/locode-shell/src/locode/application.ts)：`ensureLocodeInternalModules`。
- [通用文档写入口](../../../../locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationDocumentController.java)：`updateDocument`。
- [文档内容保存](../../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationDocumentManagerImpl.java)：`updateDocumentByDocId`。
- [工作区版本保护](../../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java)：`commit`、`updateFileTree`。
- [权限查询与清理](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/dao/RolePowerDao.java)：`listRolePowersByRoleAndApplication`、`deleteRolePowersByApp`。
- [页面回收](../../../../locode-platform-core/src/main/java/net/locode/platform/page/service/impl/PageDefineManagerImpl.java)：`moveToRecycleBin`、`recoverFromRecycleBin`。
- [发布页面读取](../../../../locode-platform-core/src/main/java/net/locode/platform/page/dao/PageDefineDao.java)：`getPcPageDefJson`、`getAppPageDefJson`。
- [接口回收与路由更新](../../../../locode-platform-core/src/main/java/net/locode/platform/dde/service/impl/OptApiInfoManagerImpl.java)：`moveToRecycleBin`、`deleteFromRecycleBin`。
- [页面导入匹配](../../../../locode-platform-core/src/main/java/net/locode/platform/page/dao/PageDraftDao.java)：`findSimilarPage`。
- [对象导入 ID 处理](../../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ExchangeManagerImpl.java)：`fetchPageDraftId`、`importPageDraft`。
