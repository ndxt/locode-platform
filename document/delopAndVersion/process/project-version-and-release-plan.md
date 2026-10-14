# 项目版本与发布分会话实施计划

本文将 [项目版本与发布详细方案](../Description/project-version-and-release-design.md) 拆成可独立交接的实施会话。2026 年 10 月 2 日用户已确认按计划推进，当前会话执行 S01；实际交付、验证和后续入口见 [实施进度](project-version-and-release-progress.md)。阶段完成与一期运行能力完成分别记录。

用户已明确提供 Git 配置供项目设置和真实测试使用，测试项目为 `TestDB`，入口为 `http://localhost:5173/?id=TestDB`。方案确认后按本计划配置并联调；不需要再次询问是否允许使用这组测试配置。若关键业务规则被调整，应先修订方案及受影响步骤，再继续后续会话。

本次修订明确只实现 HTTP/HTTPS Token，不实现 SSH；用户基本认可一期主链路，并新增开发中复用其他项目功能模块的整体/部分导出、部分追加导入。Git 保存/恢复/发布仍全量，包导入无论选择全部或部分都不替换全项目。自动 worker、多实例租约、三方合并、另建副本等低频要求继续留二期；步骤表已重估新增交换能力，不提前建二期框架。

用户再次明确：“多项目导入”即同一个包分别导入 B/C、各自替换主键，也是一期必须交付的能力；它与目录/模块的部分内容复用各自验收。开发交换不要求 Git 或应用发布版本，可直接导出服务器开发内容；指定已发布版本也可只导出其一部分，但不改变原全量 commit/tag。二者复用统一包和导入核心，不另建一套模块复制算法。

新增 T01“测试用例准备”：用 TestDB 创建仅有请假审批功能的 OA 样例，恰好三个业务页面、对应接口、一个人工审批步骤。具体范围、生成任务与用例见 [测试用例准备：请假审批 OA](../Description/leave-approval-test-fixture.md)。实际创建和真实验证由 T01 会话完成；S01 的合成归档 fixtures 不能代替它。

整体背景以 [architecture.md](../../platform/Description/architecture.md) 和 [文件文档与权限组织合同](../../platform/Description/file-and-permission-organization.md) 为依据。归档补充目录不成为在线“未分类”目录；模块、文件目录与权限边界保持分开；目标通用模块使用 `ModuleInfo.commonModuleId`。版本操作任务独立于 DDE JobRun，不在本期改造定时任务 agent 或数据中台编排算子。

## 实施约束与交接方式

2026-10-02 用户后续要求连续在当前会话执行并提交推送，不按小切片换会话；仅频繁上下文压缩使效率明显降低时才考虑新会话。以下步骤仍是工作与验收顺序，历史“分会话/交接”措辞不构成每步停止要求。

### 每个会话的工作范围

每次会话围绕一个步骤，先读方案、该步及交接记录，再核对工作树。步骤是交付单元，不等于一次长会话；超过 1 至 2 人日的步骤可拆成带明确交接的小会话。复用已完成审计，不重做全仓研究。当前活动调用者、测试、README、技能和文档同批更新，不保留旧路由别名、旧包读取回退或两套导入算法，不为二期提前建占位字段/框架。

本系统尚未发布。用户确认现有 Git/版本接口没有实际使用和其他调用，本次按目标直接改造两组接口、删除废弃入口和旧合同，不保留兼容层；内部旧调用和测试一并更新，不增加对外迁移阶段。采用新项目包 formatVersion 2，旧 formatVersion 1 不接受、不开发兼容读取器。能满足目标的底层实现优先复用或改造；真实用户内容、已有记录和本地备份仍保留原始数据，不能自动删除或伪装成新发布版本。

每步结束在本目录新增或更新 `project-version-and-release-progress.md`，其内容必须包括：

- 当前已完成步骤、尚未完成步骤与是否存在阻断。
- 接口、包契约、数据库字段及重要业务决策的最终状态。
- 改动的文件和实际执行的迁移，不记录秘密值。
- 实际运行的命令、通过/失败/跳过结果、未运行的原因与已知缺口。
- 本地及测试 GitLab 的分支、tag、commit 和 operationId，明确是否已验证远端。
- TestDB 的配置与内容保护情况，临时目标项目用途及需要保留的恢复点。
- 下一会话起点和最小验证命令，不要求下一位代理重读整个仓库。

会话中有未完成必需工作，不得标记完成。一期同步执行，保留持久操作记录；客户端请求前保存幂等键，网络超时或服务重启后按原 operationId 或原幂等键查询，再由用户显式核对/重试，不能盲目重发第二次导入或同名发布。

### 测试配置与数据保护

| 项目              | 实施时采用的值或规则                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| 测试项目          | TestDB；服务端读取其真实租户与权限，不信任 URL 或包中的租户                                       |
| 前端入口          | `http://localhost:5173/?id=TestDB`                                                                |
| GitLab 项目页面   | `http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo`                                       |
| 传输方式          | 仅 HTTP/HTTPS Token，不实现或测试 SSH                                                             |
| Token             | 使用用户已提供的 Project Access Token，通过受保护配置流程保存；新文档、命令输出和截图不复制实际值 |
| Token 传输地址    | 从 GitLab 核实真实 HTTP/HTTPS clone URL，不从页面路径猜测；拒绝 SSH URL                           |
| 设计测试分支      | 建议 `locode/test/TestDB/development`，先检查是否已存在与是否可写                                 |
| 发布测试分支      | 建议 `locode/test/TestDB/releases`                                                                |
| 发布 tag 命名空间 | 建议 `locode/test/TestDB/releases/<test-version>`，保留幂等重试与冲突样例                         |
| 功能模块复用      | TestDB 选择一目录导出；另用整体包仅选择该目录导入现有隔离目标，验证两条路径和目标内容保留         |
| 同包导入 B/C      | 一期必需：同一个整包或部分包分别上传两个隔离目标，主键独立、引用闭合；不是批量导入中心            |
| OA 测试样例       | T01 创建三页面、六组接口、单人工审批流程；业务行/账号/实例单独准备，不进入 Git/ZIP                |
| TestDB 恢复       | 先记录现有研发状态和保护快照；变更测试 fixtures 后恢复并对比，不直接清空现有设计                  |

