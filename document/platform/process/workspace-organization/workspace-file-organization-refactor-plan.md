# Workspace 文件组织与业务类别权限重构方案及执行计划

> 2026-09-12 修订：取消本文早期方案中的固定“未归类/未分类”目录及孤儿扫描。所有设计文件创建时必须登记 workspace 节点；开发库存量通过 SQL 修复。回收站继续保留，展示 is_deleted='T' 的文档、页面、接口和流程。离线包只采用新格式，不保留旧版本兼容。详见 [反省与修正](workspace-refactor-retrospective.md)。

> 状态：实施中。用户已确认方案并授权开发及开发库修复；当前完成情况以 [执行进度](workspace-file-organization-progress.md) 为准。
> 最终逐项对照、实现偏差及合并前剩余验收见 [交付核对](workspace-file-organization-final-audit.md)。
>
> 日期：2026-09-11。代码基线：`codex/refactor-project-structure`，起点为 `master` / `origin/master` 的 `b535113a9`。
>
> 下文保留最初方案的分析与阶段划分；涉及未归类和旧模块兼容的早期描述已由顶部修订及执行进度替代。
>
> 已确认修正：F_ROLE_POWER 只新增 POWER_TYPE；M 类型的 OPT_API_ID 存 MODULE_ID，保留原主键，不增加 MODULE_ID 或 POWER_ID 字段。
>
> 身份约定：API ID 与模块 ID 均使用全局唯一 UUID，本方案不引入两类 ID 碰撞的检查或处理流程。
>
> 最新范围修正：新项目不创建应用入口模块，保留通用模块；文档/页面的 MODULE_ID 取消必填且不承担组织语义；API 以自身 MODULE_ID 组织权限页面，不增加 moduleConfig.apiRefs；工作流保留原有模块上下文语义。
>
> 审核后补充：项目尚未正式上线，不要求兼容旧客户端、旧接口或旧离线包。后续完全停止创建 `_files`、`_flow` 内部模块；开发库现有数据用一次性 SQL 修复并清理，不为旧数据保留运行时兼容分支。涉及 JSON 目录内容时使用数据库 JSON 能力或一次性数据整理脚本，不把迁移逻辑留在正常请求路径。
>
> 目录按本次要求使用 `document/ai-prompt/workspace-organization/`；仓库已有的拼写不同的 `reconsitution/` 保持原样，不在本次整理中移动。

## 1. 目标与总体建议

以应用级 `F_APPLICATION_DOCUMENT` 中的 `docType=workspace` 文档作为项目文件组织的唯一事实来源。页面、接口、流程和普通设计文档仍存储在各自的业务表中，workspace 保存目录、文件名、排序和对象引用，不重复存储业务正文。

`F_MODULE_INFO` 在产品语义上承担“业务类别/模块”，继续承载类别层级、菜单入口、显示顺序、接口权限分组，以及工作流变量、角色、机构和阶段的上下文组织。保留现有表名、类名和 `moduleId` 字段名。文档和页面不再依赖模块；接口和流程保留各自明确的模块用途，所有对象的文件位置均由 workspace 决定。

建议分成三个交付链路，按第 10 节顺序推进：

1. 权限模型与迁移：显式区分模块权限 `M` 和接口权限 `A`，清除菜单占位 API。
2. 文件组织与生命周期：扩展已有 workspace 同步协议，补齐文档、未归类、回收站，解除文档和页面的模块依赖。
3. 所有写入和交换入口：人工编辑、Agent、保留的对象接口、离线导入导出、Git 版本功能遵守同一组织规则；废弃入口直接删除并更新调用者。

这不是只调整文件面板显示的改动。核心验收标准是：同一应用在编辑器、Agent 文件查询和离线导出中具有相同的逻辑目录；移动文件不改变权限，调整业务类别不移动文件。

## 2. 已确认的现状与差距

已阅读 `document/platform/architecture.md`，并对照当前实现检查下列事实。架构文档用于了解全貌，具体差距以当前代码为准。

| 现状 | 代码入口或符号 | 本次必须处理的差距 |
| --- | --- | --- |
| 应用级 workspace 文档已存在，内容为 `{fileTree, workspaceSync}` | `WorkspaceSyncManagerImpl.lockWorkspace` | 沿用现有持久化位置，不再建立第二套目录树 |
| V2 已支持事务、行锁、revision、节点/内容版本、操作回执和冲突检测 | `WorkspaceSyncManagerImpl.commit`、`workspace-sync-protocol.ts` | 扩展现有协议；明确协议版本与文件清单版本是两回事 |
| 远端共享文件只支持 `page/mobile/react-page/api/flow` | `validateFileType`、`synced-vfs.ts` 的 `SharedFileTreeFileType` | 普通 Markdown、ER 文档还未统一接入 workspace |
| 页面/API 写入强制设置 `{appId}_files`，流程强制设置 `{appId}_flow` | `WorkspaceSyncManagerImpl.applyDraftOperation` | 保存不能覆盖用户选择的业务类别 |
| shell 与 MCP 都会自动补建内部文件/流程模块 | `application.ts`、`artifactService.ts.ensureInternalModules` | 只删除后端默认模块创建代码并不能消除模块依赖 |
| 新应用创建“应用入口”和“通用模块” | `ApplicationManagerImpl.createDefaultModules` | 仅停止创建应用入口模块，保留通用模块及现有流程公共定义机制 |
| 删除模块会物理删除其设计文档 | `ModuleManagerImpl.deleteModule`、`ApplicationDocumentDao.deleteDocumentsByModule` | 类别删除必须与文件删除解耦 |
| 权限主键为 `(ROLE_CODE, OPT_API_ID)`，目标 ID 不允许为空 | `RolePower`、`document/createTables.sql` | 保留主键；按 POWER_TYPE 将 OPT_API_ID 分别解释为 API ID 或模块 ID |
| 菜单权限 API 通常为 `${moduleId}show`，有多种内部标志 | `MenuManagementView.tsx`、MCP `menuService.ts` | 迁移须核验特征和真实引用，不能只按 ID 后缀删除 |
| 用户模块由任一关联 API 的角色权限推导 | `ModuleInfoDao.listUserOptModules` | 改成显式 `M` 权限后，部分历史菜单可见性可能改变 |
| 角色页的菜单与接口数据权限分成两个页签；API 清单从本地文件系统读取 | `RoleManagementView.tsx`、`api-resource-files.ts` | 合并权限编辑；后端提供完整应用 API 清单，不能漏掉未归类或未加载的 API |
| 文档无逻辑删除字段，按应用/模块/类型/初始名称生成确定性 docId | `ApplicationDocument`、`ApplicationDocumentManagerImpl` | 补生命周期；普通文档保留有效 ID，系统单例按新身份整理，不再依赖模块 |
| 导出按 `modules/{moduleId}/pages|apis|flows` 遍历；workspace/testStats 被跳过 | `ApplicationVersionManagerImpl` | 导出与导入一起改，不能只换导出目录 |
| Agent 当前先逐个保存并发布工件，再提交文件树 | `artifactService.ts.commitStage` | 存在工件成功而目录失败的窗口，需以统一事务保存草稿和目录 |
| 流程可选定义、角色/变量/阶段/机构定义依赖“本模块 + 通用模块” | `FlowDefineImpl.listFlowForSelectedByModule`、`FlowModuleManagerImpl.listOwnAndCommonDefinitions` | 保持原语义，文件保存和移动不能覆盖流程 moduleId |
| Gateway 文档配置尚无归属模块设置项 | `GatewayDocumentConfigPanel.tsx`、`GatewayDocumentMeta` | 增加归属模块选择和端到端读写；API 权限分组按自身 moduleId |
| 最近数据库资源重构曾保留旧资源模块和旧文档 | `reconsitution/application-database-resource-binding-refactor-plan.md` §8 | 按最新未上线前提，依赖可在开发库一次性整理；普通文档仍不因模块清理被级联删除 |

另：根 `AGENTS.md` 中“后端没有测试”的说明已落后于当前代码。`locode-platform-core/pom.xml` 已配置 `spring-boot-starter-test`、Surefire，已有 `RolePowerManagerImplTest` 等测试；实施应复用现有测试体系。

## 3. 目标模型与不变量

```mermaid
flowchart LR
    App[应用 applicationId] --> Workspace[workspace 文档]
    Workspace --> Tree[目录与文件引用]
    Tree --> Objects[页面 / API / 流程 / 文档]
    App --> Categories[业务类别 ModuleInfo]
    Api[接口 MODULE_ID] --> Categories
    Flow[流程 MODULE_ID] --> Categories
    Categories --> Context[流程变量 / 角色 / 机构 / 阶段]
    App --> Common[通用模块]
    Common --> Context
    Role[角色] --> M[M 类别或菜单权限]
    Role --> A[A 接口权限及数据范围]
    M --> Categories
    A --> Api
```

### 3.1 身份、组织和权限分开

