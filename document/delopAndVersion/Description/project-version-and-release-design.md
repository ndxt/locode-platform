# 项目版本与发布详细方案

本文依据 2026 年 10 月 2 日的仓库代码，设计项目 Git 保存与恢复、应用发布版本标记、版本 ZIP 导出，以及开发中整体/部分内容导出和选择性追加导入。范围为项目设计、过程文档、租户资源引用、模块角色与权限配置。组织用户、用户角色分配、流程实例、文件实体和业务库数据不纳入本期。用户已确认按计划推进；S01 的冻结合同见 [归档与接口](s01-archive-and-api-contract.md)，实际完成情况见 [实施进度](../process/project-version-and-release-progress.md)。方案确认不表示相关运行功能已经完成或验证。

用户明确现有 Git/版本接口未实际投入使用、没有其他调用，因此以本次目标直接重构两组接口，废弃接口及其旧合同一起删除，不维护旧路由、旧包或旧行为兼容分支。满足目标的 Git 操作、原生数据读取和导入身份转换能力优先改造复用；不满足的实现直接替换。内部旧调用与相应测试、技能、文档同步更新，不能成为保留旧接口的理由。其他正在使用的领域接口及用户数据仍按当前必要行为保护。

本次修订依据用户确认：不实现 SSH，只支持 HTTP/HTTPS 与 Token；业务文件直接位于项目根目录，保持 IDE 文件树原样；一期优先完成主链路，加入开发中复用其他项目功能模块的整体/部分导出和部分追加导入，低频高级能力列入二期。全项目 Git 保存、同项目恢复及发布快照仍为全量，单文档提交与导出/导入使用明确的部分范围。实施计划保留各步骤工作量粗估并重估新增内容。

推荐复用同一个可验证的项目归档格式：Git 保存冻结全项目当前开发状态；应用发布冻结全项目已经发布的设计定义并生成不可变 tag；指定版本 ZIP 从固定发布提交读取。开发内容交换可以直接冻结当前数据库内容，无需 Git 配置或先发布；导出和导入都可选择文件、目录及补充对象，先闭合依赖再写入目标开发态。各领域的正式发布和业务数据库 DDL 继续使用既有发布流程。

实施步骤、每个会话的交付物和验收条件见 [项目版本与发布实施计划](../process/project-version-and-release-plan.md)。本方案中的 API、目录、表和新增类均为建议契约，现状事实单独列于下文。

## 与现有总体架构的关系

背景依据为 [Locode 现有总体架构](../../platform/Description/architecture.md)，并对照其最新补充 [文件文档与权限的组织方式](../../platform/Description/file-and-permission-organization.md)、[跨工件清单与发布依赖](../../platform/Description/01-跨工件清单与发布依赖.md) 和 [数据范围配置规范](../../dde/process/data-scope-power/08-data-scope-config-spec.md)。其中历史盘点里旧模块目录、12 位文档 ID、菜单占位 API 等描述不能替代当前代码和最新文件组织合同。