已有 `task-histories.md` 保存了测试凭据。本轮未改该历史材料；配置实施时将明文替换为凭据用途说明或秘密引用，保留原测试仓库信息。若该文件已进入远端历史，单独登记历史处置，不自动重写 Git 历史。这个工作不构成把凭据放进新归档格式的理由。

### 验证与服务重启

文档阶段不需要启动服务或构建。实施阶段先用 JDK 17 执行有意义的定向测试，再做受影响模块检查；源码里的测试类存在或被 assumption 跳过都不能算实际测试通过。

每次 Git pull、同步或切换分支后的服务重启，严格执行根 `AGENTS.md`：核实并停止占用 JAR 的后端，按以下顺序构建与安装，成功后才启动相关服务。

```powershell
mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
```

在 `locode-www` 中执行：

```powershell
pnpm install --frozen-lockfile
```

这些 package/install 命令跳过测试，不作为测试证据。启动后验证后端登录、前端 API 代理和 TestDB 受影响模块；首页 HTTP 200 不够。不得启动已经删除的独立 IM 服务。前端以实际 `package.json` 的 pnpm 版本为准，现有不同 AGENTS 版本描述不应导致擅改锁文件。

## 步骤依赖与里程碑

工作量按熟悉本仓库的工程师估算，1 人日按 8 小时有效研发计算，包含实现、步骤内必要测试和交接。它不是 Codex 会话时长，也不是串行日历工期；并行工作不能直接用除法换算。前提是复用已有 codecs/workspace/Git/UI，单主 API 实例，资源准备沿用现有管理界面，不额外处理大量历史脏数据，网络和测试库可用。

| 步骤 | 一期交付目标                                          | 依赖                         | 预计工作量 人日 |
| ---- | ----------------------------------------------------- | ---------------------------- | --------------: |
| S01  | 冻结全量 Git、整体/部分交换、追加规则及权限契约       | 方案确认                     |       0.75～1.5 |
| S02  | HTTP Token 配置、运行设置迁移、唯一表单及 TestDB 设置 | S01                          |            2～3 |
| T01  | TestDB 请假 OA 样例、正式/草稿及运行数据基线          | S01；现有编辑/发布/预览可用  |            1～2 |
| S03  | 1 至 4 全量采集、所选内容根与必要依赖闭合             | S01；TestDB 验收依赖 T01     |       2.5～3.75 |
| S04  | IDE 目录项目包、FULL/PARTIAL 范围与全包预检           | S03                          |         2～3.25 |
| S05  | 单进程 Git 串行、保存、基础历史和持久操作记录         | S02、S04                     |            2～3 |
| S06  | 来源身份、重复导入映射和批量目标索引                  | S01、S04                     |          1～1.5 |
| S07  | 所选依赖/配置、引用转换、模块资源绑定及冲突预检       | S03、S06                     |      2.75～4.25 |
| S08  | 同项目全量开发态恢复及旧保存请求阻断                  | S01、S04、S05、S07           |            2～3 |
| S09  | 正式快照、不可变 tag、状态与显式重试                  | S03、S04、S05                |        1.5～2.5 |
| S10  | 无 Git 整体/部分导出、指定版本 ZIP 和上传预检         | S03、S04；版本下载另依赖 S09 |       1.5～2.25 |
| S11  | 所选内容追加事务、目标目录合并及重复导入              | S10、S06、S07                |         2～3.25 |
| S12  | IDE 入口、基础 Git 工作台和全量恢复交互               | S02、S05、S08                |            3～4 |
| S13  | 共用整体/部分导出面板、版本列表和发布界面             | S09、S10、S12                |      1.75～3.25 |
| S14  | 功能复用导入选择树、依赖及目标目录交互                | S10、S11、S12、S13           |      2.75～4.25 |
| S15  | 整体/部分全链路、目标不变验证及旧路径清理             | 全部前序步骤                 |       3.5～5.75 |
| 合计 | 15 个实施步骤＋1 个准备步骤，不含二期及外部等待       |                              |        32～50.5 |

规划时可按约 32 至 51 人日理解，含前后端和联调；整体/部分交换比最初全量方案增加约 5.25 至 8.25 人日，本轮 OA 样例准备再单列 1 至 2 人日。T01 复用现有生成/编辑/发布能力和测试资源，平台基础能力缺陷修复需另行登记估算，不为样例开发新的 OA 产品。主要不确定量为引用字段覆盖、generation 接入范围、共享表恢复冲突和配置迁移；完成 S01 后校准。步骤内测试和 T01 样例创建不在 S15 重复计费，S15 估的是跨步骤真实联调与收尾。

T01 可在 S01 后与 S02 并行，使用现有平台能力，不依赖新版本功能；S03 的采集实现可先进行，真实 TestDB 对照验收要等 T01。S04 完成后可以验证完整/部分包范围；S09 完成后可以验证真实 GitLab commit/tag；S10 当前开发导出无需 Git；S11 完成后分别验证所选模块追加现有项目与同包导入 B/C 主键独立；S14 完成后可进行完整 UI 操作；S15 完成才视为本期能力完成。不同会话可并行只读核对和独立实现，对同一 schema、文件格式或 Git 仓库写入顺序协调。

## 二期候选

| 候选能力                                      | 一期替代方式                                           | 进入二期的条件                    |
| --------------------------------------------- | ------------------------------------------------------ | --------------------------------- |
| 多实例锁、后台 worker、自动重启续跑           | 单 API 实例、串行锁、持久原操作核对/重试               | 实际需要多实例或大规模长操作      |
| Git 局部恢复、高级历史/领域差异               | Git 全量恢复；包的部分导出/追加导入本期实现            | 真实使用反馈证明 Git 局部恢复高频 |
| 三方合并、base 存储、同目标副本、来源升级删除 | 同映射同内容复用，差异确认只更新所选对象；其他内容保留 | 同目标升级冲突量显著上升          |
| 自动创建共享资源、导入时新建项目              | 现有配置管理先准备，当前目标导入                       | 跨环境交付量足以抵消额外复杂度    |
| 一次上传多目标复用、跨标签精细协作            | 每目标重上传 ZIP；脏编辑阻断、旧队列失效               | 导入频率或多标签使用量较高        |
| AST/动态脚本转换、超大包专项、ZIP 缓存        | 结构化引用、100/1000 验证、按需 ZIP                    | 实际样例超出一期限制              |