| 概念 | 权威来源 | 约束 |
| --- | --- | --- |
| 应用归属 | 业务对象 `applicationId` | 必填；服务端校验应用和真实租户 |
| 对象身份 | `pageId/optApiId/flowCode/docId` | 移动、改名、类别调整均不改变 |
| 文件身份 | workspace 节点 `id` | 不等于业务对象 ID，也不由完整路径生成 |
| 对象引用 | 对象种类 + `remoteId` | 页面各种表现形式归一到页面对象种类，避免按文件扩展名误判身份 |
| 文件位置 | workspace 节点 `parentId/name/sortOrder` | 完整路径由父链推导；不从 moduleId 推导 |
| 文档/页面的模块字段 | 可为空，存量无效值可通过 SQL 清空 | 不决定归属、作用域、文件位置或权限；文档统一归属 applicationId |
| 接口归属模块 | API 草稿/发布记录的 `moduleId` | 一个 API 归属一个模块，决定权限设置页分组；不决定路径或自动授权 |
| 流程所属模块 | `F_FLOW_DEFINE.MODULE_ID` | 保留现有业务上下文语义，组织变量、角色、机构和阶段 |
| 通用模块 | ID 为 applicationId + "_common" 的唯一 C 类型 ModuleInfo | 清理旧内部 C 模块后维持唯一；供 API 默认归属及流程公共定义使用 |
| 实际授权 | `F_ROLE_POWER` | 菜单 `M` 与接口 `A` 各自生效 |

初期保持“一份业务对象对应一个规范文件节点”，不引入硬链接或一份 PageDraft 多文件分别写入的复杂语义。页面 PC/移动端、React 页及附属源码需要沿用现有内容转换关系；不能通过新增节点绕过同一对象的并发检查。

### 3.2 明确边界

- 文件夹没有 `moduleId`，也不产生权限记录。
- 改名或移动文件仅更新 workspace 元数据；业务对象名称需通过独立的属性编辑语义修改。
- 删除类别不删除页面、接口、流程、文档，不回收其文件。接口须先明确迁入其他模块或通用模块；流程及变量/角色/机构/阶段等依赖按现有业务规则处理，不能直接置空流程 moduleId。文档和页面不因历史 moduleId 被级联处理，文件位置不变。通用模块保留为应用必需模块。
- 删除文件才进入相应对象的回收流程；从“未归类”加入目录是登记引用，不复制对象。
- `workspace/applicationMap/testStats` 等应用配置文档独立管理，不能把 workspace 文件本身挂入其 fileTree，避免递归引用。
- 物理数据表、资源绑定、文件库附件仍由各自领域管理。设计文档可以出现在文件树；移动 ER 设计文档不会改变数据库绑定或物理表。
- 正常文件移动不改写流程实例或发布版本。开发库退役内部模块时，通过明确映射一次性整理相关定义及必要的测试运行数据，不遗留悬空引用。

## 4. 数据模型调整

### 4.1 `F_ROLE_POWER`

按用户修正，只新增一个字段：

| 字段 | 类型 | 语义 |
| --- | --- | --- |
| `POWER_TYPE` | `VARCHAR(1)` | `A`：API 权限；`M`：业务类别/菜单权限；切换完成后必填 |

保留现有主键 `(ROLE_CODE, OPT_API_ID)`。`OPT_API_ID` 的物理列名和 Java 属性名保持不变，其业务含义变为“权限目标 ID”，通过 POWER_TYPE 区分：

| 类型 | `OPT_API_ID` | `OPT_SCOPE_CODES` |
| --- | --- | --- |
| `A` | 必填且非空，存真实 API 的 optApiId | 保持现有数据范围契约 |
| `M` | 必填且非空，存真实类别的 moduleId | `NULL` |

约束及索引：

- 数据库新增列目标为 `POWER_TYPE VARCHAR(1) NOT NULL DEFAULT 'A'`，便于初始化真实 API 授权；服务层新写入始终显式指定 A/M。
- 不增加 MODULE_ID、POWER_ID，不修改主键字段或其配置。
- 视实际查询计划增加普通索引 `(POWER_TYPE, OPT_API_ID, ROLE_CODE)`；现有主键继续支持按角色读取。
- 所有按目标读取、删除、更新均带 POWER_TYPE。不能只给列表 SQL 加条件，仍让按原复合主键的 merge/delete 忽略类型。
- 服务层先校验类型和真实目标，再校验角色与目标的应用/租户关系；目标数据库支持时增加 `POWER_TYPE IN ('A','M')` 约束。
- API ID 与模块 ID 按全局唯一 UUID 约定使用，直接复用原主键即可，不增加跨类型 ID 冲突检查。
- API 草稿/发布和类别分属不同表，不对 OPT_API_ID 建单一目标表外键。目标存在性按类型校验，M 记录不需要任何占位 API 存在。
- 建议代码内部以 `powerType + targetId` 的值对象/DTO 表达目标，适配到持久层 `optApiId`；PO、Schema 和接口文档明确该列的双重含义。
- 权限页、MCP 和保留的权限接口显式传 A/M；不保留旧占位 API 授权写入或旧请求适配，调用者统一更新。

迁移示例：以可读别名代替 UUID，`(role-order, module-ordershow)` 的旧占位 API 授权转换为 `(role-order, module-order, POWER_TYPE='M')`；真实 API 授权保留原 OPT_API_ID，设置 `POWER_TYPE='A'`。前者会更新主键的值，但不修改主键结构。

### 4.2 API 归属模块与接口编辑器

权限设置页直接使用 `F_OPT_API_DRAFT.MODULE_ID` / `F_OPT_API_INFO.MODULE_ID` 组织接口。撤销前版新增 `ModuleInfo.moduleConfig.apiRefs` 的设计，不增加接口引用集合或多模块引用模型；`moduleConfig` 其余既有配置保持现状。

- 一个 API 只有一个归属模块。多个页面或流程调用同一 API，不改变其归属，也不让它在多个权限分组重复出现。
- 在接口编辑器的文档/接口基本属性中增加“归属模块”选择项，候选来自当前应用的真实业务模块，包含通用模块，排除退役的纯存储模块。不能把此项放进 DDE 运行节点配置。
- 建议沿 `GatewayDocumentConfigPanel.tsx`、`GatewayDocumentMeta` 及其属性面板增加 `meta.moduleId` 的编辑映射；通过宿主命令获取模块选项，不让插件直接依赖 shell 私有实现。
- 后端 API 记录的 moduleId 是权威值；水合、Gateway 文档转换、shell 保存、MCP 读写均保留它，不再强制改成 `{appId}_files`。同步更新 schemaProps 中编辑文档的元数据映射，避免重新打开时显示旧模块。
- 设置项影响 API 草稿，发布时复制到 `F_OPT_API_INFO`。权限设置页按草稿优先、仅发布记录兜底取一个有效归属，必要时显示草稿与发布归属差异；不能产生两条角色/API 授权。
- 新建 API 无法归类时使用当前应用通用模块。Agent 明确指定模块时校验其属于当前应用；未指定或无法判断归属时由后端解析通用模块，可按统一规则 `applicationId + "_common"` 计算 ID，后端仍校验实际模块。人工创建和 REST 创建使用同一默认规则。
- 更新 API 未提供 moduleId 时保留原值；明确传入不存在或跨应用的模块时报错，不静默改成通用模块。已有空归属或纯存储模块归属通过迁移修正。
- 修改归属不改变 API ID、路由、workspace 路径或现有 A 授权及数据范围，也不自动新增 M 授权。现有 API moduleId 还用于文件记录、日志、通知和委托节点默认参数，不能承诺仅影响权限页；日志等业务类别可随发布生效，涉及流程业务范围的节点应使用明确参数或实际流程上下文，在 P0 固化规则并更新调用者。
- 权限页无需判断接口是否“被应用到”；正常 API 按归属模块展示，无法归类的新 API 位于通用模块。旧空值或失效归属可暂列异常分组并提供修正，不能成为新的持久业务模块。

### 4.3 `F_APPLICATION_DOCUMENT`

按用户要求新增：

| 字段 | 数据库建议 | Java 属性与行为 |
| --- | --- | --- |
| `IS_DELETED` | `VARCHAR(1) NOT NULL DEFAULT 'F'` | `Boolean deleted`、`@Getter(AccessLevel.NONE)`、显式 `isDeleted()`，构造时 false |
| `CREATOR` | `VARCHAR(32)` | `String creator`，创建时取当前用户，更新不得改写 |
| `CREATE_TIME` | `DATETIME` | `Date createTime`，创建时赋值，更新不得改写 |

数据库布尔存储沿用页面/API/流程的 `T/F` 口径；测试 ORM 与 JSON 序列化，不能直接写 Java 布尔值对应的 0/1 SQL。文案统一为“逻辑删除”，避免与禁用、取消发布混淆。

历史文档统一回填 `IS_DELETED='F'`。创建人/时间优先采用可核实的历史来源；缺少创建记录时用最后更新人/时间作迁移回填，并在迁移报告标注“近似历史值”，不声称其为真实创建记录。完全未知可保留 NULL，不能把迁移操作者伪装成历史创建人。

生命周期规则：