本方案遵循共享平台库、topUnit 逻辑租户隔离、应用资源 R/W 授权的模型，不假设一租户一库。workspace 决定文件目录，模块决定业务与权限上下文；移动文件不修改 moduleId 或权限。文件节点 id 与领域 remoteId 分开映射，不能把路径或名称作为身份。通用模块通过应用内唯一 `MODULE_TYPE='C'` 记录取得真实 moduleId，跨项目映射为目标已存通用模块，缺失或多条时阻断；禁止按名称或生成公式替换、随机分配或删除它。新应用初始化的确定性 32 字符 ID 与应用 ID 容量合同见 [持久化合同](s01-persistence-and-operation-contract.md#24-已发现的长度差异)。

本次用户明确要求保存 workspace 中没有的对象，因此新增的是**归档包内**的固定补充目录。在线 workspace 仍遵循统一事务登记，不增加读取时扫库补树或固定“未分类”目录。恢复遇到缺节点的活动草稿时，须预览修复，明确选择目标现有目录或根目录并在同事务登记；仅正式定义存在但无活动文件的接口可作为合法基线归档，不因文件树缺项而漏掉其权限。

新项目包布局、回收站身份信息保留、独立来源映射以及取消“运行导入”是本次方案对旧离线包合同的明确调整，不宣称是现有行为。实施时同步修订上述文件组织文档第 5 节、workspace 包规范和活动调用者，不长期保留两种冲突的合同。普通文件创建、命名、singleton 身份、回收站门禁、A/M 权限仍复用现有领域规则。

一期按单主 API 实例部署实现，同步执行版本操作并保留轻量持久操作记录，建议 `ApplicationVersionOperation` 存平台主库，记录操作 ID、幂等键、阶段、冻结产物、commit/tag、结果和错误。请求超时或进程重启后，通过操作 ID 核对并由用户显式重试原操作；不建设通用后台 worker、跨进程租约或自动续跑。它不复用 `F_DDE_JOB_RUN`，不改动 timed-task-agent。版本操作记录与导入映射属于控制数据，不随项目包递归导出。

## 一期与二期范围

一期减少功能组合和自动化机制，不减少 1 至 4 类的归档完整性。复用现有领域数据读取、workspace 事务、Git 基础和前端工作台，只增加主链路必须的合同与校验。

| 能力 | 一期交付 | 二期再考虑 |
| --- | --- | --- |
| Git 配置 | HTTP/HTTPS Token、固定开发/发布分支、唯一设置表单 | 高级多仓库和分支管理；SSH 不列入任何一期或二期任务 |
| 保存与历史 | 完整开发快照、分页提交列表、固定 SHA、文件 diff 和对象数量 | 图形时间线、分支图、跨提交高级领域比较、长历史缓存优化 |
| 恢复 | 同项目全量开发态恢复，展示全部新增修改移除、保护快照 | 按对象/目录/类别的局部恢复及复杂范围组合 |
| 应用发布 | 正式定义快照、不可变 tag、状态记录、失败核对与显式重试 | 自动续跑、离线发布队列、复杂发布审批与推广流程 |
| 开发内容交换 | 整体/文件/目录子树导出；包内全部或部分内容追加当前项目，预检必需依赖、目标目录与冲突 | 复杂条件筛选、跨目标导入中心、导入时新建项目 |
| 版本 ZIP 与上传 | 固定发布版本整体 ZIP，也可仅生成其所选内容的交换包；同包在各目标分别上传 | 一次上传跨多个目标复用、批量多目标调度 |
| 同包导入不同项目 | 同一个整包或部分包分别导入 B/C，主键独立、各自引用闭合；与目录功能复用分别验收 | 不提前建设批量多目标调度 |
| 重复导入 | 同来源同目标复用映射；相同内容复用，差异默认冲突，仅明确更新所选已导入对象 | 三方合并、保存 base 正文、同目标另建副本、来源升级自动删除 |
| 全局资源 | 绑定目标已有授权资源；缺资源先通过现有配置管理创建，再重新预检 | 在导入向导中自动复制/新建字典、规则、表达式；仍禁止隐式覆盖共享资源 |
| 引用转换 | 现有明确结构化契约，完整 ID 预分配和引用闭合 | JS/SQL/Markdown AST 自动转换、动态引用推导和数据库方言迁移 |
| 并发与失败 | 单进程仓库串行、expected HEAD、DB 事务、幂等记录、手动原操作重试 | 多部署实例协调、数据库租约、后台自动恢复任务 |
| 编辑器同步 | 脏编辑/未完成保存时阻断；revision/generation 门禁、旧队列失效与重载 | 跨标签消息协作、精细保留脏标签、复杂离线队列恢复 |
| 规模与缓存 | TestDB 真实联调、100/1000 对象验证、包限额与明显扫描瓶颈消除 | 10000 对象/超大包专项、ZIP 缓存层和字节完全可重复的 ZIP |

不延期的底线是完整归档、真实项目授权、包摘要与路径检查、主键和引用准确性、不覆盖共享资源、正式快照选择、不触碰 5/6、推送结果判错及恢复后旧保存请求阻断。单实例是假设和发布条件，不是多实例安全性的宣称。

## 需要确认的业务规则

| 事项 | 推荐规则 | 影响 |
| --- | --- | --- |
| Git 保存的内容 | 当前开发定义、过程文档、完整项目配置、引用资源；补充本项目全部未删除且没有草稿的最新有效正式定义、必要精确依赖和表基线 | 不复制全部正式历史；不能用草稿伪装发布快照 |
| Git 恢复的目标 | 一期提供全项目开发态恢复，全部覆盖影响必须预览；不覆盖正式定义或执行 DDL | 局部恢复和运行环境完整回滚不进入一期 |
| 应用版本发布 | 对现有已发布内容制作发布快照、提交 Git、打 tag、记录版本；不在该按钮中批量发布草稿 | 未发布设计不会被该操作变为正式定义 |
| 部分导出 | 当前开发内容或指定已发布版本可选文件、目录及补充对象，附必要依赖并在预览中说明 | 生成交换 ZIP，不产生部分 Git 快照，不新建版本或 tag |
| 部分导入 | 从整个包选择全部或一部分，追加/合并到当前项目指定目录；不替换项目容器 | 全量包导入也不等于全项目覆盖，其他设计、配置和目录保留 |
| 租户全局资源 | 归档项目引用关系及相关资源的非敏感定义快照；恢复和导入默认绑定目标资源 | 不通过项目恢复覆盖整租户的数据与服务、字典、规则或权限表达式 |
| 导入的重复执行 | 同来源同目标复用已导入对象；内容差异默认冲突，确认后仅更新所选对象 | 保留不同项目主键独立及同目标幂等，副本与三方合并延期 |
| 删除语义 | Git 恢复全量替换并展示删除；导入不删除目标对象，不处理来源 tombstone 删除指令 | 未选内容和包中没有的目标内容均保留，不能删除第 5 类分配或实例 |
| 资源定义变更 | 导入只绑定已有授权资源；缺失时先在现有配置界面创建后重试 | 不建设包内资源创建流程，不静默覆盖同名共享资源 |
| 工作区与缺失节点 | 保留 workspace 的有效结构信息；数据库对象未登记为文件时放固定补充目录并报告 | 不再因缺 workspace 节点导致全项目无法保存，也不默默丢失对象 |
| 配置归属 | `gitConfig` 专用于 Git 配置；现有混入的运行设置一次性迁移到 `appSetUp` | 迁移保留用户数据，同时更新所有活动调用方，不保留双读双写兼容分支 |
| 发布成功标准 | 指定远端已具有预期 commit 和 tag，数据库版本记录完成 | 离线或推送失败显示待同步，不能显示已发布 |

以上规则需要在开始实施前确认，尤其是“研发恢复”和“运行回滚”的边界。本期可以完整归档 1 至 4 类信息，但在不操作 5 和 6 的前提下，不能保证一次数据库写入就让任意历史版本立即成为可运行环境。例如，只回写 `MetaTable` 不执行 DDL 会制造与真实业务库不一致的元数据。

## 数据范围与归属

### 归档清单

| 类别 | 实际对象及关系 | Git 开发快照 | 应用发布快照 | 恢复或导入原则 |
| --- | --- | --- | --- | --- |
| 页面 | `PageDraft`、`PageDefine`、页面定义、React 页面源码模块 | 当前草稿；本项目未删除且无草稿的最新有效正式定义全部补充归档 | 只取正式 `PageDefine`，含对应源码 | 写开发态并重写声明的跨对象引用 |
| 接口 | `OptApiDraft`、`OptApiInfo`、编排定义、参数与元信息 | 当前草稿；本项目未删除且无草稿的最新有效正式定义全部补充归档 | 只取正式接口，不按草稿修改标志筛选 | 写草稿，不立即调用发布方法 |
| 流程 | `FlowInfo`、节点、流转、精确版本依赖 | 草稿版本 0；无草稿的未删除对象补最新正式版本，另收必要精确引用，不复制全部历史 | 按已发布记录取最新版本；不因状态值或缺少可运行起点筛掉历史内容 | 写目标流程草稿，局部节点身份按领域规则处理；不迁移实例 |
| 流程模块上下文 | 角色定义、变量定义、阶段定义、机构表达式定义 | 全部项目模块及公共模块定义 | 当前配置冻结，标明无独立发布态 | 重写模块归属；机构表达式是设计，组织机构记录不导入 |
| 表结构 | `TableStruct` 设计、`MetaTable`、`MetaColumn`、`MetaRelation` | 相关设计草稿和可获得的正式基线分层归档 | 表和字段、关系以正式元数据为准 | 导入为表设计草稿；正式基线作为来源说明，不伪造目标库事实 |
| 过程与文档 | `ApplicationDocument` 的 plan、requirement、tableDesign、ontology、workspace、testStats 及合法扩展类型 | 完整正文、类型、归属、结构和非敏感扩展字段 | 普通过程文档冻结当前内容并标记 current；不宣称已发布 | workspace 由结构化导入处理；其他文档保留类型和正文 |
| 本体正式定义 | `OntologyDefine`，以及正式定义的依赖版本 | 草稿文档与正式基线分别保存 | 需要正式本体的依赖取有效不可变正式定义 | 映射 scope 后重算存储身份；导入草稿并重新审核，正式依赖索引后续发布重建 |
| 数据与服务 | `ApplicationResources`、相关 `DataService` 非敏感描述 | 只归档被项目关联或设计显式依赖的资源 | 相同范围，按发布依赖计算 | 映射到目标租户已有授权资源，连接凭据由目标环境保管 |
| 数据字典 | `DataCatalog`、`DataDictionary` 及项目引用 | 相关字典及其必要父子条目 | 相同范围 | 保留业务条目代码语义，映射已有类别；缺资源先在现有管理界面准备 |
| 规则与权限表达式 | `DataCheckRule`、`RoleFormula` 及项目关联 | 相关定义与依赖，不取全租户 | 相同范围 | 绑定已有授权定义；不在导入过程中覆盖或创建共享资源 |
| 项目配置 | `ApplicationInfo` 的可移植业务设置、模块树 `ModuleInfo` | 当前配置 | 当前配置，标记 current | Git 恢复按全量合同；追加导入不覆盖目标 ApplicationInfo/全局运行设置，只合并所选模块及必要配置 |
| 角色与权限 | 应用作用域 `RoleInfo`、`RolePower`、`OptDataScope` | 完整角色及接口权限 A、菜单权限 M、数据范围 | 当前配置 | 映射角色、接口、模块、数据范围；不导入 `UserRole` |
| 项目语言资源 | `I18nMessage`，主键 applicationId 与 msgKey | 项目完整语言资源 | 当前配置冻结 | applicationId 映射目标，msgKey 保留业务语义，冲突按预检处理 |

“正式”必须由各领域的正式存储与状态规则判定。页面和接口不能因为存在草稿且标志为已发布，就把草稿内容放入发布包；流程不能仅凭版本大于零而忽略禁用或失效状态。表结构要从正式元数据导出完整字段、索引、视图及关系，不能从 ER 画布的展示文本推导结构。

### 项目相关性的计算

1. 从项目所属页面、接口、流程、模块、角色、数据范围、文档以及 `ApplicationResources` 关联出发，生成对象集合。
2. 由领域适配器提取明确的依赖，包括表、关系、资源、字典、规则、权限表达式及本体定义。ER 文档引用是其中一个入口，不能作为唯一表清单。
3. 按类型和作用域去重，扩展必要依赖直至集合闭合。项目默认数据库也不能成为导出该数据库全部业务表的理由。
4. 记录共享表与静态引用事实；Git版本保存/恢复/正式版本标记不以业务依赖完整性判定正文是否合法。跨项目交换和导入另核对所选依赖与目标授权。

租户全局资源的“归档定义”和“恢复全局资源”是不同操作。包保留关联类型 R/W、默认数据库标识、类型、名称、定义摘要与校验值，导入时重新检查目标授权。不能照搬源项目 W 权限扩大目标项目的资源写权限。

字典或元数据字段中的常量配置、应用业务助手政策、API 定时触发定义等按其权威实体配置随归档冻结；不导出助手聊天、调度执行记录或业务治理表内容。系统和租户内置角色、字典、规则属于外部依赖，不复制为目标项目私有定义。`I18nMessage` 已存在于资源域而现有版本入口未覆盖，纳入本期配置完整性清单。

### 明确排除项

组织机构、用户、租户成员、项目开发成员、IM 群与聊天、`UserRole`、用户个人设置、流程实例、任务、运行日志、业务表记录、文件库记录和实体附件不随包迁移。`gitConfig`、Git token、SSH 私钥、数据库密码、第三方认证凭据也不进入 Git 或 ZIP。

React 源码和文档正文属于设计内容，必须导出；文件库中的上传文件属于本期排除项。页面、文档或配置引用运行文件时，包只列外部文件依赖及可供定位的非敏感描述。目标导入可绑定已有文件，必要文件缺失须展示并阻止把该项目误标成已就绪，不能通过恢复附件功能绕过范围约束。

回收站条目的身份和 tombstone 可随开发快照保留，已删除对象的正文默认不归档；发布包不包含回收对象。此规则不承诺从 Git 找回在首次 Git 保存前就已删除的正文。对象原有创建人与时间可作为来源说明保存，目标操作人与审计时间由服务端生成，不导入账号记录。

## 现有代码核对

以下结论来自静态代码与现有测试源码。审计未运行版本接口、真实导入或远端 Git；S01 后续新增的合成合同校验也不能代替运行功能测试。“有测试”不等于“已经通过验收”。

| 位置 | 当前行为 | 与需求的偏差及处理 |
| --- | --- | --- |
| `GitVersionController.java:25–104` | `/app/git` 提供单对象 history、content、diff、rollback、commit | 缺项目完整保存与数据库恢复入口；改为项目快照控制器 |
| `GitVersionServiceImpl.java:96–105` | rollback 读取旧对象并产生 Git 新提交 | 没有恢复在线数据库草稿，不能作为项目恢复实现 |
| `WorkspaceVersionArtifacts.java:63–75` | 根据参数选草稿或正式页面、接口；流程选最大正版本 | 可复用领域编码，但正式流程选取需按领域状态核对 |
| `WorkspaceVersionArtifacts.java:81–98` | singleton 文档排除；DB 对象缺 workspace 节点报错 | workspace/testStats 扩展内容可能缺失；增加固定目录与缺节点报告 |
| `WorkspaceArchive.java:24–25,92–95` | portable workspace 仅保留选定节点字段；工件索引记录校验值 | 原 workspace 的额外有效结构信息被简化；根资源配置文件未统一进入完整文件清单 |
| `WorkspaceArchive.java:99–131,150 起` | React 源码分文件；校验路径、文件与工件内容 | 可复用路径安全、源码处理和校验思路；升级为统一项目包契约 |
| `ApplicationVersionManagerImpl.java:243–245` | 直接导出 `ApplicationInfo` | 会携带 `gitConfig` 和运行关联字段；使用明确的可移植 DTO 白名单 |
| `ExchangeManagerImpl.importApplicationInfo`、`importFlowContextDefines` | 前者整体更新应用配置，后者清空模块上下文后重建 | 追加导入不能直接沿用；只新增或明确更新所选对象/上下文条目，未选配置保留 |
| `ApplicationVersionManagerImpl.java:269–274` | 规则、权限表达式按 topUnit 导出 | 带入整租户无关资源；改为关联与依赖闭合 |
| `ApplicationVersionManagerImpl.java:282–299,904 起` | 导出模块上下文；表集合来自 ER 文档引用 | 表设计覆盖不完整；建立统一依赖集合 |
| `ApplicationVersionManagerImpl.java:300–329` | 导出文件夹、文件记录并复制附件 | 超出本期第 5 类范围；项目版本入口移除此行为 |
| `ApplicationVersionManagerImpl.java:332–356` | 创建 commit、ZIP、版本记录 | 未打发布 tag，缺跨 DB/Git 失败状态与恢复机制 |
| `ApplicationVersion.java:19 起` | 保存 D/P、commit、备份位置、mergeStatus 等 | 缺 tag、包版本、摘要、发布状态、幂等与来源标识 |
| `ApplicationVersionManagerImpl.java:501 起,558 起` | 导入草稿后可立即发布页面、接口、流程 | 未能整体恢复运行环境；本期统一开发态导入，去掉立即发布入口 |
| `ApplicationVersionManagerImpl.java:825–889` | 正式表导出导入为草稿，不直接执行 DDL | 此边界合理，应在接口、UI 和验收中明确 |
| `WorkspaceVersionArtifacts.java:129 起` | workspace 锁、预分配 ID、archiveSources、工件和目录提交 | 可复用同事务提交与预分配；映射应覆盖所有 1 至 4 类对象并显式隔离来源 |
| `WorkspaceReferences.java:12–88` | 按字段名递归改引用，缺映射时保留原 ID | 比全文替换更安全，但会误判同名普通字段，也可能漏引用；改为领域路径契约并校验闭合 |
| `ExchangeManagerImpl.java:406,528,605` 的导入方法 | 字典、规则、表达式按 sourceId 后同名查询兜底 | 同名资源可能被错误覆盖；改为有来源命名空间的映射和显式资源绑定 |
| `OntologyDefine`、`OntologyDependency` | 存在正式快照与最新依赖索引 | 当前版本主入口没有归档正式本体；不能用 ontology 草稿文档替代正式定义 |
| `RoleInfo`、`RolePower`、`OptDataScope` | 项目角色、A/M 权限与数据范围已存在 | 当前版本入口没有完整导出导入这些配置 |
| `GitRepoManagerImpl.java:283–306,427–442` | 重写受控目录；旧恢复 hard reset 后强推 | 缺锁和预期 HEAD；删除历史并可能覆盖远端。替换为隔离 staging 和前进式提交 |
| `GitRepoManagerImpl.java:679–733` | pull 失败记录日志；部分 push rejection 被格式化；存在 force push | 必须明确检查 ref 更新结果，失败不得作为成功继续；正常流程禁止强推 |
| `GitRepoManagerImpl.java:73–104,805 起` | token HTTP 认证、配置解析；还接受 SSH URL | 保留 HTTP Token 路线，移除 SSH URL 假支持，补明确初始化契约 |
| Git 控制器授权与项目读取 | 请求可提供 topUnit，服务随后读取 applicationId | 授权必须以实际项目租户为准，不信任请求中的租户或包中的归属 |
| `ApplicationController.java:155`、`ApplicationInfo.java:44–46` | 项目信息直接返回实体，gitConfig 无专用秘密读写 DTO | 必须避免凭据随普通项目读取返回 |
| 前端 app-settings | README 写有版本职责，实际界面没有版本页或按钮 | 新建版本发布工作台并修正 README，不虚构旧页面清理任务 |

相关 Java 路径位于 `locode-platform-core/src/main/java/net/locode/platform/application/` 下的 `controller/`、`service/impl/`、`utils/`、`po/`；本体位于 `ontology/`，角色位于 `system/po/`，权限与数据范围位于 `dde/po/`。上述行号是本轮代码位置，实施时以类和方法为稳定定位。

现有 `GitVersionPackageTest`、`WorkspaceVersionPackageTest`、`WorkspaceVersionArtifactsTest` 为可复用测试基础，涵盖本地 Git 文件替换、workspace 工件及部分导入映射。需新增完整范围、角色权限、本体、资源映射、多来源导入、失败回滚、并发、远端拒绝和 tag 验证，不能仅依赖已有单对象或包测试。

## 统一项目归档格式

### 文件目录

项目根目录严格保持 IDE 文件树的目录层次、文件名称和位置，不额外添加固定 `workspace/` 目录，不按页面、接口、流程或文档类型重新分组。例如，IDE 的“订单业务”目录里混放需求、页面、接口和流程，Git 中也在同一个“订单业务”目录下。数据库中的设计、文档和配置直接序列化为原生 JSON；不转换页面、接口或流程格式，不拆 React 源码和 modules。原生正文中的 Markdown、源码、字符串、null 和业务数组保留。目录层次和显示名称按 IDE 树定位，JSON 文件使用明确的 JSON 扩展名。

`WorkspaceFilePaths.paths` 按节点的 parentId、name 和 fileType 计算规范相对路径；Agent `@`、IDE 和项目归档使用同一目录层次。Git/ZIP 保存原生数据库 JSON，因此 `.md`、`.page.tsx` 等非 JSON 文件名追加 `.json` 后缀；已经是 `.json` 的路径不变。例如 Agent `@订单业务/订单.page.json` 对应 Git `订单业务/订单.page.json`，`@公共资料/说明.md` 对应 `公共资料/说明.md.json`。

系统信息放 `.locode/`，包清单位于根目录 `manifest.json`；这两个名称属于 workspace 根节点保留名，大小写变体同样禁止。对应关系为 `Git 相对路径 = IDE 规范相对路径 + 必要的原生 JSON 后缀`，manifest 的 files 与对象 locations 使用相同路径。仓库或分支承载一个项目快照，manifest 声明来源项目身份。

```text
manifest.json
订单业务/
  订单需求.document.json
  订单.page.json
  提交订单.api.json
  订单审批.flow.json
  订单模型.ontology.json
报表中心/
  销售报表.page.json
  查询销售.api.json
公共资料/
  业务库.db.json
.locode/
  workspace.json
  application.json
  documents/supplemental/<docType>/<portableKey>.json
  orphans/<kind>/<portableKey>/...
  design/tables/draft/<portableKey>.json
  design/tables/metadata/<portableKey>.json
  design/relations/<portableKey>.json
  ontology/published/<portableKey>/<version>.json
  resources/bindings.json
  resources/services/<portableKey>.json
  resources/dictionaries/<portableKey>.json
  resources/rules/<portableKey>.json
  resources/formulas/<portableKey>.json
  config/modules.json
  config/roles.json
  config/permissions.json
  config/data-scopes.json
  config/flow-contexts.json
  config/i18n.json
```

业务目录完全由 IDE 决定，上面的“订单业务”“报表中心”“公共资料”不是系统自动创建目录。RELEASE 包也不按类型重排目录；尚未发布的文件从该提交正文清单排除并报告，保留其余文件的原路径和目录层次。

系统目录是建议，不要求每个包都有全部侧文件。DRAFT 以当前开发内容为主，不保存页面/API/流程的全部正式历史；补齐本项目全部未删除且没有草稿的最新有效正式定义，不以是否被配置引用作为收集条件；旧版本只按必要精确依赖补充，并保留必要表基线。RELEASE 的可见页面/API/流程取正式定义，表取正式元数据；无独立发布机制的配置与文档按冻结时点标为 `current`。模块、角色、数据范围等一期使用聚合 JSON 文件，复用现有导出逻辑，不为了逐对象文件拆分增加一套存储模型。

`.locode/workspace.json` 保存 ApplicationDocument 封套，其 `docContent` 在归档中是结构化 JSON 值，直接读取 `docContent.fileTree` 定位目录；数据库 `DOC_CONTENT` 仍存 JSON 字符串。所有非 plan/requirement 的文档在采集时把 docContent 解析为 JSON 值，恢复/导入写回数据库前再序列化为字符串；plan/requirement 保持 Markdown 原字符串。归档统一 PrettyFormat，不保证这些 JSON 文档原外层字符串空白、缩进和属性顺序的字节形式。manifest 记录对象、真实主键、文件位置和状态，singleton workspace 不重复导出。浏览器本地 outbox 不在数据库归档范围；导入或恢复落库时重新生成目标同步控制状态，不能重放来源待执行命令。testStats 是可重新计算的开发测试统计缓存，明确记录为排除项；测试设计仍归档。

在线目录的事实来源是数据库 `F_APPLICATION_DOCUMENT` 中当前项目 `DOC_TYPE=workspace` 的单例记录，`DOC_CONTENT` 中的 `fileTree.nodes` 保存节点 id、parentId、name、fileType 与 remoteId；规范路径从这些字段计算，不把 manifest 当成另一份可编辑目录。`.locode/workspace.json` 是该记录在版本中的原生快照。`.locode/workspace-nodes.json` 是同次采集的节点清单，用于目录/file-node 对象索引和部分包裁剪；它不取代数据库中的工作区文档。

`manifest.json` 在采集时由同一组工作区节点和领域定义生成，作为 Git 提交根文件与 ZIP 根文件保存，没有独立的数据库 manifest 表或可编辑的 manifest 列。冻结操作包保存在 `${app.repoDir}/project-version-artifacts/operations/<operationId>/<kind>.zip`；数据库 `F_APPLICATION_VERSION_OPERATION` 记录 ARTIFACT_KEY、CONTENT_DIGEST、CHECKPOINT_JSON 与操作回执，`F_APPLICATION_VERSION` 记录发布 commit、tag 和摘要。RESTORE 的数据库已应用检查点还在 `CHECKPOINT_JSON.restoreAppliedArchive.zipBase64` 冻结包含manifest的压缩原生ZIP，作为断点恢复和Git补提交的内部证据，避免完整树文本多次转义造成大SQL；它不是在线目录的另一份事实来源。一致性依靠数据库一致性采集、项目 revision/generation 复核、冻结包摘要和文件 bytes/SHA256 校验；读取历史版本固定到 commit SHA，恢复/导入在平台事务内一起更新正文、目录与修订号。在线编辑读数据库当前工作区，历史查看读对应提交的 manifest 与原生快照，两者各自表示明确的时点。

缺文件节点的数据库对象放 `orphans`，内容同样直接使用原生数据库 JSON。活动草稿恢复时须在预检中明确修复到目标现有目录或根目录并保证对象/节点一致；仅正式基线不强制创建活动节点。修复使目录结构不同于来源异常数据时，报告该差异，不宣称目录按字节恢复。不得为修复目录改变业务 ID 或静默覆盖同名文件。合法过程文档缺节点也不能被排除。

固定目录采用稳定 portableKey 命名，名称变化不改变身份。workspace 路径使用真实目录名称、文件显示名称及原生 JSON 扩展名；同一路径在 Windows 大小写折叠后冲突、文件与目录冲突、保留系统目录名冲突均在预检时报错。

### Manifest 与对象索引

`manifest.json` 至少包含：

| 字段 | 含义 |
| --- | --- |
| `formatVersion` | 项目包唯一版本契约，建议从新契约版本 2 开始，旧包不做自动兼容 |
| `sourceProjectIdentity` | 来源项目持久化身份，与显示名称无关 |
| `sourceApplicationId`、`sourceTopUnit` | 来源说明；不能作为目标写入授权依据 |
| `snapshotType` | `DRAFT` 或 `RELEASE` |
| `packageScope` | `FULL` 或 `PARTIAL`，只声明保存范围；全量 Git 保存、恢复与发布要求 FULL，单文档提交及交换包允许 PARTIAL；FULL 不保证业务配置和依赖已经可用 |
| `selection` | 选中的节点/typed objectKey、自动纳入的必要依赖、用于展示路径的祖先；FULL 无选择裁剪 |
| `captureRevision` | 数据库一致性快照对应的项目修订号与相关资源摘要 |
| `contentDigest` | 业务内容摘要，覆盖全部侧文件清单、对象状态和依赖；排除捕获封套 createdAt/createdBy/captureRevision 和自身摘要字段 |
| `files` | 全部受控文件的相对路径、字节数、类型、SHA256；排除 manifest 本身的文件摘要循环 |
| `objects` | 类型、作用域、portableKey、来源数据库键、内容状态、索引路径 |
| `dependencies` | 项目内精确引用、租户资源引用、外部文件依赖与缺失诊断 |
| `coverage` | 各领域数量、补充目录对象、排除项及原因，禁止无理由漏对象 |
| `createdAt`、`createdBy` | 来源操作审计，不作为目标用户实体 |

包内不存自身 Git commitId，避免生成提交哈希时出现自引用。commit、tag 与版本记录的关系保存在 Git 提交/tag 元信息和数据库中；ZIP 下载响应可单独返回来源 commit。全包摘要覆盖全部侧文件，不能只校验 workspace 文件。

不再创建 artifact-index 或页面/接口/流程格式转换封套。每个 definition 直接指向原生 JSON 文件或聚合文件中的原生条目；Git 存储只处理文本字节，获取固定提交返回同一文件树。跨项目导入才解析原生正文并替换明确的主键及引用。

Git保存是数据库内容的忠实版本，FULL/PARTIAL只表示范围，不保证业务依赖与配置已经可用。完整appSetUp JSONObject直接进入项目正文，未知扩展和旧字段类型不删改。Git与ZIP文件交换使用统一存储校验入口：清单、文件摘要、路径、来源身份、原生主键和JSON/docContent形状仍严格校验；引用提取只记录manifest元数据，不判断Git保存、恢复或正式版本标记是否合法，Git计划不展示接口开发诊断。发布版本取已发布定义，RELEASE不允许DRAFT正文，创建tag不替代领域发布。CURRENT/RELEASE文件交换只校验归档格式；跨项目模板导入在独立转换流程中证明目标绑定、权限和必要引用；版本保存成功不能代替跨项目应用的可执行判断，不修改业务授权或运行保护规则。

### 可重复生成与完整性

JSON 对象键、对象集合、文件列表按契约排序；有业务意义的数组顺序原样保留。使用 UTF8；生成规范 JSON 使用 LF 与固定格式，原始源码、Markdown 和原生正文保留原字节换行；不把查询返回顺序或当前时间写进业务正文。contentDigest 覆盖 snapshotType、packageScope、规范化 selection、files 清单、objects、dependencies、coverage 和来源项目身份，全部侧文件字节通过清单内 SHA256 校验；捕获封套不影响业务摘要。读取时同时核对 manifest 结构、各文件摘要和记录中的 contentDigest。一期不增加独立封套摘要和 ZIP 缓存键体系，相同业务内容复用已有快照/提交。

路径校验拒绝绝对路径、盘符、`..`、符号链接、大小写重名及重复 ZIP entry。manifest 精确列出包内容，不接受多余未知文件；清单结构、路径、字节数和摘要不符时阻断。Git 保存与读取不调用业务格式转换器；导入执行另外验证原生字段、领域归属、必需引用与目标权限，不满足时不能跳过后报告成功。每个文件摘要只证明内容一致，不能证明来源可信，写入仍需权限和领域校验。

## Git 配置和仓库操作

### 配置合同

继续使用 `ApplicationInfo.gitConfig` 存 Git 配置，冻结字段如下。Git Token 统一由 Centit 框架 `SecurityOptUtils.encodeSecurityString(token, "aescbc")` 加密、`SecurityOptUtils.decodeSecurityString(ciphertext)` 解密，服务端设定 `encryptionVersion=CENTIT_AES_CBC_V1`。密文直接归本项目 gitConfig，不增加凭据引用表或 Git 专用加密密钥配置。专用 DTO 只返回凭据状态，普通项目读 API 不输出原始秘密字段。

```json
{
  "configVersion": 2,
  "enabled": true,
  "repositoryUrl": "<Git 仓库的 HTTP(S) clone URL>",
  "authType": "TOKEN",
  "encryptionVersion": "CENTIT_AES_CBC_V1",
  "tokenCiphertext": "<仅后端保存的密文，不进入响应或归档>",
  "developmentBranch": "development",
  "releaseBranch": "release",
  "tagPrefix": "v",
  "authorName": "<提交作者名>",
  "authorEmail": "<提交作者邮箱>"
}
```

用户已明确不需要 SSH。本方案只实现 HTTP/HTTPS Token，不提供传输方式选择器、SSH URL、密钥配置或主机校验，也不将 SSH 排入二期。`repositoryUrl` 仅接受 HTTP/HTTPS clone URL；分支、tag 前缀必须校验，不接受工作区本地路径，也不由浏览器指定服务端 checkout 目录。

每个 Git 配置只服务当前项目，默认开发分支为 `development`、发布分支为 `release`、Tag 前缀为 `v`，不拼接项目代码。专用 Git 配置响应不展示项目身份；数据库内部项目身份仍用于权限和归档归属校验，不作为 Token 加密的 AAD。修改默认值不会覆盖用户已保存的自定义分支与 Tag 前缀。

测试仓库页面为 `http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo`。用户指定测试项目 `TestDB`，入口为 `http://localhost:5173/?id=TestDB`。S02 已用授权 Token 只读核实 GitLab 项目 703 的 HTTP clone URL 为 `http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo.git`，默认分支 `main`；读取验证不证明受保护分支/tag 可写。后续通过受保护的后端配置流程设置 Token，不在文档保存明文或密文。页面地址不能直接当 clone URL，原提供的 SSH 地址不用于实现或测试。用户允许仓库不可达时跳过远端验证，只有实际访问 Git 的必要时刻才检查或重连 VPN。

设置保存采用专用 DTO 和配置 revision，读返回 `hasCredential`、认证类型、非敏感地址及验证状态；凭据写入、保留、替换、删除是明确操作，空字符串不代表覆盖原秘密。非空密文的旧 encryptionVersion 不解密、不自动迁移；即使禁用 Git，`KEEP` 仍拒绝为凭据不可用，远端访问也拒绝。用户须用 `REPLACE` 重新提供 Token，或同时设 `enabled=false` 并用 `CLEAR` 清除。`hasCredential` 仅表示有非空密文，不证明旧凭据可用。框架使用内置 key/IV；本合同不承诺 AES-GCM 认证标签或项目身份绑定。普通项目信息输出不含原始 gitConfig 凭据。运行设置的一次性迁移见实施计划，禁止 Git 表单全量覆盖整个项目 JSON。

### 仓库与并发

一期只允许一个主 API 实例执行版本操作。按实际租户和项目管理仓库缓存与 staging，同一物理仓库使用进程内串行锁，共享仓库不能仅按 applicationId 锁定。expected HEAD 和普通 push 防止外部远端变更被覆盖。多实例、跨进程锁和租约放二期，启用多实例前不得将一期进程内锁描述为集群安全。

每次写入先 fetch，记录预期远端 ref 和本地 HEAD。基于预期父提交在隔离 staging 写完整受控树，校验后创建提交，更新 ref 时再次检查父提交与锁有效性。禁止 hard reset 后 force push；发现远端分叉，返回冲突及差异，用户先同步并明确重新生成计划。

快照树只删除自身上版 manifest 管理的文件，不扫描删除同仓库其他项目文件。第一次初始化、空仓库、远端已有文件但无 Locode manifest、切换分支、远端 tag 已存在均有明确分支处理；非 Locode 目录不得自动接管或清空。从 Git 读取时先按 manifest 提取受控项目文件，再交统一包 reader；仓库里允许保留的无关文件不混入 ZIP，也不被误认为包内额外文件。

读历史、固定 commit 文件树、diff、下载均不 checkout 改共享分支。一期使用普通分页、日期过滤和固定 SHA 详情；用户按时间找到提交后选定完整 SHA。提供文件增删改和文本 diff，不做图形分支历史、复杂游标缓存或高级领域差异。

检查 push 每个 ref 的结果，并验证远端 commit/tag。远端无权限、网络失败、分支保护拒绝、非快进和 tag 冲突是不同错误，不允许只写日志继续报告成功。

## 项目 Git 保存与恢复

### 全量保存

1. 按 applicationId 查询实际项目与租户，检查项目开发权限与 Git 操作权限。
2. 在统一数据库一致性读边界内收集 1 至 4 类对象；同库使用可支持的一致性事务，资源变更通过摘要复核。Git 网络请求不占用该读事务。
3. 输出预览，显示各领域数量、未登记对象、必要正式补充定义、外部依赖、排除项和当前 Git 父提交。
4. 用户发起保存时传预览 planId、项目 revision、预期父提交、说明与幂等键。重新验证预览绑定的内容摘要，变化时要求刷新。
5. 在隔离目录写统一包，读取校验一次，再建立 Git commit。
6. 明确区分本地已提交与远端已同步。推送失败保留可重试操作记录；不能再次采集最新 DB 内容覆盖第一次保存的内容。

全量保存是项目整体 FULL 版本，不接受交换包的 SELECTED 范围；对象历史按同一项目提交中 stable objectKey 过滤。单文档提交复用同一套 manifest 与原生正文布局，形成明确的 PARTIAL 开发版本。

### 当前文档提交

控制台版本页签以“刷新历史”为主按钮，“创建版本”为普通操作按钮。宿主先保存当前文档，后端从当前开发分支父提交构造新归档，只更新所选 page/api/flow/document 的已保存正文与必要目录元数据，保留其他已提交正文原字节。首次提交无需全项目 Git 基线；未提交的依赖报告为诊断，不自动扩大提交范围。每个请求冻结项目修订、代数、配置与父提交，通过 SNAPSHOT 操作回执保存原包并支持核对及重试；配置远程服务时自动推送，结果区分 LOCAL_ONLY 与 REMOTE_VERIFIED。正文与路径未变化时复用原提交。

新单文档归档是 PARTIAL，不包含完整工作区单例文档，不能用于全项目恢复或直接发布 tag；无变化时保留原提交及其包范围。后续全量 snapshot 从数据库重新冻结完整开发态，形成 FULL 归档。单文档与全项目历史查看均按固定 commit SHA 的统一 manifest 读取。

### 数据库恢复

```mermaid
flowchart LR
  A[选择 commit SHA] --> B[验证来源身份与存储完整性]
  B --> C[预览新增 修改 移除和保护冲突]
  C --> D[冻结旧保存队列并核对 revision]
  D --> E[备份目标研发状态]
  E --> F[事务恢复并递增 generation]
  F --> G[提交后刷新宿主]
  G --> H[记录恢复来源并创建新 Git 提交]
```

一期只提供全项目开发态恢复，预检展示页面、接口、流程、文档、表设计、模块、角色权限、资源绑定的全部新增、修改、移除及共享或运行保护冲突，不增加按对象或类别选择 scope 的界面和算法。

同项目恢复只接受全量 FULL 快照，保留现有项目 ID、租户、合法对象主键及原文件节点身份，包内来源身份必须与目标匹配。源对象已硬删除时，仅在证明原键未被其他作用域占用后才能恢复原键，否则生成明确冲突；跨项目包进入导入流程，不作为同项目原键恢复。

Git负责原样保存和同项目恢复。DRAFT恢复使用version storage读取固定源版本、冻结当前保护快照和已应用检查点；身份、权限、JSON/工作区结构、路径和文件摘要、原键归属以及HEAD/revision/generation/configRevision并发事实仍严格校验，不执行接口字段值、引用完整性或配置类型检查。appSetUp完整替换为历史JSONObject，含未知扩展、旧类型、空对象和null；顶层Git凭据、IM运行身份和项目计数器不随归档重放。非Markdown docContent经明确codec序列化回数据库字符串。引用提取只记录静态元数据，不判断Git保存/恢复/正式版本标记是否合法，Git计划不展示接口开发诊断；CURRENT/RELEASE内容交换与导入继续采用迁移和目标绑定预检。

开发定义、过程文档、模块配置、角色权限、项目资源绑定和 workspace 在同一数据库事务中生效。表结构恢复只回写TableStruct草稿原内容与状态，不查询或对比正式表元数据，不发布或执行DDL；接口、页面、流程同样只回写草稿，不替换正式版本。共享表草稿影响其他项目或待移除角色仍有 `UserRole` 引用时，阻断整次恢复并解释原因，不能级联删除分配记录或悄悄保留对象后报告完整恢复成功。一期不为绕过阻断增加局部恢复模式。

恢复前记录目标研发状态的不可变备份与目标 revision。失败时数据库事务回滚；成功后缓存按页面、接口、本体、权限及资源类型刷新，并生成恢复审计。Git 保存或推送随后失败不能把已经成功的 DB 恢复报告为未执行，应显示 `DB_APPLIED_GIT_PENDING` 并按同一恢复结果重试。

所有设计与配置写入路径需识别项目 `generation`。内容写入、revision/generation 递增、来源映射和数据库操作回执在同一平台数据库事务提交，提交后才失效缓存或返回成功。generation 随会话/Outbox 任务创建时持久化，后端拒绝缺失或过期的写请求；不能获取新 generation 后把旧任务重新贴标回放。既有未标记队列先备份并失效，不增加兼容绕过。

一期执行前发现脏标签、正在保存、未同步队列或冲突就阻断，让用户通过已有保存/同步或导出功能处理。确认干净后冻结当前项目写入，恢复/导入成功则失效旧队列并重载 workspace、VFS/DraftLink。其他旧标签页请求由后端 generation 门禁拒绝；不新增跨标签协同或精细保留脏标签机制。只调用文件树 refresh 不足以完成恢复同步。

## 应用发布版本与 tag

### 发布快照选择

发布版本标记先进行只读预检：读取已经发布的正式页面、正式接口、有效正式流程和正式表元数据，文档及无独立发布机制的配置取本次冻结的当前内容。使用version storage核对身份、JSON/路径/摘要与FULL正式范围，不重新检查接口参数值、配置类型、引用完整性或旧业务诊断。字段校验和业务发布属于各领域编辑器与发布入口，Git标签记录已发布内容。

有草稿修改的对象仍可以用其既有正式版本创建发布标签。预览显示“正式版本内容”和“仍有草稿修改”，但不调用“发布所选”。正式流程的精确静态历史引用记录为元数据，按真实正式源选择采集，不用最大版本改写正文，也不据未解析业务引用阻止Git版本标记。流程状态与生效版本选择复用工作流领域规则，并补专门测试。

版本标签为项目内唯一用户标签，不强制语义化版本；生成 tag 时进行 Git ref 合法性检查并使用项目命名空间。建议使用注释 tag，包含版本记录 ID、内容摘要、发布者、时间与说明。只有同一幂等操作或版本记录，且预期 commit、tag 对象和操作标识全部匹配，才可复用已有同名 tag；其他同名 tag 即使业务树内容相同也报冲突。已发布 tag 不改写、不强推、不因删除 UI 记录而删除远端历史。

### 发布状态与失败恢复

新增轻量持久操作记录，将业务版本记录和远端动作分开。`ApplicationVersion` 增加 formatVersion、contentDigest、tagName、tagObjectId、状态、发布时间与 operationId。版本标签和操作幂等键使用数据库唯一约束，不能仅在 Java 中先查后插。不增加发布审批、撤回推广或自动排队状态。

```text
PREPARING -> SYNC_PENDING -> RELEASED
任意未完成步骤 -> FAILED（记录确切已完成步骤与可重试原因）
```

具体执行顺序为：保留幂等操作意图及版本标签；采集并验证正式快照；建立本地 commit 与 tag；记录 commit、tag、摘要；推送并检查远端实际 ref；最后将版本标为 RELEASED。本地提交和打 tag 分别属于操作 phase 的 LOCAL_COMMITTED/TAG_CREATED，不另设版本 LOCAL_READY 状态。版本状态与操作 state/phase 分开，详见 [持久化与操作合同](s01-persistence-and-operation-contract.md)。Git 与数据库不支持同一事务，不能用 `@Transactional` 宣称二者原子。

操作记录保存阶段、冻结产物、预期 ref、已完成远端动作与错误；提交/tag 带操作标识。客户端发起写操作前保存幂等键，超时未收到 operationId 时按当前项目和原幂等键查询原操作；进程重启后显示待核对，由用户显式触发核对/重试。分支成功但 tag 失败只补原 tag；远端成功但 DB 最终更新失败，核对证据后修复记录。重试不重采样、不重复恢复 DB，也不能无证据手工设为成功。操作尚未完成时，冻结产物不得作为普通过期临时包清理。

首次制作空内容变化的发布版本可在已有相同树的 commit 上打新 tag；不用为了版本号制造业务正文变化。普通保存成功不能自动成为发布版本。版本清理最多清理过期临时包和归档显示状态，不提供对已发布远端 tag 的破坏性删除。

## 开发内容交换、版本 ZIP 与上传预检

### 使用场景及与 Git 的边界

“多项目导入”原意是同一个包分别导入 B、C 项目，以验证各目标主键独立；它不是一个批量部署功能，也不是部分内容选择。用户补充的场景是：开发 B 时，希望把 A 的一个功能模块加入 B。具体可以选择 A 的一个目录及其文件导出，也可以先整体导出 A，再在 B 导入时只选其中一个目录。两种方式复用同一套来源身份、主键替换和引用处理。

这里的“功能模块”是业务用语，目录不等同于 `ModuleInfo`。文件所在的 workspace 目录负责位置，文件真实 moduleId 及权限上下文另行映射；不能因为选了一个目录就新建同名业务模块。

| 操作 | 内容来源与选择 | 对目标的作用 | Git/版本副作用 |
| --- | --- | --- | --- |
| Git 保存、恢复、发布 | 全量 FULL 快照，不提供部分选择 | 保存全量开发态、全量研发恢复或冻结正式态 | 按前述合同提交/同步，发布打 tag |
| 当前文档提交 | 当前已保存文档，PARTIAL 归档 | 只更新该对象正文与必要目录元数据 | 创建开发分支 commit；配置远程时自动推送；不创建发布 tag |
| 当前开发内容导出 | 冻结服务器已保存开发内容，整体或文件/目录子树/补充对象 | 只生成交换包，不修改项目 | 无需 Git 配置，不提交、不打 tag、不创建 ApplicationVersion |
| 已发布版本导出 | 固定 RELEASED commit，整体或选中内容加必要依赖 | 只生成 ZIP；部分包仍标明来源正式内容 | 原 Git 快照/tag 始终全量，不建立部分版本 |
| 包导入 | 从开发包或发布包选择全部/部分内容 | 追加/合并到当前项目开发态，未选内容不动 | 只记录导入操作；用户以后可另行全量保存 Git |

整体导入表示选择包内全部可导入对象，仍是追加合并，不是全项目替换。Git 全量恢复是另一条操作路径，PARTIAL 包不能用于全项目恢复或直接发布 tag。

### 整体与部分导出

1. 选择来源：默认当前项目服务器开发态；也可从版本列表选择一个已发布版本。当前开发态无需先保存 Git 或先发布，未保存编辑须先保存，界面明确包取服务器内容。
2. 选择 `ALL` 或 `SELECTED`。目录选择根据服务端可信 parentId 收集所有后代文件，文件可单选；无节点对象在整体导出时完整收集，部分导出时通过补充对象清单显式选择或按必要依赖纳入。空 SELECTED 是错误，不能被当作 ALL。
3. 按既有领域引用规则补齐必需的项目内依赖，列出“用户所选”“自动加入的依赖”和外部资源绑定说明。例如目录内页面调用目录外接口，接口又引用表，预览会列出这些额外对象及原因；不能只按路径过滤正文，也不能悄悄扩大成全项目导出。所选对象和自动依赖都检查源项目/模块读取及资源授权，越权依赖不能随目录导出。无法解析的必需引用按一期既有规则阻断。
4. 附带与实际对象相关的模块定义/必要祖先、流程上下文、角色权限、数据范围及语言资源；聚合侧文件按对象/条目裁剪，不连带无关角色权限和配置。全局服务、字典、规则、表达式仍只带相关非敏感定义和引用。无法判定必要范围的条目需明确选择或修复，不能猜测。
5. 冻结 ExportPlan，绑定来源 revision 或固定版本 commit、选择集合、依赖、完整产物摘要及有效期。下载读取该冻结包；选择变化需重新预检，不能边下载边重新取最新数据库内容。

部分包保留所选文件的原相对路径、必要祖先目录和必要依赖文件，不携带未选兄弟正文；仅为路径保留的祖先标明为结构上下文。workspace/json 索引只包含该包所需节点，不复制全项目回收站或全量统计来冒充所选内容。`packageScope` 与 coverage 明确它不是完整项目；已发布内容裁剪后重新计算包索引和摘要，不能沿用原全包校验值。

### 部分导入与追加规则

完整校验上传包后，用户可选择 ALL 或 SELECTED 的文件、目录及补充对象，再选择当前项目已有目录或根目录作为落点。ImportPlan 固定为追加/合并，包含选中对象、必要依赖、目标目录、业务模块映射、资源绑定、冲突选择与目标 revision/generation。

包内未选依赖如果是必需引用，要么明确纳入本次导入，要么绑定到目标已有且兼容的对象；已有可信来源映射可以复用。包外依赖只能绑定授权目标对象，缺失则阻断或回源重新导出。预览展示实际执行范围，不能让用户取消必需依赖后继续写入悬空引用，也不能因包内存在另一个目录就把它全部导入。

workspace 使用“目标现状＋本次选中增量”提交：在目标目录下保留包内需要的相对层次，只登记所需节点。已导入节点按来源映射复用；仅用于来源路径的祖先不会附带未选文件。同名路径/节点身份冲突要求另选落点或明确改名，不能凭名称合并、覆盖文件或默默加后缀。重复导入已映射对象不自动搬移位置。

业务模块可明确绑定目标已有模块，或将已选模块定义及必要祖先追加；公共模块固定绑定目标公共模块。模块、角色、scope、流程上下文、权限关联和语言条目只处理所选范围，不清空目标模块列表、不替换完整角色权限。目标 `ApplicationInfo`、全局运行设置、workspace 容器、未选文件/配置/tombstone/来源映射均保留。其他 singleton 若与目标既有文档冲突且没有可信同源映射，只能保留/略过；必需依赖无法绑定则阻断。只有本次选中、且可信映射指向此前已导入文档时，才允许明确更新该文档后重建计划，不能整项目覆盖。

应用级文档的 `moduleId=applicationId` 和根菜单的 `preModuleId=applicationId` 表示应用根，不要求存在同 ID 的模块记录。模板导入仅在这些声明位置把来源应用 ID 改为目标应用 ID；普通模块引用仍按模块映射处理。

上传模板后，在“数据库映射”中把来源数据库的名称/ID 映射到目标项目已经关联的数据库名称/ID。数据库 ID 不能分配新值，也不能由模板新增数据库或扩大关联权限；未完成数据库映射时不能预检导入。预检及执行再次核验目标项目关联、数据库类型和所需读写权限，只改写所选草稿中的数据库引用，不执行 SQL 或 DDL。预览仅返回数据库名称和类型，不暴露连接属性或凭据。

接口的表引用可映射到本次导入或已导入的表结构草稿，不要求先发布正式元数据。来源同时包含草稿和发布基线时，导入及重复导入按草稿处理；显式元数据关系和仅含正式定义的引用仍核对目标已有元数据。表结构导入只保存平台草稿，不建业务表、不发布，也不覆盖正式元数据。

首次导入按原生 `sourceId` 和真实主键占用确定目标键：适用对象先在目标实际租户/项目内查同 `sourceId`，唯一匹配则复用该对象的 ID；无匹配且来源 ID 在该领域全库未占用时保留来源 ID，已占用时才生成独立目标 ID。导入后的适用对象保留来源 `sourceId`，不改成新目标 ID。已有可信 typed 映射先核对完整元组、归属和摘要；内容相同时复用，内容不同仍默认冲突，用户可以取消该项（其必需引用必须另有绑定），或明确更新本次选中的已导入对象后重新预检。这个对象级更新不授权覆盖目标项目其他内容，更不能靠相同路径或名称认定对象身份。一期不增加同目标另建副本模式。

### 指定版本下载与上传安全

版本列表的“整体下载”只接受目标项目的 RELEASED 记录，校验 commit、tag 与包摘要，从固定 Git commit 的受控文件树生成 ZIP；“部分导出”复用上述选择/依赖预检，仍只读该 commit，生成 PARTIAL 交换包。一期按需生成，不增加 ZIP 缓存层；不得从当前工作树或当前 DB 补指定版本的文件。

复用现有授权客户端和文件响应，返回 ZIP、文件名与来源摘要，避免暴露服务器路径，不新增短期下载凭证系统。ZIP 不含 `.git`、密钥、本地 checkout 路径、未受控文件。整体 ZIP 解压内容与指定提交相同；部分 ZIP 的正文与该提交所选对象相同，范围/index/manifest 根据裁剪重建。ZIP entry 时间归一与压缩字节完全可重复放二期。

上传与导入分离：multipart 上传到当前目标项目的隔离暂存区，uploadId 绑定用户、实际租户、目标项目、包摘要和有效期。校验 manifest、文件摘要与领域内容；限制压缩大小、展开字节、单文件大小、entry 数和压缩比例，拒绝路径穿越、重复路径、symlink、未知文件和非预期反序列化类型。

上传预检不写项目数据库或目标 Git，也不伪造目标发布版本。上传报告返回包内可选择对象/树、完整或部分范围及依赖，用于后续选择导入。同一个 ZIP 可以分别在 B、C 项目重新上传并选择不同内容，满足多个项目复用同一包；一期不共享 uploadId、不增加目标项目选择器或导入时创建项目。源标签仅作来源说明。

## 跨项目导入算法

### 身份与来源追溯

必须区分数据库主键、可移植对象身份和对象局部语义 ID；原生 `sourceId` 是独立的来源追溯值，不替代包内 typed 身份或真实主键。

| 身份 | 示例 | 处理 |
| --- | --- | --- |
| 数据库主键 | pageId、optApiId、roleCode、tableId、moduleId | 适用对象按目标作用域内 sourceId 匹配和全库占用决定复用、保留源 ID 或新分配；其他键继续按领域规则及可信映射处理 |
| 可移植对象身份 | sourceProjectIdentity、kind、portableKey | 稳定跨版本跟踪，来源 A 与 B 的相同旧 ID 不得混淆 |
| 来源追溯值 | 原生 SOURCE_ID / sourceId | 模块、页面、API、流程和 TableStruct 草稿导出时仅在内存中将 null 补为自身 moduleId/pageId/optApiId/flowCode/tableId；非空值保留，不回写源库。导入项目对象及允许新建的表草稿保留该值 |
| 局部语义 ID | 页面组件 ID、流程局部代码、本体 semantic slug、字典条目业务代码 | 按领域作用域保留；只有真正有目标库唯一约束的局部存储键才重新分配 |

一期映射唯一键为 `targetApplicationId + sourceProjectIdentity + kind + portableKey`，记录 targetId、完整 sourceKey/targetKey、来源摘要和 lastImportedTargetDigest。先核对原映射，再按目标实际租户/项目限定的 `sourceId` 定位；多条来源映射只有在真实目标 `sourceId` 证明同一 lineage 时才可指向该对象，不能借 BOUND 或同名合并独立对象。目标计划冻结 `sourceId`、是否命中现有对象和来源 ID 全库占用事实，执行在锁内重核，仍按完整元组与摘要 CAS 写入。TestDB/B/C 位于同一平台库，来源键已被源项目占用，B/C 各自无法借另一个项目的 sourceId 匹配，因此各自分配独立键；不同数据库中来源键空闲时则保留原键。全局资源另记录目标租户、类型和绑定权限，不能与项目对象共用无类型字典。

重复选择已映射对象时，目标与新来源兼容且内容相同则复用；内容比较使用转换到目标身份后的领域规范摘要，不能直接比较含源主键的原文。内容不同，或目标摘要与 lastImportedTargetDigest 不同，则默认冲突，展示来源和目标差异。只有用户明确更新本次所选已导入对象才生成更新计划。一期不保存 base 正文、不做三方自动合并、不引入 importNamespace 或另建副本。未选对象、源包未出现的目标对象均保留，不自动删除；后续导入另一子集不会重建此前已导入的共同依赖。禁止凭名称认定身份。

新映射只由当前原生格式包的成功导入事务建立。原生 `sourceId` 是本次明确启用的追溯定位字段，不是旧包、codec 或旧映射的兼容读取；workspace `archiveSources` 及旧来源映射不迁入新映射，不重放其控制状态。实际用户正文和在线回收身份保留。SOURCE_ID 定位不授予共享资源写权限：正式表/关系及共享服务、字典、规则、表达式仍按实际授权显式 REUSE；TableStruct 只有原合同允许的真正 CREATE 或可信 CREATED 映射的确认更新才可写入。研发 tombstones 仅在 FULL DEVELOPMENT 快照保留，交换导入不据此删除目标内容。

### 两遍处理与写入步骤

1. **完整预检。** 解析一次全包，建立按 typed objectKey 的对象表、文件索引和依赖图，检查所有主键、来源身份、重复定义、状态和校验值。
2. **范围与目标调查。** 从用户选择构建必需依赖闭包，按类型批量加载相关目标对象、现有来源映射、模块和资源授权，不逐对象发起完整查询；冻结目标 revision 与 generation、目标目录及冲突决定。
3. **确定身份。** 第一遍为实际导入对象确定全部目标 ID：先验证可信映射；模块、页面、接口和流程按目标租户/项目的唯一 `sourceId` 匹配复用，无匹配时按全库原 ID 占用决定保留或新分配。未提供 SOURCE_ID 字段的角色、数据范围、文档及节点等继续按领域规则分配/绑定，不造新追溯属性；允许新建的 TableStruct 保留来源 sourceId，共享表与正式关系仍只按显式资源合同处理。资源映射须在写入前全部确认；应用 ID 与 topUnit 固定为当前目标，不创建或替换应用容器。
4. **转换引用。** 第二遍调用各领域 ReferenceAdapter，将明确声明的路径、列表、复合键和 JSON 正文转换。循环引用无需按对象递归插入，完整 ID 表已经存在；FK 存在循环时用领域认可的分步写入或延迟约束策略。
5. **验证转换结果。** 每个必须的引用都能指向本次目标对象或已授权外部资源；未知类型、未解析引用、错误租户、非法角色权限和悬空目录都阻断。源 ID 在普通正文中出现是允许的，不能用“全文无旧 ID”作为准确性测试。
6. **事务落库。** 只写所选模块/上下文条目、设计对象、关联、角色权限增量、workspace 增量、映射和导入审计，并在同一平台数据库事务递增 revision/generation、保存操作回执；表进入草稿，本体进入目标 scope 下待审核文档。任何失败回滚所有项目写入，未选目标数据不变。
7. **生效与回执。** 提交后刷新领域缓存并返回新增、复用、明确更新及保留数量、映射、冲突处理和未就绪外部依赖。不自动操作 Git，不创建目标应用发布版本；用户可之后另行执行全量保存 Git。

一期不在导入事务中创建连接或共享资源。字典、规则、表达式等仅映射到目标已有授权且定义兼容的对象；缺失时提示通过现有“配置与管理”准备资源，再重新预检。不按同名更新、不自动覆盖此前导入或创建的共享资源。这样项目导入只写平台主库的项目数据，避免新增跨资源创建补偿流程。

### 引用规则

| 领域 | 必须处理的引用 | 不能误改的内容 |
| --- | --- | --- |
| 页面 | 页面跳转、接口 action、菜单 refId、资源和字典、文件节点 sourceKey、本体 binding | 组件局部 ID、用户普通数据属性、文案、JS/CSS 任意字符串 |
| Gateway 接口 | optApiId、模块、调用接口、工作流、数据库服务、字典规则表达式、表来源 | 节点局部 ID、连线局部 ID、变量名、业务表代码和任意 SQL 字符串 |
| 流程 | moduleId、回调 API、页面绑定、子流程及其版本、正式节点/流转存储键 | 节点语义代码、变量名、业务值与未经声明的表达式文本 |
| ER 和表 | serviceId、draftTableId、metadataTableId、关系主外表、字典和元数据来源 | 物理表/字段代码默认保留；改数据库方言或重命名不是 ID 替换 |
| 模块角色权限 | preModuleId、pageCode、moduleConfig、roleCode、A/M optApiId、scope 列表 | 特殊范围代码 all、普通过滤条件及权限常量 |
| 本体 | scope 的租户/项目/模块、存储 ID、sourceDraftId、依赖对象与精确版本 | scope 局部 semantic slug、概念/关系局部 ID；审核回执导入后清除 |
| 文档与 workspace | docId、moduleId、节点父子身份、remoteId、正式来源、结构化链接 | Markdown 普通正文与不具备类型声明的 URL/代码片段 |

对 JSON 字符串字段只解析已声明的结构，按该结构的 adapter 重写。角色 `optScopeCodes` 是有语义的逗号列表，需逐个映射并保留 `all`；M 权限不得带 API 数据范围。本体存储键用 `OntologyIdentity.storageId` 按目标 scope 重新计算。字典树父条目关系按业务条目代码和类别作用域处理。

一期只转换现有明确的结构化绑定，已有标准解析器可以复用，但不新建通用脚本 AST 转换体系。无法确认的动态引用提供位置诊断并阻断相关导入，不使用任意 `replaceAll`。脚本自动转换、物理表重命名、SQL/方言迁移列二期评估，不宣称一期能自动完成。

### 效率目标

包解析和引用扫描按文件字节数及引用边数各做有限次遍历，内存索引预期约为 O(对象数加引用数)，正文处理预期约为 O(总字节数)，不采用“每个 ID 反复扫描整个 JSON”的方案。目标 DB 查询按对象类型批量加载，分批大小受数据库参数上限约束；来源映射有唯一索引。

前期引用转换的审计证据中，没有发现版本主链路按 UUID 全文 `replaceAll`。已经删除的前期实现的瓶颈是 `WorkspaceVersionArtifacts.plan:150–161` 每工件扫描映射和全部 nodes/tombstones，`export:103–104`、`stampSources:47–48` 反向扫描来源，以及 `findSource/assertTarget:206–227` 的逐工件查询。应建立反向索引和批量查询，消除这些 O(N²) 与 N+1 成本。

一期用 TestDB 和 100/1000 对象样例检查明显扫描瓶颈、查询次数、总耗时与包限额，复用当前测试能力，不建设专项基准平台。10000 对象、超大包、峰值内存和长历史缓存专项放二期；若 TestDB 实际规模已超一期验证范围，必须在验收时补测，不能忽略真实规模。

## 服务与 API 建议

保留两个业务控制器职责：`GitVersionController` 管全量项目 Git 保存、当前文档提交、历史、差异、恢复；`ApplicationVersionController` 管正式版本发布/下载，以及独立的开发内容交换预检、导出和上传导入。后者复用归档/导入服务，不要求开发交换先配置 Git 或存在应用版本记录。控制器使用可信项目上下文和严格字段白名单，不能接受整个 PO 让调用者设置状态、路径、创建人或 commit；一期不为交换另外建立一套导入控制器和算法。

建议抽取 `ProjectSnapshotManager` 负责范围收集和归档，`ProjectImportManager` 负责计划及事务导入，`GitRepoManager` 负责 Git 基础动作，`ProjectReleaseManager` 负责编排发布与版本记录。原生字段和引用适配器分别由对应模块维护，避免把所有逻辑继续堆在版本 Manager 中。

| 控制器 | 当前方法与路径（待实现项明确标记） | 核心输入与输出 |
| --- | --- | --- |
| Git | `GET /app/git/{applicationId}/config` | 脱敏配置及 configRevision |
| Git | `PUT /app/git/{applicationId}/config` | 配置 DTO、预期 revision、秘密变更动作 |
| Git | `POST /app/git/{applicationId}/connection-tests` | 无 body，仅测试已保存配置；只读 ls-remote，写入待首次受控推送验证，不造测试提交 |
| Git | `GET /app/git/{applicationId}/status` | DB revision、generation、本地和远端 ref、待同步状态 |
| Git | `POST /app/git/{applicationId}/snapshot-plans` | 无 body；返回范围统计、诊断、contentDigest、expectedRevision/expectedGeneration/expectedHead/configRevision 与 planId/fingerprint |
| Git | `POST /app/git/{applicationId}/snapshots` | 必需 planId/fingerprint/expectedRevision/expectedGeneration/expectedHead/idempotencyKey；可选 note/configRevision；同步执行，返回持久回执 |
| Git | `POST /app/git/{applicationId}/object-commits` | 必需 kind/sourceId/idempotencyKey；可选 note/expectedGeneration；服务器冻结当前已保存文档，只提交该正文和必要目录元数据；启用远程时自动推送，复用 SNAPSHOT 持久回执与原操作重试 |
| Git | `GET /app/git/{applicationId}/commits` | limit（默认 30），固定当前研发分支；返回完整 SHA、清单中的 packageScope 与摘要数组，PARTIAL 不可整项目恢复，不提供时间过滤或游标 |
| Git | `GET /app/git/{applicationId}/commits/{commitId}` | manifest、覆盖清单、文件树 |
| Git | `GET /app/git/{applicationId}/commits/{commitId}/files` | path 为清单内相对路径；返回 path/text 原始文本，不转换业务格式 |
| Git | `GET /app/git/{applicationId}/diffs` | oldCommit/newCommit 为完整 SHA；返回文件增删改 diff 数组，高级领域比较不在一期 |
| Version | `POST /app/version/{applicationId}/restore-plans` | body只有sourceCommitId完整40位SHA；同项目FULL DRAFT原键恢复，冻结源/保护包、完整增改删和原代数/配置/HEAD |
| Version | `POST /app/version/{applicationId}/restores` | 七字段全部必需：planId/fingerprint/expectedRevision/expectedGeneration/expectedHead/configRevision/idempotencyKey；真实恢复/准确结果/DB_APPLIED同事务，再向前Git，不接选择或正文 |
| Version | `POST /app/version/{applicationId}/release-plans` | 必需 versionLabel，可选 note；正式来源清单与依赖诊断，标签固定在计划内 |
| Version | `POST /app/version/{applicationId}/releases` | 必需 planId/fingerprint/expectedRevision/expectedGeneration/idempotencyKey；可选原 expectedHead/configRevision；不接受执行时新标签/说明 |
| Version | `GET /app/version/{applicationId}/releases` | limit（默认 30）限制的数组，含 tag、commit、digest、发布/待同步状态 |
| Version | `GET /app/version/{applicationId}/releases/{versionId}` | 归属校验后的版本详情 |
| Version | `GET /app/version/{applicationId}/releases/{versionId}/archive` | 授权 ZIP 文件响应及摘要 |
| Version | `GET /app/version/{applicationId}/export-sources` | sourceType=CURRENT/RELEASE、可选 versionId；可信文件树/节点与补充对象 keys、来源 revision 或固定 commit、状态和权限诊断 |
| Version | `POST /app/version/{applicationId}/export-plans` | sourceType=CURRENT/RELEASE、来源 revision 或 versionId、ALL/SELECTED、节点/对象 keys；冻结实际范围、依赖、摘要和 planId |
| Version | `GET /app/version/{applicationId}/exports/{planId}/archive` | 按计划下载整体或部分交换 ZIP，不能重新采样；不写 Git/应用版本记录 |
| Version | `POST /app/version/{applicationId}/uploads` | multipart 文件；uploadId、基础校验报告、可选择对象树及依赖 |
| Version | `POST /app/version/{applicationId}/import-plans` | 完整白名单：uploadId/selection/targetDirectoryId/moduleBindings/resourceBindings/confirmedUpdateKeys/expectedRevision/expectedGeneration；实际目标 PK 与授权必须预检 |
| Version | `POST /app/version/{applicationId}/imports` | 完整五字段 body：planId/fingerprint/expectedRevision/expectedGeneration/idempotencyKey；返回 operationId 和结果 |
| Version | `GET /app/version/{applicationId}/operations?idempotencyKey=...` | 按客户端已知的原幂等键找回操作及结果，仍校验实际用户和项目归属 |
| Version | `GET /app/version/{applicationId}/operations/{operationId}` | 原操作阶段、结果、错误及是否可以核对/重试 |
| Version | `POST /app/version/{applicationId}/operations/{operationId}/retries` | 无body；原creator核对既定副作用后仅补SNAPSHOT/RESTORE/RELEASE/IMPORT原操作缺项；RESTORE已DB_APPLIED时只读原恢复结果，不重复恢复或采当前内容 |

这些路由使用各自独立白名单body，没有commandType/operationType请求字段或泛EXECUTE endpoint。机器合同与合成请求fixture按endpoint的schema definition校验，包括固定SHA和完整原计划条件的FULL RESTORE向量；源码及定向测试不代表已部署验收。

plan、operation 和 upload 均绑定实际用户、租户、目标项目与输入摘要，plan/upload 另有有效期，执行计划还绑定目标 revision。导出先读 export-sources 的可信选择树，再携来源 revision 或固定版本做计划；CURRENT 已变化则重新读取，RELEASE 的树来自该 commit，不能借当前 IDE 文件树裁剪旧版本。导出计划绑定来源 revision 或固定版本；导入 fingerprint 另覆盖所选 typed keys、依赖闭包、目标目录、模块/资源映射和明确更新选择，改变任何一项必须重新预检。一期 uploadId 仅供当前目标使用，其他项目重新上传同一个 ZIP。权限或预检内容变化后失效，客户端不能修改计划目标 ID；包内源 applicationId 不产生目标授权。

一期在当前请求中同步执行，先持久化 operationId、客户端幂等键与冻结产物，再进行实际写入。幂等键在请求前由客户端生成并保存，同一项目同一键只对应一个原操作，输入变化不能复用该键。HTTP 超时不代表失败；客户端按原 operationId 或原幂等键查询后核对，不能靠盲目重发写请求找回 ID。没有自动后台执行或重启续跑。采用现有响应包装、错误码和 zh_CN/en 国际化，文件下载单独响应。日志只记录实际用户、租户、项目、来源 commit/tag、摘要和数量，不记录秘密或全部正文。

## 前端工作台设计

### 入口和实现边界

IDE 左侧新增“版本与发布（git）”，放在 Issues 任务跟踪下方、项目组员上方。当前 Issues 的 order 为 90，项目组员为 100，建议新入口为 95。独立业务插件建议目录为 `packages/editor-plugins/version-release`，使用已有 `workbenchMode`、`primaryPanel`、`workbenchViews`，由 locode-shell 提供 API 命令绑定。

界面延续 Issues、项目组员、应用设置的 Ant Design 控件、主题 token、表格密度、工作台页头、按钮和 Drawer/Modal 风格。支持窄宽度、暗色、加载、空数据、无 Git 配置、无权限和错误状态。S02 在应用设置新增唯一 Git 配置表单；版本工作台只有“配置仓库”链接，不另设配置页签或提交逻辑。版本操作使用一个工作台和三个普通页签。

核对的前端定位：

- `packages/editor-plugins/issues/src/plugin.tsx:38` 和 `packages/editor-plugins/im/src/plugin.tsx:28`：Issues 与项目组员导航顺序；组员入口属于 IM 插件。
- `packages/editor-plugins/app-settings/src/SettingsWorkbenchView.tsx:287–345` 与 `settings-configuration.ts:14–25`：运行字段目前读取并写入 gitConfig，需同步整改。
- `apps/locode-shell/src/locode/client.ts`：已有 FormData 支持与授权 blob 下载，可复用。
- `apps/locode-shell/src/locode/synced-vfs.ts`、`draft-link-store.ts`：恢复后重新初始化与旧队列阻断的关键位置。

这些路径相对 `locode-www/`。不将项目版本语义放进 `editor-ui` 或 `engine`；确需增加宿主能力时在 `editor-plugins/api` 统一定义。旧浏览器 OAuth 工程和文件同步入口已经移除，原生项目工作台统一执行完整性检查与恢复预检。

### 页面组成

| 页签 | 内容 | 主要操作 |
| --- | --- | --- |
| Git 版本 | 项目状态、变更数量、分页提交、固定 SHA 详情和基础文件 diff | 保存到 Git、同步、选择提交并预览全项目恢复 |
| 应用发布 | 版本标签、说明、来源正式定义数、tag、commit、发布者、时间、状态 | 发布预检、创建全量发布版本、整体 ZIP 下载、部分内容导出、重试待同步 |
| 功能复用 | 当前开发内容导出与包导入；文件/目录选择树、依赖、目标目录、模块/资源映射和对象冲突 | 整体/部分导出，整体/部分追加导入，复用或明确更新所选已导入对象 |

恢复和交换复用普通 Drawer/Modal。Git 恢复固定全项目，只展示全部新增修改移除；交换导出/导入提供 ALL/SELECTED 和已有 Ant Design 文件/目录勾选树，展示自动加入的必需依赖，不能在前端自行裁剪 JSON 或重写主键。导入目标固定当前项目，选择已有目录落点和必要模块/资源绑定，预览新增、复用、明确更新、保留和冲突，不展示全项目替换动作。空选择不可执行；不做目标项目新建器或副本选项。缺必要映射时禁用执行并解释具体对象，服务异常不伪造成成功或空列表。

发布面板明确显示“使用现有已发布内容”，列出仍有草稿修改的对象。未同步版本显示待同步，不使用成功色和可发布下载动作。跨项目导入完成显示“已导入开发态”和后续领域发布检查，不使用“部署完成”。

执行恢复前宿主检查脏标签与保存队列，有未处理内容则阻断并链接已有保存/导出功能；确认干净后展示完整恢复的移除内容。恢复/导入超时、断网或结果未知时继续阻止保存，允许读取/导出；核对原操作后，成功则重载，确认未落库或已完整回滚才解除冻结。下载用现有授权客户端，凭据不放 URL；操作状态查询在完成或切换项目后停止，返回项目时先核对未决操作。一期不做跨标签消息协调，后端仍必须拒绝旧 generation 请求。

## 测试用例准备

用 [TestDB](http://localhost:5173/?id=TestDB) 的请假审批 OA 作为真实联调样例，详见 [测试用例准备规范](leave-approval-test-fixture.md)。在现有项目内新增三个业务页面“请假类别、申请请假、审批请假”、六组接口、两张表设计和一个人工审批步骤；实施时可用 ShenBi Agent、Codex＋MCP 或其他现有方便方式创建，生成后必须实测，不另建生成器。

先正常领域发布形成 B0，再只改草稿形成 D1，覆盖开发态与正式态分离；目录外公共类别查询覆盖依赖闭合。实际账号、UserRole、类别/申请业务行和流程实例作为环境 fixture，业务验证后记录 5/6 基线，它们不进入 Git/ZIP。正常准备表结构所需 DDL 与版本恢复/导入是不同操作，后者仍不执行 DDL。

用户再次明确同一个包分别导入 B、C 也是一期必须功能。样例分别验收：类别目录导出或整体包仅选类别目录追加 B，保留 B 原有内容；同包再分别导入 B/C，验证目标主键独立、引用闭合及共同依赖复用。不因增加部分交换而删除多目标复用能力。准备步骤在实施计划单列 T01，当前未创建真实测试模块。

## 验证与完成标准

| 验证主题 | 必须成立的结果 |
| --- | --- |
| 范围完整 | 1 至 4 每类都有对象和引用样例；singleton、无节点对象、空目录、React 源码均可归档；5 和 6 的表与文件实体不进入包 |
| 发布隔离 | 故意使草稿与正式页面/API/流程/本体不同，tag 包只能包含规定的正式内容；表结构来自元数据 |
| 包完整性 | 所有侧文件受摘要覆盖；删除、篡改、加文件、路径冲突、ZIP 穿越都被拒绝，且零 DB 写入 |
| 同项目恢复 | 项目业务 ID 保持，新增修改移除与预览一致，既有第 5/6 类记录未被版本操作修改，表元数据不伪造；失败完整回滚 |
| 同包分别导入 B/C（一期必需） | 同一个整包或部分包分别上传导入，目标主键独立、内部引用各自闭合；重复导入幂等；来源 A/D 旧 ID 相同也不串对象 |
| 精确引用 | role scope 列表、A/M 权限、本体 scope、子流程、ER 来源及 JSON 字符串契约均覆盖；普通正文与局部语义 ID 不被误改 |
| 共享资源 | 不覆盖无关全局资源、不扩大授权；资源缺失和目标冲突报告准确，包中的秘密字段被拒绝 |
| 并发和浏览器 | revision/generation 过期请求被拒绝，旧 outbox 无法覆盖恢复结果；单进程仓库串行有效，外部远端变化拒绝覆盖 |
| Git 和发布失败 | 没有强推；非快进、拒绝、网络失败、tag 冲突、DB/Git 任一阶段崩溃有准确状态且可按冻结产物重试 |
| 开发整体/部分交换 | 无 Git 配置也可导出当前服务器开发内容；目录后代/跨目录必需依赖完整，未选正文和无关权限不进入部分包；空选择拒绝 |
| 选择性追加导入 | 整体包只导入一目录、部分包再选更小子集均有效；目标目录/其他文件/ApplicationInfo/未选模块上下文与权限不变；分两次导入共同依赖不重复 |
| ZIP 指定版本 | 修改当前 DB/工作树后下载旧版本仍与原 commit 一致；部分导出仅重建范围及索引，不改变全量 commit/tag，不读当前 DB 补正文 |
| 授权与配置 | 请求伪造 topUnit、跨项目 versionId/operationId、源包归属不能越权；配置读取与导出不包含凭据 |
| 前端一致 | order 95 入口正确；主题、表格与其他工作台一致；请求失败不吞错，恢复/导入刷新后与 DB 一致 |

首先用临时本地 Git 仓库、bare 远端、隔离数据库和固定 fixtures 验证；后续在 TestDB 和指定测试 GitLab 仓库进行真实联调，包括项目配置、登录、代理、页面/API/流程/ER、本体与角色权限。多项目导入使用隔离目标测试项目，TestDB 恢复前建立保护快照并记录当前研发内容。所有真实 Git 写入使用隔离的项目分支与 tag 命名空间，不改默认分支既有内容。性能目标以实际测量为准。

第 5/6 类不变断言在创建测试目标、准备 fixtures 后建立基线，检查版本操作没有覆盖或删除既有记录；正常登录、操作审计和新版本操作回执的必要增量单独记录，不要求系统在测试期间所有表行数绝对静止。

业务规则已确认，按计划逐会话实施并记录真实检查结果。S01 交付合同、schema 与合成验证向量；其通过不代表采集、恢复、发布、导入或 TestDB 已验收，具体证据和下一步入口统一记录在实施进度中。

## 用户进一步收口：Git 原生正文（2026-10-02）

原生 JSON 对象写为归档文本时统一使用 `JSON.toJSONString(obj, JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat)`，页面、接口、流程、workspace 中所有 JSON 文档、表结构与元数据、配置、资源侧文件与 manifest 都按多行缩进输出，便于 Git 按行查看差异。非 plan/requirement 的 ApplicationDocument.docContent 在归档中从数据库 JSON 字符串展开为 JSON 值；数据库存储仍为字符串，导入/恢复再序列化写回。plan/requirement 的 Markdown 和结构中源码、普通字符串保持原文及 CRLF；不解析任意未声明字符串字段。正文只在采集时形成归档字节，Git 保存/读取和 ZIP 读写原样传递字节。摘要、复合键和幂等指纹继续采用确定性的紧凑 canonical JSON，不能把它们当作归档正文输出。

用户明确本次是全新开发，以当前实际数据库格式为准，不维护历史样例/格式兼容。Git 保存与获取只执行数据库 JSON 与文本之间的序列化/反序列化及原字节存储，不经过页面、接口、流程的业务格式转换器，不拆分源码/modules，不做主键替换。原主键与属性保存在原生正文；manifest 仅提供文件定位、内容状态、选择、引用和完整性信息。恢复同来源原生数据时不改主键，跨项目追加导入才按上述来源追溯和占用规则确定目标主键并转换声明引用。测试样例随当前合同直接更新，删除不再使用的转换实现；不增加格式版本分支或兼容 reader。