SSH 明确排除，不是二期待办。二期不提前建框架；真正进入时按已有使用数据重新估算，而不是本轮为低频能力投入实现。

## S01 契约与范围

**目标：** 将已确认业务规则变成可测试合同，后续不反复讨论开发恢复、正式发布、资源归属。

**实施内容：**

1. 建立 1 至 4 的实体/字段/引用矩阵，以及第 5、6 类的负面断言；补应用角色 S、RolePower A/M、OptDataScope、I18nMessage、本体正式快照、workspace/testStats 和无节点对象。
2. 冻结 manifest、typed objectKey、来源项目身份、release/export/import/restore DTO、计划有效期、轻量操作记录及下载合同。明确 packageScope=FULL/PARTIAL、ALL/SELECTED、依赖闭合、目标目录和追加合并；空 SELECTED 拒绝，PARTIAL 不得用于 Git 全量恢复/发布。包含按原幂等键找回操作的接口。
3. 设计最小迁移：项目 identity/revision/generation、版本标签/tag/摘要/状态、轻量 operation 记录和来源映射唯一索引。核对现有 SQL 升级方式；不建 worker、租约、importNamespace 或三方 base 存储，不改 DDE JobRun。
4. 列出所有活动设计/文档/配置写入口及草稿同步请求，确定 revision/generation 写入门禁，覆盖后端直接 API 调用而非仅前端按钮。
5. 列出旧版本/Git/Exchange API、内部调用、前端 OAuth 独立用途、技能与文档的替换清单。两控制器旧公开合同直接重构/删除，不因旧实现保留接口；内部调用同步改造。先加载真实 ApplicationInfo 再按其 topUnit 授权。同步标出文件组织文档第5节、旧离线包规范和来源映射合同的变更，保留其他在线组织不变式。
6. 建立混合 fixtures：草稿与正式不同、ER 无节点表、循环跨对象引用、A/M 权限、scope 列表、本体依赖、非敏感资源、外部附件引用及回收站；加入目录内页面依赖目录外接口/表、目标已有文件与上下文、整体包仅选子目录的样例。

**验收：** 合同清晰覆盖全部范围；实例/附件/用户分配不进入 fixtures 的归档断言；所有新权限由真实项目归属推导；迁移保留用户现有内容；新包不接受旧状态冒充发布。

**交接：** DTO 和迁移位置、对象引用矩阵、活动调用清单、每类 fixture 的用途。下一会话不要另设计第二套 ID 和 API 合同。