1. 默认列表、内容读取、资源文档选择过滤已删除文档；回收站查询显式包含。
2. DELETE 改为逻辑删除；新增恢复和彻底删除入口，后者只接受回收站对象。
3. 普通设计文档删除、恢复与 workspace 引用/tombstone 在同一事务提交。
4. workspace 等系统单例不允许通过普通文件命令删除或移入回收站；应用整体删除走专门清理流程。
5. 资源文档通过 applicationId、docType 和正文 resourceId 定位，不再按 MODULE_ID 判断是“应用文档”还是“模块文档”。若保留资源解绑时自动回收文档的行为，建议在新自动创建文档的正文中明确标记 `managedBy='resource-binding'`，仅对这类文档执行回收并同步文件树；未明确标记的历史/人工文档保留。重新绑定恢复明确关联的文档，不覆盖同资源的其他设计稿。具体标记及存量识别在 P0 固化。

**文档 ID 建议：已有有效 ID 无需重算；系统单例使用应用与类型的确定性 ID；新建普通文档使用 UUID32。** 普通文档统一以 docId 寻址，新 ID 不依赖 moduleId、名称或路径，允许不同文件夹下同名。

系统单例的逻辑身份为 `(applicationId, docType)`，不能读写 MODULE_ID 来区分作用域。确定性 ID 用于并发首写和行锁；开发库单例 ID 与新算法不一致时一次性迁移并更新引用，不保留兼容寻址分支。普通文档去掉 `normalizeModuleId` 补应用 ID 的行为。

删除带 moduleId 的旧文档路由并更新全部调用者；创建、列表、权限检查、日志和导出统一按 applicationId/docId/docType 处理，不再对外表达“模块文档”。普通文档按 docId 寻址，已删除对象不得被普通 upsert 自动复活。

### 4.4 各类对象的 MODULE_ID 规则与通用模块

| 对象/表 | MODULE_ID 的目标规则 | 实施范围 |
| --- | --- | --- |
| `F_APPLICATION_DOCUMENT` | 取消必填，普通新文档可为空；开发库无效旧值可清空 | 不再用于文档归属分类、身份、权限或目录；所有文档通过 applicationId 归属项目 |
| `f_page_define`、`f_page_draft` | 取消必填，允许为空，不承担文件或权限组织语义 | 去掉前后端模块必填、自动补内部模块及发布复制时的非空假设 |
| `F_OPT_API_INFO`、`F_OPT_API_DRAFT` | 保留实际模块归属，用于权限页面分组 | 增加编辑器设置项；无法归类的新 API 默认通用模块，不按页面/文档放宽为无归属 |
| `F_OPT_DATA_SCOPE` | 保留 MODULE_ID，数据范围定义归属业务模块（菜单） | 与接口共同组织权限体系；模块删除前必须迁移或删除其数据范围定义，不随 workspace 目录移动而改变 |
| `f_flow_define` | 意义不变，保留所属业务模块 | 继续组织变量、角色、机构和阶段，不放宽为新的无模块流程模型 |

- `ApplicationManagerImpl.createDefaultModules` 只移除“应用入口”的创建，保留“通用模块”（类型 C）的创建。前端隐藏默认入口模块的旧逻辑与实际运行首页选择分别检查，不用新的伪模块替代入口。
- 通用模块继续是实际 ModuleInfo 记录，复用 `ModuleInfoDao.getCommonModule`；保留既有流程“本模块 + 通用模块”的定义组合、覆盖和选择语义，不迁移成应用 ID 作用域，也不改变流程上下文表的主键/模块字段。
- 每个应用仅保留一个规范的 C 类型通用模块。开发库用 SQL 处理 `_files`、`_flow` 及其他误用 C 的记录和引用后，将原通用模块 ID 及所有引用统一迁移为 `applicationId + "_common"`；查询改为固定主键查找并校验所属应用和 C 类型；无需增加历史别名、配置指针或兼容兜底。正常写入限制重复创建/改成通用模块，API 创建不自行补建。
- 对文档和页面，仅放宽实际仍非空的 MODULE_ID 列及前后端校验；已允许为空的列不重复做 DDL。审计 DAO、Map.of、默认值、鉴权与发布逻辑，确保空值不再触发模块查找或补建。
- 删除/退役 `ApplicationDocument.isApplicationLevel()` 在业务上的判定，以及列表、创建、锁定、资源绑定、日志、导出中 `MODULE_ID=APPLICATION_ID` 的作用域判断。文档普通/系统单例的区分由 docType 及单例契约表达。
- 文档和页面 MODULE_ID 不要求全量清空；指向待删除内部模块的值可通过 SQL 置空，不据旧值创建目录或删除工件。接口已有有效业务模块归属保留，`_files` 等纯存储归属一次性迁入通用模块。
- 流程保存保留选定的真实业务模块，不能由 workspace 写入强制改成 `{appId}_flow`。新流程按现有业务规则指定所属模块；开发库 `_flow` 中的上下文一次性映射到真实业务模块，之后删除内部模块。
- 所有创建、保存和 Agent 入口都停止创建 `_files`、`_flow`，不再保留“按需补建”逻辑。开发库按实际 moduleId 映射修复引用后删除这两类内部模块；其他无用入口/资源模块可同批整理，通用模块保留。

## 5. Workspace、未归类与回收站

### 5.1 延续现有清单，补充对象引用

现有 `fileTree` 是扁平节点集合，每个节点用 `parentId` 组织树。这一形状足够，不改成新的嵌套目录存储。扩展为新清单版本，增加文档引用信息，逐步弃用 `remoteModuleId`：

```json
{
  "fileTree": {
    "version": 2,
    "applicationId": "app-1",
    "updatedAt": "2026-09-11T00:00:00Z",
    "nodes": [
      {
        "id": "dir-order",
        "type": "directory",
        "name": "订单管理",
        "parentId": null,
        "createdAt": 1789084800000,
        "updatedAt": 1789084800000
      },
      {
        "id": "file-order-api",
        "type": "file",
        "name": "查询订单.api.json",
        "parentId": "dir-order",
        "fileType": "api",
        "objectType": "api",
        "remoteId": "api-query-order",
        "createdAt": 1789084800000,
        "updatedAt": 1789084800000
      },
      {
        "id": "file-order-doc",
        "type": "file",
        "name": "需求说明.md",
        "parentId": "dir-order",
        "fileType": "md",
        "objectType": "document",
        "docType": "requirement",
        "remoteId": "doc-order-requirement",
        "createdAt": 1789084800000,
        "updatedAt": 1789084800000
      }
    ],
    "tombstones": []
  }
}
```

这是目标结构示例，省略了在线同步运行字段，不代表可以直接提交到当前版本。

- `fileTree.version` 表示清单格式；现有 `workspaceSync.protocolVersion=2` 表示同步协议。不得把两者混为一个版本。
- 服务端与 shell/MCP 共享同一文档化契约和 JSON fixtures。纯类型、规范化与路径算法放入可被浏览器和 MCP 共同消费的契约模块，遵循当前包依赖边界；后端用同一批 fixtures 做一致性测试。
- `objectType` 是业务对象种类，`fileType` 是编辑器呈现形式。例如 Markdown 用 `md`，ER 设计用 `db`，但二者 `remoteId` 都可能指向 ApplicationDocument。
- 系统配置单例不进入可编辑业务文件清单；普通 requirement/tableDesign 进入。扩展其他普通文档类型时定义正文格式与 renderer，不把所有未知 JSON 都当作 Gateway API。
- `react-page-module` 是已有附属源码类型，需保持其与页面的现有存储关系；作为明确的附属文件适配，不能在导出或目录迁移中漏掉。
- 普通项目 Markdown 要持久化；Agent 会话、缓存、索引等已有本地运行文件按现有保留区域管理，不因扩展 `md` 类型而全部上传。
- 服务端公布并校验当前清单/协议版本；不支持的版本直接拒绝，不能先丢弃未知节点再 `replaceManifest`。无需保留旧版本适配。

### 5.2 统一对象清单与投影

建议新增应用对象摘要查询，由后端按 applicationId 分页枚举页面、API、流程和文档，而非先枚举模块再逐模块查询。返回对象种类、ID、名称、删除状态、更新时间、草稿/发布状态；API/流程附带实际所属模块，文档/页面不靠模块判定归属；默认不返回正文。

在现有 workspace Manager 周边抽取三个聚焦职责，名称为建议，实施时以项目习惯为准：

| 职责 | 建议落点 | 使用方 |
| --- | --- | --- |
| 解析、校验、构建逻辑路径 | `WorkspaceManifestSupport` | 同步、导出、迁移 |
| 应用对象清单、正文读取/写入适配 | `WorkspaceArtifactManager` | 文件树、未归类、Agent、导入导出 |
| 原子执行对象与目录变更 | 现有 `WorkspaceSyncManager` | shell、MCP、保留的领域入口 |

避免把新的逻辑继续全部堆进目前较大的 `WorkspaceSyncManagerImpl`、`synced-vfs.ts` 和 `ApplicationVersionManagerImpl`，也不引入独立服务或另一张目录关系表。