**S01 交付位置：** [归档/API 合同](../Description/s01-archive-and-api-contract.md)、[领域与引用矩阵](../Description/s01-domain-and-reference-matrix.md)、[持久化与操作合同](../Description/s01-persistence-and-operation-contract.md)、[调用与写入门禁](../Description/s01-active-callers-and-write-gates.md)、[schema](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)、[fixtures](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 和 [校验脚本](scripts/validate-s01-contracts.mjs)。具体结果以进度记录为准。

## S02 Git 配置与 TestDB 设置

**主要位置：** `ApplicationInfo`、`ApplicationController`、`ApplicationManagerImpl`、`GitRepoManagerImpl` 配置解析；`app-settings`、shell `admin-command-bindings` 及应用运行设置消费者。

**实施内容：**

1. 实现专用 Git config GET/PUT DTO、凭据保留/替换/删除动作、配置 revision、实际项目权限和秘密加密保管。普通项目读 API 不输出秘密。
2. 核对当前 `gitType/gitUrl/gitToken/localBranch/remoteBranch`；迁移到新配置合同并一次性迁移运行字段到 `appSetUp`。盘点未知扩展字段，按归属保留，冲突输出报告，不丢脚本/登录配置。
3. 同批更新前端运行配置读取、保存与测试，去掉 `gitConfig ?? appSetUp` 等旧回退；设置保存与 Git 设置保存各有字段 ownership，不相互全量覆盖。
4. 在现有设置中加唯一 HTTP/HTTPS Token 表单和连接诊断；拒绝 SSH URL，不开发认证方式选择器，不建通用秘密管理平台。
5. 读取 TestDB 当前配置并保留可回退的配置副本，按用户提供的测试仓库设置 TestDB。核实 clone URL、读取认证和可查询的权限元信息，不通过创建测试提交来探测权限；分支/tag实际可写性待S05/S09受控推送验证。
6. 凭据只通过受保护输入流程使用，不放 shell 参数、命令历史、仓库 URL、导出 JSON 或截图；对已有测试凭据材料脱敏。

**验证：** 配置读无秘密，空输入保留、明确清除有效，伪造 topUnit 不能越权；运行设置迁移前后等价；保存 Git 表单不损坏脚本/IM 设置；配置竞争返回冲突。TestDB UI 能读到仓库配置状态，连接诊断注明读取验证结果与写入待验证，不能把只读认证成功当成可推送证明。

**交接：** TestDB 的非敏感配置、hasCredential 状态、加密写入验证、连接能力/失败原因、迁移报告。禁止记录实际 token 或密文。

## T01 测试用例准备

**目的：** 在 [TestDB](http://localhost:5173/?id=TestDB) 用一个可实际运行的请假审批样例，验证 Git 全量版本、正式发布、整体/部分交换和同包分别导入 B/C。详细合同及可直接交给生成工具的任务见 [请假审批 OA 测试规范](../Description/leave-approval-test-fixture.md)。预计 1 至 2 人日，单独会话执行。

**实施内容：**

1. 盘点并保护 TestDB 现有内容，只新增测试前缀对象。选用可用的 ShenBi Agent、Codex＋MCP、已核对接口或 IDE，以最省投入的方式创建；不因生成器不可用停工，不直接绕过 workspace/领域事务插表。
2. 准备两张业务表，恰好三个页面“请假类别、申请请假、审批请假”，六组接口，一个“开始→一个人工审批节点→结束”的流程。配置申请人/审批人角色及 A/M/数据范围，补简短文档；不增加多级审批、考勤、余额或附件业务。
3. 公共类别查询放目录外，形成必要跨目录依赖。按现有领域流程发布实际表结构、页面、接口及流程，形成 B0，核对真实表与正式 metadata、三页面可打开。
4. 先准备两个测试账号的角色分配和少量类别，再实测维护类别、提交、通过、驳回、本人/审批权限并留一条待审批。申请/任务/实例由真实业务链产生，不直接伪造运行表。业务验证后保存第 5/6 类关键值基线，它们是测试环境数据，不进入任何版本包。
5. 只改草稿标题/说明/节点显示名称形成 D1，保留 B0 正式内容；记录实际对象 ID、目录、moduleId、服务与依赖清单，以供采集与正式快照比对。
6. 记录两个隔离目标 B/C，预置无关页面/配置作为保留哨兵，准备已有授权资源；如无需业务运行，先只验证导入开发态。目标业务运行所需数据库、账号角色与领域发布另行按测试规范准备，不作为导入产品的自动动作。

**验收：** 三个业务页面与一个人工审批步骤数量准确；六组接口及真实表结构可核对；提交/通过/驳回业务和权限实测通过；B0/D1 分离；类别/申请行、UserRole 和实例不混入设计清单；同包导入 B/C 与目录部分复用各有独立验收入口。自动化边界用例仍覆盖本体、React 等，OA 不替代全部领域测试。

**交接：** 创建工具与实际操作、所有工件/节点/模块/角色/表 ID、资源绑定、B0/D1 和第 5/6 类基线、业务验证结果、B/C 保留哨兵。只写账号用途，不写密码/Token；失败或未验证项保持明确状态，不自动删除样例。

## S03 完整对象采集与依赖闭合

**主要位置：** `ApplicationVersionManagerImpl.createApplicationVersion`、`WorkspaceVersionArtifacts.export/stampSources`、`ExchangeManagerImpl` 导出方法与领域 DAO。

**实施内容：**

1. 新建或抽取 `ProjectSnapshotManager`，输出一个不可变采集结果，使用同库一致性读和明确资源修订摘要；网络 Git 不进入数据库读取事务。
2. 可移植应用 DTO 白名单，排除 gitConfig、IM群、环境凭据、成员、文件记录；共享资源只输出相关定义与引用。
3. 页面/API/流程/文档继续利用现有 codecs；补 singleton 与 workspace 结构，缺节点对象进入补充集合。
4. 以项目对象与资源关联为根收集表/字典/规则/表达式/本体依赖；不再只从 ER 文档收集表，也不按租户全量导出规则。
5. 补 RoleInfo S、RolePower A/M、OptDataScope、I18nMessage、模块树、公共模块和流程上下文配置；PUBLIC/ANONYMOUS 等内置常量及租户角色按外部定义处理。归档业务助手政策、定时API配置和已有常量定义，不导出助手聊天或作业执行数据。
6. 本体草稿与 OntologyDefine 正式快照分开，保留必要精确依赖；DRAFT 不复制页面/API/流程全部正式历史，但补齐本项目全部未删除且没有草稿的最新有效正式定义，无论是否被配置引用。精确旧版本只按必要依赖补充。来源 identity 使用批量索引。
7. 为交换建立 ALL/SELECTED 采集根：可信目录后代、所选文件和补充对象。复用同一引用扫描补齐必要项目依赖，输出用户所选/自动依赖/结构祖先；部分配置按关联对象/条目裁剪，不把 workspace 目录当 ModuleInfo，不静默扩大为全项目。

**验证：** 全量采集覆盖所有实体；部分采集包含目录全部后代及已列明必需依赖，排除未选兄弟文件/无关权限；空选择和越权节点拒绝。第 5、6 类数据及秘密无输出；不相关租户资源不输出；缺正式依赖生成可定位诊断；采集不修改数据库。

**交接：** 每领域采集函数、发布数据源候选、完整覆盖清单与仍需确认的字段，不以布尔 published 参数掩盖多种状态。

## S04 项目包与统一预检

**主要位置：** `WorkspaceArchive`、`WorkspaceFilePaths`、`WorkspaceArtifactCodec`、Gateway/Flow codecs 与相关测试。

**实施内容：**

1. 实现 `IDE原路径 + 必要的原生JSON后缀` 和 `.locode/` 布局，不增加固定 `workspace/` 根目录，不按类型重排业务文件；manifest、文件清单、portableKey 和现有工件索引共用事实源。模块/角色/scope等用聚合JSON复用现有导出，不逐对象拆文件。
2. workspace 保留有效业务扩展，排除在线 revision/receipt/outbox；根配置、资源与表侧文件全部纳入校验，不只校验工件文件。
3. React .page.tsx 和 modules、空 Markdown、未知但合法领域扩展可逆处理；保留当前 codec 的有效行为。
4. 固定序列化和排序规则、摘要非循环定义、重复内容比较规则；索引不重复存独立权威事实。
5. 同一读取器服务 Git 和 ZIP，不支持版本、类型或额外文件明确拒绝；删除旧 `files/` 包通道与对应保留路径、测试预期。
6. 生成不写项目 DB 的快照范围和摘要，记录覆盖、缺失和诊断位置。统一归档格式只校验存储完整性，不以业务诊断或依赖未闭合阻断 Git 保存与文件交换；模板导入在自身计划中证明目标绑定、权限和引用转换。格式标明 FULL/PARTIAL，selection 与实际对象和节点一致。部分包裁剪 workspace/index/配置侧文件并重算摘要，不能沿用原全包校验值。

**验证：** 一个 IDE 业务目录混放页面/API/流程/需求时，路径逐项一致；完整/部分包往返、必要祖先和跨目录依赖、无节点补充、空目录、rename、React模块、singleton、路径碰撞/穿越/链接及侧文件篡改拒绝。读取失败零 DB 写入；FULL/PARTIAL 不能混淆，所选内容变化引起包摘要变化。

**交接：** 唯一格式规范、可读 fixtures、摘要算法、codec 扩展点；删除旧包实现时所有活动生产调用和测试同批更新。

## S05 Git 基础与项目保存

**主要位置：** `GitRepoManager`、`GitRepoManagerImpl`、`GitVersionController`、`GitVersionServiceImpl`、`GitObjectVersion`，以及轻量持久操作记录。

**实施内容：**

1. clone/fetch/本地缓存初始化、空远端、已存在 Locode 分支、非 Locode 内容拒绝接管，保证分支配置明确。
2. 明确单 API 实例执行，按物理仓库进程内串行锁、expected HEAD、隔离 staging，只更新 manifest 管理树；不建设跨进程锁或租约。
3. 项目保存/状态/同步、普通分页历史、固定SHA、基础文件diff；全项目保存形成FULL项目快照，拒绝交换选择影响Git内容范围，单文档创建版本形成PARTIAL。DRAFT、RELEASE与ZIP文件交换使用统一归档格式校验，完整保存appSetUp JSONObject和原生正文，不以业务字段值和引用完整性阻断Git保存/同项目原样恢复/正式版本标记；RELEASE不允许DRAFT正文。FULL仅声明范围，文件交换不检查业务就绪状态；模板导入统一处理目标绑定、权限和引用转换。读取不checkout，不建设高级领域diff或历史缓存层。
4. 全部 push ref 状态判错，验证实际远端；移除 hard reset/force push 和未调用旧方法，更新活跃 `gitSync` 调用。
5. 替换单对象另一套包布局；需要保留对象历史时，从项目提交中的 stable objectKey 过滤，不保留旧恢复 API 别名。
6. 同步请求执行，先保存 operationId、客户端幂等键、冻结包位置/摘要、阶段/结果，再做副作用，为 S09 复用。增加按当前项目和原幂等键查询，覆盖响应超时未收到 ID；超时/重启后查原操作、显式核对重试，不自动续跑，不重新采样内容。未决操作的冻结包不按普通临时文件清理。

**验证：** 本地与 bare 远端测试中文路径、受控删除、无关文件保护、分支差异、无变化保存、并发 HEAD、保护拒绝、网络失败、不同 ref 推送、只读历史不改 HEAD、重复同步幂等。然后在 TestDB 隔离开发分支做首次真实保存并读取远端 commit 证明。

**交接：** 实际分支/commit、远端验证记录、各失败码，明确本地提交与远端同步是否分别完成。

## S06 来源身份与批量映射

**主要位置：** `WorkspaceVersionArtifacts.plan/findSource/assertTarget/stampSources`、sourceId 查询 DAO、持久映射表。

**实施内容：**

1. 唯一映射键为目标项目、来源项目身份、类型、portableKey；同目标重复导入复用，同项目恢复保留合法原键。不给另建副本预留namespace。
2. 完整分配应用、模块、角色、scope、页面、接口、流程、文档、表、关系、目录/文件节点 ID，不包含本期排除的文件库实体迁移。
3. 批量加载目标对象、来源映射、节点、tombstones，建立 HashMap/HashSet 正反索引；消除 containsValue/逐工件全扫描与 N+1。
4. 保存 lastImportedTargetDigest 检测目标修改；同映射同内容复用，内容差异默认冲突，仅明确更新本次所选已导入对象。未选/源包未出现对象保留。唯一约束保护并发，不按名称认身份，不做 base 存储、三方合并或自动删除。
5. 现有 sourceId/archiveSources 一次性转入新来源记录，无法证明来源的条目列歧义，不猜测。

**验证：** A/D 源相同旧 ID 导入 B 不串对象，B/C 目标主键独立；先导入一个目录再导入另一目录，共同依赖和同内容对象不增副本；合法局部语义 ID 不改，目标手工修改能检出；测 100/1000 对象规划与 DAO 调用数，不做 10000 对象专项。

**交接：** 映射schema、键构成与批量索引入口、冲突报告、实际性能数据。

## S07 引用转换与资源计划

**主要位置：** `WorkspaceReferences`、领域 codecs/ReferenceAdapter、资源 DAO/Manager、角色权限与本体领域。

**实施内容：**

1. 当前引用算法已是结构化递归，保留这一路线；用领域路径和 discriminator 契约替换全局字段名启发式，extract/rewrite/validate 使用同一规则源。
2. 覆盖 API/页面/流程/模块/表/关系/文档/workspace，本体scope与正式来源、RolePower A/M、optScopeCodes列表/特殊all、字典树与源key。
3. 局部语义ID与文案不改，复用已有明确结构化契约；不新建脚本/SQL/Markdown/React通用AST转换，无法确认的必要动态引用定位并阻断，不重加全文UUID替换。
4. 服务、字典、规则、表达式、租户角色、外部文件默认绑定目标已授权资源；能力/摘要不匹配、同名冲突、R/W授权提升明确阻断。
5. 一期只绑定已有字典/规则/表达式和内置资源；缺资源提示现有管理入口准备后再预检，不实现包内创建和共享覆盖。metadata映射基于真实服务/表，源formal仅作provenance。
6. 生成不可变 ImportPlan：源摘要、所选 typed keys、必需依赖、目标目录、模块/资源映射、新增/复用/明确更新/保留项、冲突、目标 revision/generation、fingerprint 和有效期。包内未选必需依赖须补选或绑定兼容目标，不能悬空。目录不是业务模块；只取所选配置条目，不全量替换上下文/权限。Git 全项目恢复另列移除，此步始终 dry-run。

**验证：** 所有必须内部引用闭合，外部绑定权限成立；正文旧ID允许存在、平台引用不可悬空；本体storageId正确重算且审核回执清除；RolePower M不映射成API；资源缺失/冲突无DB写入。

**交接：** 唯一引用契约和测试表、资源选择合同、可执行计划样例。明确暂不支持的动态脚本和方言迁移。

## S08 同项目恢复与写入代数

**主要位置：** 项目 restore Manager、workspace commit/consistency、各设计 DAO/Manager、项目 revision/generation、shell 同步请求协议。

**实施内容：**

1. 固定 SHA，按项目源身份校验，只接受 FULL 快照构建全项目开发态 replace 计划；新增修改移除和共享影响全部列出，不开发 Git 局部 scope 选择。交换包的部分选择不能调用该路径。
2. 同项目保留合法原 ID，硬删除 ID 冲突报错，跨项目包拒绝使用该路径；源在线 revision 不倒退写回。
3. 源版本、当前保护快照和已应用检查点使用 version storage 合同冻结。执行前验证 fingerprint、固定 SHA、租户/应用/项目身份、原生归属、JSON/路径/摘要、HEAD/revision/generation/configRevision 与权限；不检查接口字段值、业务引用完整性或配置类型。完整 appSetUp（含扩展、旧类型、空对象和null）及项目开发正文同事务恢复，JSON docContent经明确codec写回数据库字符串。
4. 表基线只是来源，重算设计状态，不执行DDL、不伪造正式表事实。共享表越权或待删除角色仍被UserRole引用时阻断整次恢复，不悄悄部分恢复。
5. 不调用会级联删除 UserRole、项目成员、IM或实例的通用删除方法。权限和本体缓存提交后失效。
6. 所有活动设计写入口识别 generation，Outbox任务创建时持久化generation，缺失/过期请求拒绝，不能给旧任务贴新generation重放；恢复写入、revision/generation和回执同事务提交。后续 Git记录失败保留 `DB_APPLIED_GIT_PENDING`，可以重试确切恢复结果。

**验证：** 新增修改删除往返、ID保留、原始appSetUp与缺依赖接口恢复、JSON docContent字符串往返、错误来源/正文归属拒绝、事务中途异常完整回滚、共享/运行引用保护、过期计划与旧 generation 请求拒绝、运行表行数及关键值不变、物理库无 DDL；恢复后生成新提交，历史完整。

**交接：** restore plan 与保护快照、generation 接入清单、真实检查结果。复用 S06/S07 的共同原生身份、归属和并发锁核心，同项目原键恢复不执行导入引用重写或业务可用性证明。

## S09 正式快照与发布 tag

**主要位置：** `ApplicationVersionController`、`ApplicationVersionManagerImpl`、`ApplicationVersion`、DAO/SQL、Git tag 和 operation 记录。

**实施内容：**

1. 冻结全量正式页面/API/实际生效流程、MetaTable/Column/Relation 和正式本体依赖，要求 FULL；当前文档与配置明确状态为 current。部分交换包不直接成为发布快照。
2. 正式来源与草稿分开采集，RELEASE不允许DRAFT正文；发布版本标记使用version storage，不重复检查编辑器负责的参数值、配置类型、引用完整性或旧业务诊断。预览核对身份/格式/路径/摘要、当前revision/generation/HEAD和标签事实；不调用当前“发布所选”。
3. 标签唯一约束、项目命名空间注释 tag、commit/tree/digest/版本记录绑定；tag 不覆写、不删除重建。
4. 实现版本 PREPARING/SYNC_PENDING/RELEASED/FAILED，操作 state/phase 独立记录本地 commit/tag 和失败步骤；只有远端 tag/commit 证实后 RELEASED，不增加版本 LOCAL_READY 状态。
5. 处理提交成功、tag失败、推分支成功推tag失败、远端成功DB失败、重复点击/崩溃后的核对重试；冻结产物不得重采样。
6. 移除旧草稿“应用发布版本”混合入口、批量 mergeStatus=N 就全部设Y、直接导入运行环境和破坏性发布版本删除合同。

**验证：** 草稿故意与正式不同，发布树只包含规定正式内容，含DRAFT归档拒绝；原始appSetUp、缺业务依赖及旧ERROR元数据可创建正式版本标签和下载原生ZIP；错误身份/路径/摘要拒绝；真实GitLab tag可解析到记录的commit；同名不同内容拒绝；状态不能伪报成功；各失败步骤重试不产生内容不同的新版本。

**交接：** 一个 TestDB 真实发布版本、tag/commit/digest、故障注入结果、未覆盖的远端保护行为。

## S10 整体/部分导出与上传暂存

**主要位置：** 原 `downloadVersion/uploadVersion/preflightVersion`、新增 ExportPlan、统一采集/包 reader、文件响应与短期暂存管理。

**实施内容：**

1. export-sources 提供 CURRENT 或固定 RELEASE 的可信文件树、补充对象 keys、来源 revision/commit 和权限诊断，版本选择不能使用当前 IDE 树。当前开发导出直接冻结服务器开发内容，ALL/SELECTED 及必要依赖生成 FULL/PARTIAL；无需 Git 配置、先提交或先发布，不创建 ApplicationVersion/commit/tag。ExportPlan 绑定来源 revision、实际所选及依赖、摘要和有效期，来源已变则要求刷新选择。
2. 指定版本整体下载从固定 commit 受控树生成 ZIP；部分导出仍只读该 commit，重建范围/index/manifest，不改原全量版本，不从当前 DB 补正文。两种来源复用选择与打包核心，不增加 ZIP 缓存层。
3. 复用授权文件响应与 Blob 客户端，下载只读冻结产物，不返回服务器路径，不建短期凭证系统；保证解压正文相同，不保证 ZIP 压缩字节完全相同。
4. multipart 上传，uploadId 绑定用户、实际租户、当前目标项目、摘要和有效期；隔离暂存及限额，校验全部包后返回可选择树/对象和依赖，不猜测磁盘文件名。
5. 上传/预检不写项目 DB 或目标 Git。同 ZIP 导入 B/C 时分别上传，跨目标使用旧 uploadId 拒绝；到期清理只处理核实位于暂存根内的目录，不删除 Git 仓库、项目用户文件或未决写操作的冻结产物。

**验证：** 无 Git 项目可整体/一目录导出当前已保存内容，未选正文不在包内；导出预览后修改 DB，原下载仍读冻结内容；修改 TestDB/工作树后下载旧版本仍相同，部分版本导出没有 Git/tag 变化；授权、跨目标 uploadId、ZIP 重名/穿越/展开限额/额外文件拒绝且零项目写入。

**交接：** 一个可校验的 TestDB ZIP、对应远端证据、上传报告样例和暂存清理规则，不在进度文件附秘密内容。

## S11 所选内容追加事务

**主要位置：** `ProjectImportManager`、原 `importVersionToDraft/importVersionToPublished`、Exchange领域写入及workspace提交。

**实施内容：**

1. 执行固定计划前复核上传归属、摘要、所选集合/依赖、目标目录、模块/资源映射、fingerprint、目标 revision/generation 及权限，禁止客户端修改计划目标 ID。开发包导入不要求 Git 或源应用版本记录。
2. 只写计划中的模块/上下文条目、设计正文、关系、角色权限增量、目标 workspace 增量和持久映射，同一项目数据库事务；所有 ID 已分配。用“目标现状＋增量”提交 workspace，保留其他节点/tombstones/来源映射，路径冲突先处理。
3. 页面/API/流程一律开发态；表设计草稿，不写DDL；本体按目标scope变成待审核草稿，不伪造正式索引。
4. 全部/部分包导入都不替换项目容器。禁止沿用 importApplicationInfo 整体更新或 importFlowContextDefines 清空列表；保留目标 ApplicationInfo/全局设置、未选配置和文件。既有 singleton 无可信同源映射时只保留/略过，必需依赖无法绑定则阻断；只有本次所选且此前已导入的映射文档才可确认更新。相同来源同内容复用，差异冲突确认后只更新所选已导入对象。无目标删除、三方 merge 或来源升级删除。
5. 操作幂等键/回执、映射、revision/generation 同项目写入事务提交；提交后缓存失效。不自动保存 Git 或创建应用发布版本，用户以后另行全量保存 Git；只绑定已准备资源，不新增跨库创建补偿流程。
6. 删除旧运行环境导入和版本包附件通道。仍有其他业务用途的Exchange方法必须明确活动调用，不因本次包改造误删。

**验证：** 整体包只选一目录、部分包再选子集追加现有项目；同包分别导入两个目标，主键/引用独立；分批导入共同依赖复用，差异默认冲突、确认更新仅作用所选对象。目标 ApplicationInfo、未选节点/配置/上下文/权限/5/6 记录不变；中途异常全回滚，Git 无副作用。

**交接：** 导入回执、隔离目标项目标识、主键与引用比对报告、回滚证据和旧入口清理清单。

## S12 IDE 导航与 Git 版本界面

**主要位置：** 新 `packages/editor-plugins/version-release`、preview插件注册、shell命令/API绑定、ActivityBar排序测试、synced-vfs协调。

**实施内容：**

1. 入口文字“版本与发布（git）”，order95，位于issues90与im项目组员100之间，应用IDE模式下显示。
2. 使用已有workbenchMode/primaryPanel/workbenchViews；主题、侧栏与表格复用Issues/设置控件，不向engine/editor-ui写领域业务。
3. 一个工作台三个页签；Git状态、保存预检、分页历史、固定SHA、基础文件diff、原操作状态和显式重试；配置入口跳转S02唯一表单。
4. 全项目恢复预览；脏标签/未完成同步先阻断并链接已有保存/导出，干净后冻结并执行，成功失效旧队列重载 VFS。超时、断网、结果未知时继续阻止保存并允许读取/导出；查原操作，确认未落库或已完整回滚才恢复编辑，成功则重载。不做跨标签协同。
5. 用户自定义排序沿用插入规则，切项目取消旧请求与状态查询；不做高级分支图、动态多工作台或局部恢复UI。

**验证：** 新/旧持久排序入口正确，无后端项目不显示；主题/窄宽度/错误空状态；过期预检不能执行；后端成功但UI刷新失败准确提示；旧outbox或脏标签无法回写覆盖恢复结果。

**交接：** TestDB可操作的Git工作台、导航/宿主测试、实际UI验证截图或记录。

## S13 共用导出面板与应用版本界面

**实施内容：** 先实现整体/部分共用导出面板：读取 S10 的 CURRENT/RELEASE 来源树与补充对象，ALL/SELECTED 勾选、服务器已保存提示、必需依赖预览、冻结下载。当前开发导出入口放“功能复用”页签，不受 Git 配置门禁影响。随后实现版本列表、正式来源预检、标签/说明、tag/commit/digest、operation 状态、待同步重试与固定整体 ZIP；版本部分导出复用已完成面板并固定 versionId，不修改发布范围。复用授权 Blob 并释放 URL，请求前保存幂等键，超时查原操作，不盲目重发，不做复杂审批或推广管理。

可分 S13a 共用导出面板、S13b 版本列表/发布两个会话；S14 只接入导入能力，不反向提供 S13 依赖的导出组件。

**验证：** 无 Git 项目也可开发整体/目录导出，空选择/必需依赖/来源过期提示准确；旧版本目录与当前 IDE 不同时仍按固定来源树选择。草稿不同仍只发布正式内容，tag 失败不报成功，下载旧版本不读当前 DB；无权限/401/网络失败处理正确。

**边界：** 保留现有页面/API发布中心，其职责是正式发布设计；新“应用版本发布”仅冻结既有正式设计，两按钮文案和流程明确。

**交接：** 一个从TestDB UI完成的真实tag版本与ZIP下载验证。

## S14 功能复用界面与工作区刷新

**实施内容：** 在 S13 已有“功能复用”导出入口旁接入包导入，复用现有 Ant Design Tree/目录选择/Drawer。当前目标上传校验、包内 ALL/SELECTED、依赖补选或目标绑定、目标目录、业务模块/已有资源映射、新增/复用/明确更新/保留及冲突、执行结果。复用 S12 同步保护、S11 typed 计划和 S13 选择控件，不开发目标项目选择/新建、副本、三方 merge、upload 复用或跨标签协调。

建议按三个会话交接：S14a 上传及包内选择树；S14b 依赖与目录/模块绑定；S14c 执行、同步刷新和错误路径验证。共享选择控件和 typed DTO，避免一个长会话同时改整条操作链。

**验证：** 选择目录包含后代，空选择拒绝，必需依赖不能直接取消而留下悬空引用；无 Git 开发导出可用，整体包仅选一目录追加现有项目成功且其他内容保留。必需资源未映射、伪造目标、plan 失效/选择后改目录被拒；多次点击幂等；切项目不污染状态；旧队列拒绝、结果未知仍冻结；结果显示开发态及仍需领域发布项。

**交接：** TestDB 一目录开发包、整体包选目录、部分包再选子集的 UI 操作结果；两个已有隔离项目保留原内容且来源映射正确，宿主状态恢复与错误路径验证。

## S15 完整联调与收尾

1. 按一期矩阵验收 TestDB 配置、全量 Git 保存/恢复/正式 tag、固定整体/部分版本 ZIP、无需 Git 的整体/目录开发导出、整体包选目录与部分包选子集追加已有项目、重复选择复用/差异确认更新；不验收二期副本/merge 功能。
2. 独立比对1至4各实体字段、workspace/正文/源码、全部平台引用；在目标项目/fixtures准备后建立5/6既有数据基线，证明版本操作没有覆盖或删除它们。登录、操作审计、版本操作回执的必要增量另计，不要求所有运行表行数完全静止。表设计导入不执行DDL，目标正式发布须另外按领域流程验证。
3. 验证远端拒绝/断网/tag冲突、DB中途失败、超时/重启后显式原操作核对与重试、单进程并发/外部ref变化、旧generation及越权；不验收自动续跑或多实例锁。
4. TestDB真实规模及100/1000对象检查扫描/查询/耗时，设包限额；10000对象、超大包专项和缓存优化延期，不新建性能平台。
5. 清理旧单对象文件布局、未调用危险Git方法、旧在线Locode GitLab逐文件pull接线、运行导入与附件版本通道。项目由管理平台创建，IDE 只打开和切换已有项目；旧 GitLab OAuth 工程选择、克隆和分支链路一起移除，Git 配置统一到原生“版本与发布”。修正app-settings README，不虚构不存在的旧版本页。
6. 全仓搜索旧路由/配置字段/formatVersion/导入方法，更新活动文档、技能和测试；不维护兼容别名和资源副本。
7. 依据改动运行core定向及必要回归、前端插件/shell/preview测试、type-check、plugin边界、受影响构建和Playwright；真实DB测试须显式连接且确认没有skip。
8. 完成进度、最终API/包规范、测试报告与运维说明，列出剩余约束：不备份运行/业务数据、不自动迁移DDL/方言、动态脚本需声明引用。
9. 对追加导入单独做未选数据不变断言：目标应用设置、workspace 其他目录、模块上下文、权限关联及运行/业务数据；源目录不等于业务模块，不会隐式扩大导入全部配置。原全量 Git/tag 不因导出/导入内容选择而改变。

**最终验收：** 用户能完成全量 Git/发布和开发功能复用：从 A 选择一目录导出，或从 A 整体包中只选该目录，追加到已有 B 且其他内容保留。实际远端 commit/tag 和所选 ZIP 内容可验证，同包也可分别导入 C 且主键/引用独立；Git 恢复与全量快照一致，PARTIAL 包不得走此路径；没有超范围写入或隐式共享资源覆盖，所有失败有真实状态及恢复路径。

## 建议验证命令

具体类名与包名随最终实现调整，不为命令通过而添加空测试。后端示例从根目录执行：

```powershell
mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=WorkspaceArchiveTest,WorkspaceArtifactCodecTest,WorkspaceGatewayCodecTest,WorkspaceFlowCodecTest,WorkspaceReferencesTest,WorkspaceVersionArtifactsTest,WorkspaceVersionPackageTest,GitVersionPackageTest,GitObjectWorkspaceTest' '-Dsurefire.failIfNoSpecifiedTests=false' -B
```

新合同替换旧类后更新上述列表并加入有实质断言的snapshot/restore/release/import测试。`WorkspaceMysqlRoundTripTest`需要显式配置`locode.archive.connections`，不在命令行或文档记录连接秘密；只有实际执行且未跳过才计入数据库验收。没有触碰job-orchestration operators时无需运行耗时middle-platform测试。

前端在`locode-www`先执行受影响包定向测试，例如：

```powershell
pnpm --filter @shenbi/editor-plugin-app-settings type-check
pnpm --filter @shenbi/locode-shell test
pnpm --filter @shenbi/preview test
pnpm lint:plugin-context-boundaries
pnpm test:plugin-context-boundaries
pnpm type-check
pnpm --filter @shenbi/preview test:e2e
```

app-settings当前没有test脚本，相关断言在preview的`src/runtime/ApplicationImSettings.test.tsx`和shell的`src/locode/application-im-settings.test.ts`宿主运行。根pom默认skipTests=true，定向测试必须显式传`-DskipTests=false`并核对实际执行数量，不能仅以test目标名判通过。

新插件的test/type-check命令以实际package.json为准；若现有包无该script，记录并使用所属测试宿主，不声称命令已通过。修改共用协议或注册后按影响补lint/build。检查已经通过且没有新增疑点时，继续交付，不无理由重复全量测试。

## 后续会话启动指令

后续每次可使用以下格式，明确本次边界：

> 请按 document/delopAndVersion/Description/project-version-and-release-design.md 和 document/delopAndVersion/process/project-version-and-release-plan.md 执行 Sxx。先读取 project-version-and-release-progress.md 及工作树，复用前序已确认合同，只完成该步骤及其必要测试，更新进度和下一会话入口。测试项目为 TestDB，Git凭据使用已授权配置，不在输出中记录秘密。严格遵守根及locode-www AGENTS.md，不实现本期排除的运行/业务数据迁移。

S01 完成后按进度记录进入 S02；T01 用现有能力准备 TestDB 请假 OA，可与 S02 独立会话并行。S02 在具备秘密配置接口后设置 Git；S05/S09 开始真实 Git 写入验证；S15 分别验收目录复用和同包导入 B/C，以实际 UI 与远端/DB 证据结束。只凭对应步骤的实际交付和验证标记完成，不提前将计划事项标成已实现。