“未归类”集合定义为：**应用内未删除的可管理对象，减去 workspace 中已有效登记的对象引用，减去系统配置及已确认的菜单占位 API。** 对被 tombstone 标记、但业务表仍未删除的对象，应报同步冲突，不能作为未归类对象自动复活。

“回收站”集合以业务对象删除状态为准，workspace tombstone 用来阻止客户端用过期状态重新上传，不单独取代真实删除状态。

API 列表失败或分页未读取完时，不得把未返回的记录当作已删除对象；界面显示加载失败并允许重试。未归类按需加载摘要、按对象 ID 去重，不下载全部页面/API 正文。

### 5.3 固定文件夹的产品行为

| 操作 | 未归类 | 回收站 |
| --- | --- | --- |
| 固定节点 | 始终显示，允许空状态和数量 | 始终显示，允许空状态和数量 |
| 是否是 ModuleInfo | 否 | 否 |
| 是否保存为普通 workspace 目录 | 否，系统投影节点 | 否，系统投影节点 |
| 重命名、删除、拖动固定节点 | 禁止 | 禁止 |
| 打开对象 | 可读写；正文仍经对象服务 | 默认只读预览 |
| 拖入普通目录 | 原子登记 workspace 引用，ID 不变 | 使用恢复动作，不用普通移动冒充恢复 |
| 删除对象 | 逻辑删除并记录 tombstone | 可彻底删除，复用回收站交互 |
| 恢复 | 不适用 | 原目录存在且无冲突则恢复原位置，否则进入未归类 |

不把“移入未归类”做成隐式删除引用的普通拖拽动作。需要脱离目录管理时提供明确命令，只解除 workspace 位置，不删除对象。

通用模块与“未归类”文件夹互相独立：一个 API 可以有明确文件路径且归属通用模块，也可以没有文件路径但已归属业务模块并获得授权。没有目录落点不意味着没有权限归属，选择通用模块也不会生成同名文件夹。

### 5.4 统一同步写入

1. 新建、复制、保存、移动、删除、恢复统一走 workspace 命令。草稿正文与目录变更在同一数据库事务内提交，失败一起回滚。
2. 延续 `operationId/transactionId/clientId/baseRevision`、节点/内容版本与操作回执；重试复用原操作 ID，同一 ID 不允许更换请求体。
3. `metadata` 操作不能通过修改 `remoteId/objectType` 把已有节点换绑到别的对象；换绑需专门校验的显式操作。
4. 不接受跨应用对象引用，校验父节点存在、父链无环、同级重名、对象重复登记和系统路径冲突。
5. 按对象类型处理 moduleId：文档/页面不要求也不自动补模块；API 保留或明确修改归属，新建无法归类时取通用模块；流程保留所属模块及既有上下文校验。任何类型都不能由文件路径推导模块。
6. 保留的页面/API/流程/文档接口更新已登记对象时，也必须推进对应内容版本并发布 workspace change；新建时没有目录参数则归入未归类并触发刷新。废弃接口直接删除，不能保留绕过同步协议的写入口。
7. 统一事务编排调用领域 Manager 的底层操作，避免“领域保存回调 workspace，workspace 又调用领域保存”的循环。对应用先锁 workspace、再锁对象，所有入口使用相同锁顺序。
8. 对象提交后的缓存失效、前端广播采用事务提交后事件；失败事务不能发出成功通知。
9. 开发库一次性整理为新清单；新应用直接初始化空的合法 workspace 并启用 V2。删除 V1 运行时兼容和旧 `moduleConfig.locodeIde` / `tableDesign.locodeIde` 双写。
10. 切换开发版本前处理需要保留的本地编辑，之后可以清理旧 IndexedDB/outbox 并重建缓存，不开发旧缓存迁移功能。新模型运行期间仍保留断网重试、冲突检测与幂等性。
11. workspace 本身不能经普通文档 POST/PUT/DELETE 被任意全文覆盖。按数据库实际 docType 拦截，转交有预期版本的专门命令；其他设置只允许字段级合并，导入使用受控重建入口。

### 5.5 回收与发布的状态约定（推荐）

现有页面/API 回收会同时标记草稿与发布记录，但页面按 ID 读取正文尚未过滤删除状态。建议新模型明确：回收对象后禁止新的普通读取/执行，回收站专用预览除外；恢复启用原对象及其原有发布版本，不自动发布未发布草稿。相应更新路由、运行读取和缓存，不能只隐藏文件树节点。

回收期间保留 A/M 授权，彻底删除目标时清理对应授权；恢复保持对象 ID。页面入口、API/流程引用失效时应提示；有运行依赖的流程按照生命周期约束处理，不能用目录删除绕过。该约定在 P0 固化，文档回收采用同样的可见性与身份规则。

## 6. 权限查询与统一设置页面

### 6.1 查询语义

`listUserOptModules` 改为直接关联 `F_MODULE_INFO.MODULE_ID = F_ROLE_POWER.OPT_API_ID`，只接受 `POWER_TYPE='M'`。应用 ID、用户角色有效性和 `public` 角色仍需参与过滤，不能把简化理解为仅增加一个条件。

建议复用统一的用户有效角色解析，分别按 `M` 和 `A` 查询，避免模块查询继续直接连接未经有效期/租户校验的用户角色。匿名与已登录主体分别沿用既有角色解析语义，不能因为公用查询而让 `public`/`anonymous` 范围扩张。

祖先类别仅为树展示补齐容器。没有显式 M 权限的祖先不开放其入口页，也不自动授予兄弟节点。`isInToolbar` 决定是否是运行菜单；类别存在不代表必须显示为菜单。

所有 API 权限链路统一限定 `A`：

- `RolePowerDao` 的 API 角色列表、用户 API ID、数据范围集合、缓存禁用检查。
- `RolePowerManagerImpl` 中明确针对 API 的读写；统一权限页另按 A/M 分别校验目标后合并。
- `ApiMetaDataServiceImpl` 的用户 API、应用发现、DDE/MCP 工具发现。
- `SecurityMetadata` 使用的 API 角色与数据范围缓存加载、失效逻辑。
- 搜索全仓直接 SQL 和按 `optApiId` 的通用 DAO 查询，保证无遗漏；只修改一个 DAO 方法不足以完成切换。

数据范围定义仍通过 `F_OPT_DATA_SCOPE.MODULE_ID` 归属业务模块（菜单），不受 workspace 目录调整影响。角色选择的数据范围存放在 A 类接口授权记录的 `OPT_SCOPE_CODES` 中；M 类菜单授权不携带数据范围，也不隐含该模块下接口的数据访问权。

数据范围只挂 A 记录，保留当前 `OPT_SCOPE_CODES` 契约与 fail-close 行为，不能根据过时 PO 注释把“空值”和“all”混为一谈。M 授权不自动获得 API 执行权，A 授权也不自动获得菜单可见权。

统一授权查询和应用/角色删除必须覆盖 A/M 两类，不能全部加 A 条件。删除应用前取得其草稿/发布 API 与模块的完整 ID 集合并清理相应授权；删除角色清理全部 A/M。彻底删除 API 清理 A，删除模块清理 M，同时更新缓存。

### 6.2 设置页面

角色详情保留成员/基本信息，合并“菜单权限”和“接口数据权限”为一个“功能与接口权限”页签：

```text
订单管理                    菜单可见 [勾选]
  查询订单 GET /orders      接口调用 [勾选]   数据范围 [本人及下级]
  保存订单 POST /orders     接口调用 [勾选]   数据范围 [全部数据]
报表中心                    菜单可见 [未勾选]
  导出报表 GET /reports     接口调用 [勾选]   数据范围 [全部数据]
通用模块                    （真实模块，无菜单入口时不显示菜单开关）
  健康检查 GET /health      接口调用 [未勾选]
```

- 分组按 ModuleInfo 层级及 API 自身 moduleId 生成，与文件目录无关。
- 所有真实 API 使用后端完整应用清单；草稿优先，保留仅有发布版本的接口并标记状态；草稿已删除但发布仍有效时必须明确呈现两个状态，不能按草稿过滤掉仍可调用的权限目标。
- 一个 API 在权限树中只归入一个模块。归属变更后迁到新的分组展示，原 A 授权和数据范围按 optApiId 保持，不复制或重建授权。
- 类别菜单开关只控制 M。提供“选择本模块的接口”作为单独批量操作，清楚显示影响数量；不采用父节点勾选自动授予全部 API 的隐式语义。
- 通用模块是保留的真实 ModuleInfo，承担无法归类 API 的归属。开发库空值/失效归属先用 SQL 修复，不为遗留数据增加专门的权限分组。
- 模块归属在接口编辑器维护，菜单管理页不增加接口引用集合。UI 与 MCP 都删除创建、更新、发布 `${moduleId}show` 的逻辑。
- 保存走应用范围的批量事务，使用 `{powerType, optApiId}`：M 的 optApiId 为模块 ID，A 的 optApiId 为 API ID，并带权限快照 fingerprint。前端内部可称 targetId，不能误把 M 当作 API 查详情。沿用现有角色行锁思路；关联拓扑变更也应被检测。
- 只更新明确管理的目标集合，未加载、过滤掉或无权管理的项不得被全量删除。无效模块归属和无效数据范围应阻止相关保存并给出原因。
- 权限写入接口统一类型化并更新全部调用者，不保留旧 A 专用适配层；后端校验目标实际所属应用，不能靠可伪造的 topUnit 参数定位。

### 6.3 历史隐式菜单可见性

当前查询意味着：角色拥有类别中任意 API 的权限，也可能看到类别，即使没有 `${moduleId}show` 授权。

按用户原始要求，默认只将已确认占位 API 的授权转换为 M，其他授权转换为 A。因此这部分“靠业务 API 获得的隐式菜单可见性”会消失。

开发库按显式 M 作为最终标准，不自动保留旧隐式可见性。核对转换结果后，需要菜单的开发角色可在新权限页重新配置或用明确 SQL 补 M，无需建设兼容旧菜单行为的逻辑。

## 7. 离线版本目录、导入与 Git

### 7.1 目标布局

逻辑文件路径和文件面板一致；以下为示例，不是新建固定业务目录模板：

```text
应用根目录/
  application.json
  workspace.json
  modules.json
  artifact-index.json
  services.json
  checkRules.json
  roleFormulas.json
  applicationMap.json
  flowContexts.json
  dictionaries/             # 保持现有配置导出位置
  tableStructs/              # 保持现有物理/元数据导出位置
  files/                     # 保持文件库元信息与附件位置
  订单管理/                   # workspace 用户目录
    订单列表.page.json
    查询订单.api.json
    审批.flow.json
    需求说明.md
    数据设计.db.json
  未归类/                     # 固定投影中的有效对象
    旧接口__稳定短ID.api.json
```

当前代码实际上不导出 workspace；本次新增根目录 `workspace.json`。当前 applicationMap 文档在 `documents/` 下导出，按本次要求调整为根配置文件。原有根配置及附件子树不移动。当前 `flowContext.json` 在模块目录中，建议合并为根目录 `flowContexts.json`，按真实 moduleId 保存各模块（含通用模块）的变量、角色、机构和阶段；只改变离线配置的包装位置，保持流程上下文语义不变。

`artifact-index.json` 是建议增加的离线交换配置，保存导出格式版本、对象种类/ID、相对路径、文档元数据、API/流程归属模块、草稿/发布选择及校验摘要。文档/页面不靠 moduleId 分组或寻址。索引从 workspace 和对象表派生，不是在线目录的第二事实源。

### 7.2 内容格式与路径规则

- 页面、Gateway、流程及 React 页面采用编辑器能直接消费的规范文件格式；后端 PO 中无法由规范文件重建的元数据由交换索引或其类型化附加元数据保存，必须保证往返不丢失。
- Markdown 保留原文，包含空文件；不因内容为空而跳过对象。ER 文档引用的 resourceId/tableId 等仍交由既有资源映射逻辑处理。
- `workspace.json` 导出可移植目录及对象引用，剥离在线 changes、操作回执、客户端标识、锁/会话状态；导入环境重建 revision。testStats 仍属环境状态，不默认迁移执行统计。
- fileTree 已管理对象严格按登记路径导出；未归类对象放在“未归类”，在交换索引记录其未登记状态。导入后仍属于未归类，不借导出自动把它们纳入 workspace。
- 回收站默认不进入应用版本包；若有备份需求，另设 `includeDeleted` 备份模式，携带删除状态和原位置，导入不得自动恢复。系统回收站空节点仍可在 UI 固定显示。
- 草稿版与发布版分别按既有 `isPublished` 选择真实内容；发布版对没有发布版本的节点在导出报告中列出排除项，并生成与实际包内容匹配的清单，不能留下假引用。
- 无草稿但有发布对象时，保留发布清单并标明状态。工作流选择正确版本，不能把正在运行的实例带入设计工件包。
- 保留根配置名和已有配置目录名；workspace 新建同名节点时拒绝。存量冲突先报告，不能覆盖配置文件。
- 校验 Windows/Linux 的路径差异：大小写折叠冲突、保留名、尾随点/空格、Unicode、路径分隔符、`..`、绝对路径和符号链接越界。普通登记路径有冲突时阻止导出并报告；未归类对象重名可用稳定短 ID 后缀消歧。

### 7.3 新格式导入

不能保留 `importModuleData` 作为新格式唯一入口。新导入顺序：

1. 在任何业务写入前校验完整包、路径、内容校验和、对象引用及格式版本。
2. 导入应用根配置、资源绑定和类别元数据，建立 application/module/resource 映射。
3. 按交换索引读取所有对象，建立 page/api/flow/**doc** ID 映射，恢复必要的附属源码和设计元数据。
4. 按具体字段重写 workspace.remoteId、API/流程的 moduleId、流程上下文的模块 ID、菜单 pageCode、应用地图绑定、流程/页面/API 引用、ER 资源引用；不能对所有字符串做无差别 ID 文本替换。通用模块映射到目标应用既有通用模块，避免重复创建。
5. 重建目录引用并校验完整性，最后提交目标 workspace。跨应用导入尤其要校验 docId 所属应用，禁止旧 ID 命中另一应用后直接覆盖。
6. 同应用导入保留稳定 ID；跨应用按映射生成新 ID。同步流水、回执和本地缓存不能从源环境照搬。

只实现新格式导入导出，不维护旧模块目录包、旧文档名称或旧客户端兼容。已有开发数据直接在库内修复，再用新版重新导出；没有目录信息的对象归入未归类。

导入不支持的格式时明确拒绝。Git 导出/差异/对象历史改为按应用归属校验后的对象 ID 寻址，不再先按 moduleId 导出对象集合。目录变化体现为文件移动，类别变化只体现为元数据变化；旧 Git 目录历史不迁移。

新版仍需支持同一来源再次导入：沿用对象已有 SOURCE_ID，为普通文档等缺少来源字段的对象保留来源到目标映射（具体载体在 P0 确定）。区分更新已有导入与创建新副本，不按文件名、路径或页面 moduleId 匹配身份。

导出在一致的 workspace revision 和对象内容版本下进行；期间发生写入则重试或报告版本冲突。导入使用临时区和预检结果；涉及物理表发布、文件系统及 Git 的步骤不能假设数据库事务能全部回滚，需记录完成步骤并区分草稿导入与显式发布。

## 8. Agent 与所有生成入口

MCP `artifactService.ts` 已有 stage、lease、幂等重放和 V2 文件树提交，不需要重新实现一套 Agent 协议。需要把对象写入与目录写入收敛到后端统一提交，并扩展文档类型。

目标工具输入包含：应用、对象类型、内容、目标目录节点 ID 或相对路径，以及更新时的对象 ID/预期版本。API 可指定归属模块，无法归类时默认通用模块；流程按现有业务规则携带所属模块；文档/页面不要求模块参数。**路径和业务模块分别传递，不能由模块推导路径。**

| 环节 | 目标行为 |
| --- | --- |
| 读取 | 读取 workspace 和未归类摘要；同名文件用节点 ID/完整路径区分 |
| validate/diff | 校验内容与路径，给出文件和目录变更；不落库 |
| stage | 固定对象 ID、节点 ID、操作 ID 和预期版本，不创建内部模块 |
| commit | 一次事务保存草稿与目录；文档也走同一路径 |
| publish | 保持明确的发布语义；若现有工具承诺发布，则保存提交成功后执行发布并单独返回状态 |
| retry | 同一操作重放，不生成重复对象/目录；冲突时重新读取后形成新的明确提交 |

- 已有对象更新默认保留原位置；新对象优先采用用户/Agent 明确选择的目录。未提供目录且无法可靠确定时保存至未归类，不按 moduleId 猜目录。
- Agent 新建 API 无法判断归属时，使用 `applicationId + "_common"` 作为默认 moduleId；同时独立处理 workspace 目录落点。返回结果说明实际使用的归属模块。更新 API 未要求改归属时保留原模块。
- Agent 创建/更新工作流延续原有模块上下文，不能照 API 默认策略自动改写既有流程 moduleId；生成文档/页面不再补 `{appId}_files` 或 applicationId 到模块字段。
- 一次 stage 新建目录和多个工件时，按父目录先于子节点组织操作，校验整个批次后提交。当前 workspace 上限为 100 个操作；超过时必须给出可恢复的分批结果，不声称全批原子完成。
- 浏览器内 Agent 通过 `locodeWorkspaceAdapter` / runtime tools 接入现有 VFS 或相同后端提交；外部 stdio MCP 使用相同对象/目录契约，不在前端和 MCP 中各维护一套默认目录规则。
- 文档工具扩展 `LocodeArtifactType`、类型校验、读写适配、stage/commit 返回结果与生成指引。当前 MCP 工件类型还没有普通文档，不能只在提示词里说“同步 workspace”就认为完成。
- 工件保存成功但发布失败时，草稿和目录保留，返回 `draftCommitted` 与逐项发布失败信息，允许重试发布；禁止为了伪装原子性删除已成功草稿。
- 删除菜单占位 API 的生成与权限写入路径，包括 MCP `menuService.ts`；生成接口需要模块归属时保存到 API 的 moduleId，不向 moduleConfig 写入接口引用集合。
- 删除旧模块 tableDesign 写入及 V1 降级逻辑；MCP、浏览器 runtime 与后端统一使用新契约，失败直接返回错误或冲突，不回退旧存储。
- 数据库资源自动建文档、流程复制/页面脚手架、应用模板导入、应用地图绑定和普通 REST 创建都纳入写入口清单。没有目录参数的入口可以进入未归类，但不能产生无法发现的对象。

## 9. 开发库一次性数据整理与切换

### 9.1 先做只读盘点

本轮没有连接数据库，因此以下均为实施时的盘点要求，不能据代码推定存量数据全部符合约定。

实施时用只读 SQL 核对各应用数据，随后编写针对开发库的修复脚本；无需建设生产迁移平台或长期兼容机制。至少核对：

- 数据库版本、实际列/主键/索引/外键，现有迁移版本。
- 角色授权总量、占位 API 候选、角色/应用/租户关系异常、目标不存在的授权。
- 占位 API 与模块的映射是否完整，以及同一模块是否遗留多份占位 API；重复迁移按角色与目标去重。
- 旧模块查询结果与仅依据显式菜单占位授权得到的新结果之差。
- workspace 是否存在、是否有效、是否仍有 legacy 存储；节点数、无效引用、重复路径、重复对象、与回收状态的冲突。
- 应用各类对象总数、已登记数、未归类数、回收数、仅发布对象数；文档按普通/系统单例分类。
- 内置/旧资源模块的引用者，包括页面入口、流程公共定义、节点、运行实例、文档和 applicationMap。
- 文档 ID、名称、历史模块字段、创建字段，以及根配置保留路径冲突；历史模块值只用于修复，不作为新文档分类依据。
- 各应用规范通用模块、API 草稿/发布归属差异、空值/失效值及纯存储模块归属；`_flow` 到真实业务模块的映射及变量、角色、机构、阶段等关联定义。

SQL 按应用限定作用范围，修复前后核对数量与引用；识别占位 API、依赖和文档内容时再按需读取具体记录。保留一次性修复脚本供开发环境重建，不在正常服务中加入历史格式回退。

### 9.2 菜单占位 API 的识别与转换

当前代码的强特征包括：

| 特征 | 已观察值 |
| --- | --- |
| ID | `${moduleId}show` |
| 路由 | `/__menu_permission/page/...` 或 `/__menu_permission/menu/...` |
| 标签 | `apiTag='menu-permission'` |
| 图描述 | `dataOptDescJson.kind='menu-permission'`，携带 moduleId |
| Schema 标志 | `schemaProps.menuPermission=true`，携带 moduleId |
| 扩展来源 | `extProps.source='permission-menu'` |

修复 SQL 根据开发库实际占位接口 ID 与模块建立明确映射；上述特征用于核对，不只按名称或后缀批量删除真实 API。无需实现覆盖所有 locode1.0 格式的自动识别器。

推荐执行顺序：

1. 增加 POWER_TYPE 列，保留原主键；已有真实接口授权初始化为 A。重复执行时只补未分类数据，不能把已经迁移的 M 重置成 A。
2. 用 SQL 临时映射或脚本中的明确数据记录占位 API → moduleId，修复前备份开发库；不增加长期迁移状态表。
3. 在迁移映射中计算最终授权集合，核对角色、模块和原记录的对应关系；同一角色对同一模块的重复占位授权归并为一条 M，保证重复执行幂等。
4. 每个确认的占位 API 授权改成 `POWER_TYPE='M'`，`OPT_API_ID=对应moduleId`；真实 API 授权保留 ID、数据范围和审计信息，类型为 A。重复 M 合并保留可追溯来源；M 的旧数据范围非空则报告核实后清空。
5. 验证用户/角色授权计数及菜单差异达到已确认策略，确认没有遗漏或跨应用迁移。
6. 清理占位 API 的文件树节点和其他内部索引；如存在真实工件引用，同批修复相关定义，删除后不留悬空引用。
7. 删除确认的占位 API 草稿和发布记录，不仅移到回收站。保留审计日志，不通过通用“删除接口及全部权限”逻辑误删已转换 M 记录。
8. 提交后刷新应用路由、API 元数据、权限和用户菜单缓存；相关客户端重新加载权限快照。

### 9.3 Workspace、文档与内部模块整理

1. 以已存在的应用级 workspace 为基础，用一次性 SQL/数据脚本更新清单。确需保留的旧 `_files` 显式树一次性提取；不存在目录信息就初始化空 workspace，不在正常读取中保留旧格式回退。
2. 有有效目录时保持节点 ID、名称、父子关系和顺序；补对象种类、移除对 `remoteModuleId` 的强制依赖。只做格式升级，不按业务类别重新分组。
3. 没有 workspace 且没有旧文件树时初始化空 workspace，各业务对象出现在未归类。开发库损坏目录可在核对需要保留的对象后修复或重建。
4. 普通文档纳入对象清单，存量无引用文档显示于未归类；系统单例留在根配置。文档删除字段回填有效，普通文档有效 docId 保留；系统单例按第 4.3 节整理。
5. 停止开发环境旧版本写入后整理数据，更新全部调用者；处理需要保留的本地编辑，再清理旧 outbox/缓存并重新加载新工作区。
6. 对账公式按对象种类统计：有效对象 = 已登记有效对象 + 未归类有效对象；已删除对象单列。系统配置、占位 API、仅发布对象按预定口径单独列出，不以过滤掩盖数量差异。

各类 MODULE_ID 的一次性修复规则：

- 文档/页面取消必填，指向 `_files`、`_flow` 等已退役模块的值可置空；对象 ID、正文和 workspace 引用保留。
- API 的有效业务模块归属保留，空值、失效及纯存储归属改为本应用通用模块；草稿/发布分别核对。运行节点中借用 API moduleId 表达业务范围的参数按第 4.2 节同步修正。
- 工作流继续按真实业务模块组织。原 `_flow` 下的流程按实际用途映射到真实业务模块；无专属业务范围时可明确归入通用模块。变量、角色、机构、阶段及相关定义随映射一起处理，核对重名/复合主键及引用，不能只更新 f_flow_define。已有真实业务模块的流程无需变动。
- 关联的开发测试运行记录需要同步映射或按明确的开发数据清理清单处理；这不是长期保留旧内部模块的理由，也不把流程作用域改成 applicationId。
- 上述引用修复完成后，删除 `_files`、`_flow` 内部模块及失效配置引用，检查后端、shell、MCP 不会重新生成。

通用模块继续使用。开发库先确定每个应用唯一规范通用模块，缺失则补建；多余的 C 按其实际业务用途改类型或清理，再执行归属回填。清理完成后 `getCommonModule(applicationId)` 应有唯一结果，不增加历史模块解析分支。

### 9.4 开发环境切换

项目尚未正式上线，采用一次开发环境切换，不做灰度、双写、旧版兼容期或生产增量回退系统：

1. 备份开发库，停止旧开发服务写入；DDL 与数据修复分开执行，不假定 MySQL DDL 可以随业务事务回滚。
2. 执行权限转换、模块引用修复、文档/清单整理；核对 A/M 目标、唯一通用模块及悬空引用。
3. 后端、shell、运行应用前端与 MCP 更新到新契约，清理旧开发缓存后重新载入。
4. 进行新模型回归，重新导出开发用离线包；不承诺旧包或旧 Git 目录可由新版恢复。

开发环境修复失败可恢复配套备份与代码后重做；SQL 无需照顾线上滚动发布。新模型正常导入、发布涉及的数据库/文件系统/物理表副作用仍应按实际边界处理，不能声称一个数据库事务覆盖所有外部操作。

## 10. 分阶段执行计划

本节保留 P0–P7 的阶段划分；已执行内容和剩余验收见执行进度，不再以此处历史描述判断实施状态。一次提交应聚焦一个可验证的行为变化。

| 阶段 | 主要产出 | 依赖 | 阶段验收 |
| --- | --- | --- | --- |
| P0 契约与开发库盘点 | 固化 A/M、四类 MODULE_ID、API 运行依赖、回收和导入身份规则；只读 SQL 与数据 fixtures | 方案确认 | 确定唯一通用模块和 `_files`/`_flow` 引用修复映射 |
| P1 权限存储与查询 | POWER_TYPE DDL；A/M 增删查改及应用/角色清理；API 默认归属；权限缓存及开发库修复 SQL | P0 | A/M 查询互不串用；统一授权完整；public/anonymous 与租户边界回归通过 |
| P2 统一权限 UI 与菜单写入 | Gateway 接口编辑器“归属模块”；按 API.moduleId 的统一角色授权页、完整 API 清单；菜单/MCP 权限适配，停止生成占位 API | P1 | 接口归属可编辑并往返保存，通用模块分组正确，模块变更不改文件路径或 A 授权 |
| P3 文档/页面解耦与创建流程 | 文档三字段、回收/恢复、稳定身份；文档/页面免模块；应用级摘要；停止入口与 `_files`/`_flow` 创建，保留通用模块 | P0 | 四类对象按各自模块契约可用；所有入口不再生成内部模块 |
| P4 Workspace 统一组织 | 文档类型、原子提交、未归类/回收站、系统单例写保护、VFS/outbox；统一保留的 REST 写入口，删除旧降级 | P3 | 文件 CRUD、恢复、双客户端冲突及直接对象写入一致；workspace 不能被全文绕过覆盖 |
| P5 Agent 生成闭环 | MCP/浏览器 runtime 共用提交契约；API 默认通用模块，流程原有模块语义，文档/页面免模块；目录与 stage/commit/publish 状态 | P2、P4 | 单次生成同时落对象和目录；API 默认归属正确；流程上下文不漂移；重试不重复 |
| P6 离线交换与 Git | workspace 目录导出、新格式索引/导入、全部 ID 与来源映射；对象历史和根配置整理，不兼容旧包 | P4、P5 | 同应用、跨应用及重复导入验证；内容、路径、引用、普通文档和附属源码不丢失 |
| P7 开发库切换与验收 | 执行权限/内部模块/文档/目录修复 SQL，清理旧缓存；全链路回归；编写 document/platform 开发说明并更新索引 | P1–P6 | 数据引用完整，内部模块不再生成，文件与权限按新模型运行；文档与代码一致 |

建议执行批次：先交付 P0–P2 的权限闭环，再完成 P3–P5 的文件与生成闭环，最后 P6–P7。分步验证完成后一次切换开发环境，不开发中间版本的兼容适配。

关键文件范围如下，实施时按符号定位，不机械照抄本次行号：

| 范围 | 文件/目录 |
| --- | --- |
| 权限 PO/DAO | `locode-platform-core/src/main/java/net/locode/platform/dde/po/RolePower.java`、`dde/dao/RolePowerDao.java`、`application/dao/ModuleInfoDao.java` |
| 权限服务/控制器 | `system/service/impl/RolePowerManagerImpl.java`、`system/controller/RolePowerController.java`、`system/service/impl/UserAuthManagerImpl.java` |
| 执行与发现 | `framework/certification/SecurityMetadata.java`、`dde/service/impl/ApiMetaDataServiceImpl.java` 及其缓存加载者 |
| 应用/类别/文档 | `application/service/impl/ApplicationManagerImpl.java`、`ModuleManagerImpl.java`、`ApplicationDocumentManagerImpl.java`、`ApplicationResourcesManagerImpl.java` 及对应 PO/DAO/Controller |
| Workspace | `application/service/impl/WorkspaceSyncManagerImpl.java`、`application/controller/WorkspaceSyncController.java`、`application/dto/WorkspaceSync*.java` |
| 流程语义回归 | `workflow/service/impl/FlowModuleManagerImpl.java`、`FlowDefineImpl.java`、`workflow/controller/FlowOptAuthUtil.java` 及相关上下文 DAO；保留模块和通用模块规则 |
| API 模块运行用途 | `dde/engine/bizopt/workflow/TaskManagerOperation.java`、`bizopt/file/SaveFileOperation.java`、`bizopt/system/LogWriteOperation.java`、`NotificationOperation.java`、`dde/engine/impl/RunOptApiImpl.java`；检查业务参数和日志归属 |
| 离线与 Git | `application/service/impl/ApplicationVersionManagerImpl.java`、`ExchangeManagerImpl.java`、`GitVersionServiceImpl.java` |
| shell | `locode-www/apps/locode-shell/src/locode/application.ts`、`synced-vfs.ts`、`backend-vfs.ts`、`workspace-sync-protocol.ts`、`workspace-sync-outbox.ts`、`draft-link-store.ts` |
| 文件协议与 UI | `locode-www/packages/editor-core/src/adapters/`、`packages/editor-core/src/workspace-sync.ts`、`packages/editor-plugins/api`、`packages/editor-plugins/files`、`packages/editor-ui` |
| 权限 UI | `locode-www/packages/editor-plugins/permission/src/components/MenuManagementView.tsx`、`role/RoleManagementView.tsx`、`RoleMenuPermissionTab.tsx`、`RoleApiDataPermissionTab.tsx`、`permission-state.ts` 和 host 命令适配 |
| 接口归属编辑 | `locode-www/packages/editor-plugins/gateway/src/components/GatewayDocumentConfigPanel.tsx`、`GatewayInspectorPropsTab.tsx`、`src/types.ts`、`gateway-document.ts`，以及 shell/MCP 的 API 文档读写适配 |
| 文档/资源 UI | `locode-www/packages/editor-plugins/database-er`、`apps/locode-shell/src/locode/database-resource-host.ts`、`database-resources.ts` |
| 运行入口 | `locode-www/apps/applications/src/App.tsx` 及实际菜单/页面加载适配，取消对默认入口模块和内部文件模块的假设 |
| Agent | `locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts`、`menuService.ts`、`types.ts`、runtime tools；`packages/locode-bridge/src/locodeWorkspaceAdapter.ts` |
| 数据库及说明 | `document/createTables.sql`、`document/sql/` 新增迁移文件；实施后新增 `document/platform/file-and-permission-organization.md`，更新 `document/platform/README.md`、`architecture.md`、权限规范和相关包 README |

表中后端简写路径相对 `locode-platform-core/src/main/java/net/locode/platform/`。本次不涉及 legacy Vue `packages/base`、`packages/base_vue`，也不合并 `feature/ontology` 的未上线功能。

### 10.1 实施完成后的正式开发文档

按用户要求，在本次变更完成并验证后编写 `document/platform/file-and-permission-organization.md`，标题建议为“文件与权限组织方式”。本轮只把它列为交付物，不提前创建一份把目标方案描述成已实现能力的文档。

正式文档面向后续开发，应以最终代码为准，至少包含：

1. 文件、业务对象、模块、角色授权之间的关系图，以及 applicationId/对象 ID/workspace 节点 ID/文件路径的各自用途。
2. 文档、页面、API、流程四类 MODULE_ID 的实际契约；通用模块的创建、用途、API 默认规则，以及保留的工作流变量/角色/机构/阶段组织规则。
3. workspace 文档格式和单例寻址、未归类/回收站、文件 CRUD、文档生命周期、资源文档识别规则。
4. POWER_TYPE=A/M 复用 OPT_API_ID 的数据示例、菜单与接口权限查询、权限页按 API.moduleId 分组、数据范围语义。
5. 接口编辑器归属模块设置的读写路径；人工、REST、Agent 创建与更新四类对象的默认值及事务约定。
6. 新格式离线导入导出的根配置、文件目录、对象与模块 ID 映射、重复导入身份规则。
7. 新增文件类型或写入入口时需要扩展的契约和测试；说明不再创建 `_files`/`_flow`，旧开发数据通过 SQL 整理。

同时在 `document/platform/README.md` 加入口链接，修订 `architecture.md` 和相关权限/MCP/包 README 的旧表述。验收时逐条与代码、数据库字段及关键回归对照；这份实施后说明是后续开发入口，本计划保留为决策与执行记录。

## 11. 验证与验收矩阵

### 11.1 必须验证的行为

| 场景 | 必须成立的结果 |
| --- | --- |
| 新应用创建 | 不创建应用入口模块，创建并保留通用模块；四类对象可用；无首页时运行端给出合理空状态 |
| 文档/页面无模块 | 三张表及前后端不要求 MODULE_ID；新建、读取、保存、发布/导出正常，不补内部模块或用模块判定文档作用域 |
| 接口编辑器设置归属模块 | 当前应用选项包含通用模块，保存重开及发布后归属正确；旧接口有效归属保持；无效模块被拒绝 |
| 修改 API 归属或菜单层级 | 文件路径和对象 ID 不变；API 迁到对应权限分组，A 授权和数据范围不变 |
| 移动、改名或复制文件 | 移动改名只改目录；复制生成新对象 ID，并正确处理内部引用 |
| 类别删除 | 不物理删除或回收文档/工件；有关运行依赖时阻止删除并列明原因 |
| 对象登记目录 | 创建与导入显式登记 workspace，刷新后位置一致；不生成未归类目录或读取时扫描补树 |
| 目录回收及恢复 | 目录子树、业务删除状态和 tombstone 一致；原目录丢失时恢复到根目录 |
| 普通文档 | Markdown/ER 新建、同名不同目录、改名、回收恢复均保持 docId；不区分项目文档/模块文档 |
| 资源解绑再绑定 | 按资源关联和明确生命周期规则处理文档，不依赖 MODULE_ID；未明确自动管理的历史/人工设计稿保留 |
| A/M 权限 | M 只决定菜单，A 只决定接口；数据范围与原契约一致 |
| M 记录寻址 | OPT_API_ID 中的 UUID 按模块 ID 解释，不查询或要求存在同 ID 的 API；A 仍按接口解释 |
| 菜单迁移 | 原占位授权变成 M 且 OPT_API_ID 等于 moduleId；真实 API 的范围配置保留；占位草稿和发布记录已清理 |
| 权限查询完整性 | 未加载文件、通用模块 API、仅发布 API 和公共/匿名角色均有正确结果 |
| API 归属分组 | 一个 API 只按一个有效 moduleId 分组；无明确分类的新接口归通用模块；不读写 moduleConfig 接口引用集合 |
| 流程模块语义 | f_flow_define 的 MODULE_ID、变量/角色/机构/阶段和本模块+通用模块查询保持现状；文件移动不改上下文 |
| 并发与网络中断 | 目录移动与内容修改能正确合并或报冲突；幂等重放无重复；本地 outbox 可恢复 |
| workspace 写入保护 | 普通文档全文 PUT 不能绕过 revision、回执和 tombstone 校验 |
| 回收后的运行读取 | 已回收页面/API 的读取与执行符合第 5.5 节；恢复保留身份和原授权 |
| 权限清理 | 应用/角色清理覆盖 A/M；彻底删除 API/模块分别清理 A/M |
| Agent 一次生成多类对象 | API 无明确归属时取通用模块；文档/页面无需模块，流程保留规则；结果含真实路径/对象 ID/revision，发布状态可区分 |
| 跨应用导入 | 映射对象、docId、API/流程所属模块和菜单 pageCode；通用模块不重复创建，不覆盖其他应用对象 |
| 离线往返 | 文件路径、内容、空文件、文档元数据、附属源码、根配置和对象关联一致 |
| 不支持的格式/坏包 | 旧包及未知版本明确拒绝；越界路径、大小写冲突和缺失内容被检出 |
| 重复导入新版对象 | 同一来源移动/改名再导入更新原目标；同名不同对象不合并 |
| 开发库 SQL 修复 | A/M、唯一通用模块和流程上下文引用完整；`_files`/`_flow` 已清理且各入口不再补建 |
| 正式开发说明 | 实施后交付 document/platform/file-and-permission-organization.md 并加入平台文档索引，示例和默认规则与最终代码一致 |

### 11.2 执行时的检查方式

后端先补有价值的回归：RolePower DAO/Manager 的类型隔离、迁移数据 fixtures、文档生命周期、workspace 事务与版本冲突、离线往返。沿用现有 JUnit/Spring 测试配置；迁移主键值及数据库字符布尔、唯一性行为在匹配生产版本的测试库演练，不能只用 mock 或 H2 替代真实数据库语义。

参考检查命令，具体测试类随实施产出：

```powershell
# 仓库根目录：编译与核心模块回归
mvn compile -pl locode-platform-core -am
mvn test -pl locode-platform-core -am -Dsurefire.failIfNoSpecifiedTests=false

# locode-www 目录：先运行涉及包，再扩大到共享契约检查
pnpm --filter @shenbi/locode-shell test
pnpm --filter @shenbi/editor-plugin-permission test
pnpm --filter @shenbi/editor-plugin-gateway test
pnpm --filter @shenbi/editor-plugin-files test
pnpm --filter @shenbi/editor-core test
pnpm --filter @shenbi/preview test:e2e
pnpm type-check
pnpm lint
pnpm build
```

MCP/vendor 改动按其 `AGENTS.md` 做 package check、browser-safe check、测试；修改公共导出时验证 exports。新增 E2E 覆盖文件树 + 权限设置 + Agent 提交结果展示，运行应用入口另做针对性测试。

本轮只新增 Markdown 方案，不运行上述实现测试，也不把它们标为通过。方案交付只检查文档内容、路径引用和 Git 变更范围。

## 12. 已确认决策与方案确认点

### 已由用户确定

1. workspace 是文件组织的统一来源，ModuleInfo 降级为业务类别。
2. F_ROLE_POWER **只增加 POWER_TYPE**，A/M 共用 OPT_API_ID，M 存 moduleId；不增加权限主键字段或 MODULE_ID，不修改现有主键配置。
   API ID 与模块 ID 按全局 UUID 唯一约定使用，不增加跨类型 ID 冲突处理。
3. 迁移菜单占位授权并删除占位 API；其他真实 API 授权为 A。
4. 新项目不再创建应用入口模块，继续创建并保留通用模块。
5. 文档增加 deleted/creator/createTime；F_APPLICATION_DOCUMENT、f_page_define、f_page_draft 的 MODULE_ID 取消必填，文档不再据此区分项目/模块文档。
6. API 的 MODULE_ID 用于权限设置页编排，接口编辑器增加归属模块；撤销 moduleConfig 接口引用集合设计；Agent 创建 API 无法归类时默认通用模块。
7. f_flow_define 的 MODULE_ID 意义不变，继续组织业务模块的变量、角色、机构和阶段。
8. 固定未归类文件夹；权限页面统一组织菜单与接口；离线目录和 Agent 生成同步遵循 workspace。
9. 实施完成后在 document/platform 编写文件与权限组织方式的正式开发文档。
10. 本轮只修订方案，确认后再实施。
11. 项目尚未正式上线；不再创建 `_files`、`_flow`，开发库用 SQL 修复现有数据，不要求旧客户端/接口/离线包兼容。

### 本方案采用的推荐选择，待整体确认

| 编号 | 事项 | 推荐方案 | 影响 |
| --- | --- | --- | --- |
| D1 | 菜单可见性 | 按显式占位授权迁移 M，不保留旧 API 隐式可见逻辑；开发角色按新模型配置 | 无需兼容旧菜单行为 |
| D2 | 文档身份 | 普通文档 UUID32，已有有效 ID 保留；系统单例按 applicationId+docType 确定身份，开发库一次性整理 | 文档不依赖 MODULE_ID；删除旧元组适配入口 |
| D3 | 资源文档生命周期 | 通过资源关联和显式自动管理标记识别可随解绑回收的文档，历史/人工文档无明确标记则保留 | 替代基于 MODULE_ID 的应用/模块文档判定，避免扩大解绑删除范围 |
| D4 | 开发库 workspace | 需要保留的显式树一次性整理；没有就建空 workspace，对象进未归类 | 不保留历史树读取/双写，不按模块生成文件夹 |
| D5 | 历史 API 归属修正 | 保留有效业务模块；空值、失效及确认的纯存储归属迁入通用模块，分别核对草稿与发布 | API 归属按用户已确定的 moduleId 规则整理，不改权限记录或文件目录 |
| D6 | 离线格式 | 新增根 workspace.json 与交换索引；只支持新版，回收站默认不导出 | 验证完整往返和重复导入，不维护旧包 |
| D7 | 内部模块处置 | 停止创建 `_files`/`_flow`；开发库修复引用后删除，保留唯一通用模块 | 按用户最新前提执行，无需兼容旧内部模块 |
| D8 | 回收与运行 | 回收后禁止普通读取/新执行，恢复原对象和已有发布版本；回收保留授权，彻底删除清理授权 | 统一列表、按 ID 读取、路由与缓存行为 |

这些是方案选择，不是新的执行授权。确认后从 P0 开始，先拿到真实数据盘点与迁移差异，再按阶段实施和验收。

## 13. 参考文档

- [平台总体架构](../../Description/architecture.md)
- [统一权限模型与 Agent 授权边界](../../Description/02-统一权限模型与Agent授权边界.md)
- [现有应用文档重构计划](../reconstitution/application-document-refactor-plan.md)
- [已实施的应用数据库资源绑定重构及存量保留决定](../reconstitution/application-database-resource-binding-refactor-plan.md)
- [数据范围权限配置规范](../../../dde/process/data-scope-power/08-data-scope-config-spec.md)

实施完成后，交付第 10.1 节的正式开发说明，更新总体架构中的工件与模块关系，以及权限规范中“菜单占位 API”的旧契约；本轮保留现状文档原文，避免把待实施方案误写成已实现能力。

## 2026-09-12 通用模块固定身份补充

- 通用模块 ID 固定为 `applicationId + "_common"`，仍保留 `moduleType=C`。它是确定性 ID，不再要求此特殊模块 ID 是 UUID；普通模块仍沿用原 ID 生成规则。
- 创建应用显式赋值；API 默认归属、MCP 和流程公共定义查询使用同一身份。不得为未修复的旧 ID 增加运行时兜底。
- 模块删除同时检查固定 ID 与 C 类型，任一匹配均禁止；普通模块创建不得使用固定 ID。
- 跨应用导入将源通用模块映射到目标应用固定 ID，复用已有记录，不能按名称或 sourceId 新建第二个通用模块。
- 开发库迁移需要建立旧通用模块 ID → 固定 ID 映射，同步修复 API 草稿/发布、流程定义及上下文/实例/委托、数据范围、父模块和 M 授权的 OPT_API_ID 等全部引用；A 授权目标不变。迁移前核对目标占用及列长度，不能只修改 F_MODULE_INFO 主键。此次代码修改未执行开发库数据修复。
