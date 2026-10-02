# 项目版本与发布实施进度

用户最新指示（2026-10-02）：已授权提交并推送本任务代码，排除无关 metadata/process/task-histories.md。继续在当前会话执行；不按小切片主动换会话，只有频繁上下文压缩使当前会话效率明显降低时才另起会话。以下“下一起点”是工作顺序，不是停止本会话。

更新日期：2026-10-02。本记录用于逐会话交接，不记录 Token、密文或其他秘密。

## 当前状态

用户已确认方案并要求连续推进。**以本页及[续接记录](session-handoff-20261002.md)为当前事实入口**；[备用首条提示词](next-session-prompt.md)仅在需要新会话时使用。任务检查点 `12746d1af` 和恢复提交 `6c36664e4` 已推送；随后冷 Git 缓存、导入资源/精确版本 UI、在线旧同步清理、严格 no-op 回执及 MySQL 迁移表达式修复已完成定向验证，本轮统一提交以 Git log 为准。operation/mapping/release 三类 DDL 已实际应用，新 Java17 API 已在本地 8080 部署，登录、5173 代理及实际拒绝检查通过。三项 dev origin 测试失败已修复，无需用户改本地配置。下一工作顺序是确认 TestDB 位置并执行 OA、完整 MySQL B/C、真实恢复/运行基线、远端 GitLab 和浏览器验收；这些验收未完成，不能称一期交付。下文历史切片结果按当时记录保留，不代表当前全仓测试通过。

## S0～S15 当前状态（2026-10-02）

S0 为方案确认，原实施表从 S01 开始。源码、测试、部署和验收分别记录；步骤未满足实际验收前不标为整步完成。

| 阶段 | 当前证据 | 剩余工作 |
| --- | --- | --- |
| S0 方案 | 已确认一期范围、原生 JSON、Git 全量/交换部分追加、B/C 独立键 | 无待决策业务规则 |
| S01 契约 | 已冻结并有执行向量；恢复七字段已同步 | 随实现维护 |
| S02 配置 | HTTP Token/设置及配置测试；5 项目迁移已验证，已本地部署 | TestDB 配置、联调 |
| S03 采集 | 原生全量/部分采集与 typed 依赖测试通过 | OA 真实内容基线 |
| S04 项目包 | PrettyFormat、FULL/PARTIAL、统一预检测试通过 | 真实包验收 |
| S05 Git | 保存/历史/固定读取/重试及冷缓存原父链测试通过；已本地部署 | 实际 HTTP/GitLab 全链路 |
| S06 映射 | 持久来源映射、B/C 独立分配测试通过 | 完整实际 B/C 验收 |
| S07 引用/资源 | 依赖、转换、授权和配置测试通过 | 真实资源绑定验收 |
| S08 恢复/门禁 | 门禁、恢复持久编排/重试及严格 no-op 已接；已本地部署 | MySQL 竞态、真实恢复与完整运行基线验收 |
| S09 发布 | 正式包、tag、失败重试测试通过 | 实际远端 tag 验收 |
| S10 交换 | 整体/部分导出、上传冻结和预检测试通过 | 真实下载/交换 |
| S11 追加 | Apply8、配置 DAO、同包 B/C H2 测试通过 | 完整 MySQL/UI 验收 |
| S12 Git 工作台 | Restore/diff、真实 replacement 已接；在线旧 GitLab VFS 同步入口已移除 | 浏览器验收 |
| S13 发布/导出 UI | 面板及依赖/最终绑定显示已接；受影响应用构建通过 | 实际发布/交换交互验收 |
| S14 导入 UI | 资源/包外文件/精确版本绑定、更新确认、缓存替换及严格 no-op 已接 | 真实 B/C、选择范围与浏览器验收 |
| S15 全链路 | 三类 DDL 已实际应用、API 已本地部署；登录/代理 smoke 通过；T01 仅离线准备 | OA、B/C、远端与完整运行基线验收 |

用户进一步确认：现有 Git/版本接口没有真实投入使用、没有其他调用。两控制器按新目标直接改造，废弃接口及旧合同直接删除，不保留兼容路由、旧格式读取、旧来源映射迁入或双实现。能满足目标的 Git 与原生领域读取、导入主键替换实现优先改造复用；归档不使用业务 codec 格式转换，其他活动领域行为和用户数据仍须保护。

## S01 交付

| 交付 | 文件及内容 |
| --- | --- |
| 归档/API 合同 | [s01-archive-and-api-contract.md](../Description/s01-archive-and-api-contract.md)：全量 Git、CURRENT/RELEASE 交换、选择与依赖闭合、固定计划执行、授权及下载 |
| 领域/引用矩阵 | [s01-domain-and-reference-matrix.md](../Description/s01-domain-and-reference-matrix.md)：1～4 实体与状态、真实引用路径、复合主键、5/6 排除断言、后续领域验证入口 |
| 持久化/操作合同 | [s01-persistence-and-operation-contract.md](../Description/s01-persistence-and-operation-contract.md)：identity/revision/generation、状态、幂等回执、来源映射、最小迁移位置与真实长度约束 |
| 替换/写入清单 | [s01-active-callers-and-write-gates.md](../Description/s01-active-callers-and-write-gates.md)：旧接口替换、活动 Workspace/领域/MCP 写入口、Outbox 门禁、OAuth 独立用途、文档和技能清理 |
| 机器格式 | [manifest schema](../Description/contracts/project-manifest-v2.schema.json)、[command schema](../Description/contracts/version-command.schema.json)，采用 formatVersion 2 |
| 合成向量 | [fixtures README](../../../locode-platform-core/src/test/resources/project-version-v2/README.md)、FULL/PARTIAL 两包、commands/expectations；不是 TestDB OA 或生产 codec 输出 |
| 校验工具 | [validate-s01-contracts.mjs](scripts/validate-s01-contracts.mjs)，使用已有前端 Ajv 8 与 Node 标准库，无新依赖 |
| 主文档同步 | [详细方案](../Description/project-version-and-release-design.md)、[分会话计划](project-version-and-release-plan.md)，已同步用户确认、直接接口替换与最终状态合同 |

FULL 向量有 29 个对象、33 个清单文件、30 条依赖；PARTIAL 有 10 个对象、14 个文件、14 条依赖。覆盖草稿/正式差异、未引用正式页面、无节点 API/表、循环调用、角色 A/M、scope 特殊值、字典树、本体精确版本、React 源码、表关系、空目录、长节点 ID、普通正文及外部文件引用。外部文件仅记录引用，不归档文件实体或附件字节。B/C 主键独立目前是预期映射向量，真实分配/落库待 S07/S11 验证。

矩阵内的扩充 fixtures 表是 S03/S07 的后续领域验收目标；本次最小向量不能替代完整字段提取、实际 codec 正文验证和运行保护测试。

## 冻结决定与源码发现

1. Git 保存/恢复/正式发布始终 FULL；开发交换支持 ALL/SELECTED，CURRENT 无需 Git，RELEASE 按固定 commit。导入始终向当前目标追加合并，不覆盖应用容器或删除未选内容。同包分别导入 B/C 是一期独立验收要求。
2. 一个稳定 typed objectKey 只有一个对象，草稿/正式放 definitions。来源身份用独立 projectIdentity，不能由 applicationId、名称或 Git URL 推断。
3. projectRevision、generation、configRevision 用 BIGINT；HTTP 非负十进制字符串，上界为 9223372036854775807。现有 workspace revision/baseRevision 保持独立语义。门禁必须覆盖实际领域/MCP 直写和持久 Outbox。
4. 应用 ID 允许现有自定义 32 字符，不能假定总是 UUID22 或七位。通用模块使用 applicationId + `_common`，可达 39 字符；现有 SQL 多处模块/引用列为 32、模块 applicationId 为 8，后续须核实真实 DDL 后统一容量。OptDataScope 注解长度 16 与 UUID22 生成器的差异也需核验，不能猜测已有实库已截断。
5. Flow 配置和 i18n 的真实复合键可超过 128；Workspace 节点 ID 接受 160。portableKey/targetId 的 128 是索引容器上界。复合、合法长标量及占用保留 `sha256:` 前缀的键用规范 `{kind,sourceKey}` 摘要；同表 sourceKeyJson/targetKeyJson 保留完整原生键，命中后比较完整 tuple，不截断、不把摘要当业务主键。
6. 版本状态为 PREPARING/SYNC_PENDING/RELEASED/FAILED，操作 state/phase 独立。本地 commit/tag 是操作阶段，不另设版本 LOCAL_READY。
7. 持久操作只含 SNAPSHOT/RESTORE/RELEASE/IMPORT。EXPORT_PLAN 是 30 分钟只读冻结计划，不建持久操作回执、版本或 Git 动作；未决写操作产物不按此 TTL 清理。
8. Git 只支持 HTTP/HTTPS Token。gitConfig 保存 Git 专有公开字段及服务端密文，不建设凭据引用表；appSetUp 接收运行字段。现有解码入口不能证明加密写入已完成，S02 必须实证密钥、写入、脱敏输出和一次性迁移。
9. 正式流程需按现有可运行状态判定；审批页面读取 C 节点 optCode，查看页面读取 optParam.viewPageId；Gateway 字典字段是 config.catalog。不可沿用旧最大正版本或宽泛 JSON 字段搜索。

## 实际验证与环境操作

| 项目 | 结果与范围 |
| --- | --- |
| `node document/delopAndVersion/process/scripts/validate-s01-contracts.mjs` | 最终通过 **23 项正向、28 项拒绝断言**。schema、文件 bytes/SHA、封套摘要、引用闭合、精确版本、JSON pointer、范围、复合/长键、BIGINT 溢出及负面命令 |
| 生成过程 | 首轮扩充发现原合成 modules 文件为单对象，按聚合配置合同统一 FULL/PARTIAL 为数组后生成完成；随后文件 SHA/摘要与全部校验通过 |
| Python jsonschema 环境探测 | 系统与内置 Python 均未找到该库；未安装，改用仓库已有 Ajv 8 完成 schema 校验 |
| 文档/格式检查 | 通过：63 个文件的 UTF-8/无 BOM/LF/尾换行/尾空格检查，51 个 JSON 解析、114 个本地 Markdown 链接、代码块闭合；`node --check` 与 `git diff --check` 均 exit 0。格式统计不含既有 task-histories.md |
| Maven、前端功能测试/构建 | 未运行：未修改业务 Java/活动前端实现。上述契约脚本不代表这些测试通过 |
| 数据库迁移、GitLab、TestDB | 未执行；没有新增配置、commit/tag、operationId、测试对象、运行行或远端验证结果 |
| 服务与工作树 | 未 pull/sync/切换分支或重启服务。既有 `document/metadata/process/task-histories.md` 改动保留；本步只改版本文档、schema、脚本和新增测试资源 |

## 下一会话：S02

2026-10-02 S02 已连续开始：并行实现后端配置、一次性迁移及前端唯一表单。真实测试库 MySQL 8.0.30 的 application_id/top_unit 为 varchar(32)、git_config 为 varchar(2000)、app_set_up 为 longtext；88 个项目原始行及列元信息已保存到用户目录受 ACL 保护的私有备份。14 个项目需迁移运行字段，未发现 gitConfig 未知 owner；appSetUp 的 im/mobile/optAgent 等扩展须原样保留。尚未 apply DDL 或数据迁移。

GitLab 项目 API 只读验证成功：项目 703、HTTP clone URL `http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo.git`、默认分支 main、Token 读取有效；没有 commit/tag/push。系统代理访问曾超时，直连请求成功。用户要求不例行检查 VPN，仅在实际 Git 访问必要时检查或重连；不可达可记录并跳过远端验证。

本机 8080/5173 服务尚未启动。浏览器读取 TestDB 被工具安全策略拒绝，原文原因是 URL 协议限制；未换浏览器或绕过限制。继续用后端 API、定向测试及独立测试宿主验证。当前后端所连 locodetest 未找到 TestDB，已异步向用户核实是否在此测试库新建或使用其他后端，等待期间不停止独立实现。S02 尚未完成，真实迁移、TestDB 设置及验证以最终记录为准。

先读本记录及四份 S01 合同，再按计划 S02 实现 HTTP Token 配置、运行字段迁移、唯一配置表单与 TestDB 设置；不重做全仓审计，不受旧公开接口约束。优先完成可验证的秘密保管和单一 appSetUp 运行读取，再设置用户已授权的测试 Git 配置。核实真实 HTTP clone URL；GitLab 页面地址不能直接当 clone URL，不使用 SSH。

最小起点：`ApplicationInfo`、`ApplicationController`、`ApplicationManagerImpl`、`GitRepoManagerImpl`；前端 `app-settings`、shell 的设置命令及应用运行设置消费者。改变活动前端前读取 `locode-www/AGENTS.md`。实际迁移前查询真实表结构并备份受影响 JSON，不使用生产猜测 DDL，不输出 Token 或密文。

T01 可另一个会话独立执行，按 [请假 OA 准备规范](../Description/leave-approval-test-fixture.md) 用现有平台能力创建真实样例，和 S02 协调 TestDB 写入。当前合成包不得上传 TestDB。S05/S09 才开始隔离真实 Git 写入验证。

最小验证入口：本步契约脚本；S02 中受影响 Git/config Java 定向测试显式加 `-DskipTests=false`，前端使用真实测试宿主和实际 package.json 命令，不能以跳过测试的构建充当通过。若后续 pull/sync/切换分支再重启，严格执行根 AGENTS.md 的后端双阶段构建与前端依赖安装流程。

S01 后仍维持 32～50.5 人日的初始总估算，尚无实际导入/联调性能证据可据此缩减。键容量和直写门禁是已明确的实施成本；后续各步按真实修改与验证再校准，不为旧接口兼容或二期框架计费。

## 连续实施记录：S02～S06（2026-10-02）

S02 后端专用配置、AES-GCM、白名单与 CAS、前端唯一 HTTP Token 表单和 appSetUp ownership 已实现。首轮 11 类 Java 定向测试 **33/33 通过，0 跳过**；前端 shell 27＋preview 10，合计 **37/37 通过**，三处类型与插件边界检查通过。首轮 Java 包含之后删除的旧单对象内部测试，只记其当时结果；新接口能力不以这些旧用例代替验收。

真实 MySQL 结构迁移已执行 `20261002_application_git_config_schema.sql`：git_config 扩为 TEXT，新 identity ASCII binary 可空，三个 BIGINT 默认0及 identity unique 索引。先在独立自建 probe 表验证异常定义拒绝、正常执行与重复执行，再清理该 probe；真实执行前按主键逐字段比较私有备份，执行后 **88 行全部原字段不变**。备份实际文件 SHA256 为 `449be7f3401eb3f0ef5fb8c1a814eca0ca3dd410d1488fc16e7388e707fe483e`，早先人工记录摘要不作为执行依据。

后端 core 安装、API 打包和本机启动已成功，PID记录在受保护目录，8080登录和5173 API代理均有真实验证。当前运行的是该次 S02 打包；之后 S03/S04/S05 源码更新尚未再次打包部署。无 pull/sync/切分支。测试进程禁用流程定时执行，不启动旧独立 IM 服务。

当前文档测试管理员只有主租户维护权限。跨租户预检返回403后，没有绕过权限或更换账号越权：显式维护 **5 个有权项目，其中2个运行配置项目**，其余83项目原字段、身份空值和零计数器均保持不变。5个项目 identity 唯一，按实际变更核对计数器；运行 JSON 等价、IM/未知扩展保留、再次apply不变均已通过数据库与HTTP核验。其他租户须由其管理员显式迁移，现有身份列不能据此收紧NOT NULL。

S02 真实 TestDB 设置仍未做：当前连接库无此项目，来源确认问题尚未收到答案。独立配置接口 probe `DVConfig_20261002` 已创建并完成真实 HTTP 验收：REPLACE 密文保存且公开响应无秘密、KEEP 不变、CLEAR 清除、过期/数字修订拒绝、SSH 拒绝、普通设置与扩展保留、runtime secret ownership 拒绝、5173 代理一致均通过。最终清除凭据并禁用 Git，保留隔离 probe 供后续检查；它不是 TestDB OA。连接测试读取 VERIFIED/READ_VERIFIED，写入 NOT_VERIFIED。HTTP GitLab API读取曾验证项目703/main/clone URL/读取权限，无远端commit/tag/push。

S03 新统一采集Manager、只读loader、选择及typed引用扫描已进入源码，mixed collector验证进行中。S04 新统一ProjectArchivePackage/IO/Schema、目录与ZIP完整预检及有效领域codec正在验证；唯一schema通过 Maven resource 引入，无资源副本。旧 ApplicationVersionController/Manager、GitVersionService、WorkspaceVersionArtifacts、GitObjectVersion 及旧格式测试已删除；新应用版本控制器将在新链路接入时建立，没有兼容路由或format1 reader。源码中 WorkspaceArchive 引用已清零，底层有效codec改用WorkspaceArtifact。

S05 Git底层已改为按projectIdentity＋repositoryKey定位的bare仓库、相同物理路径锁、in-core完整树提交及expectedHead CAS，固定完整40位SHA读取/历史/diff不checkout；删除pull/reset/force/文件库克隆通道。4个本地Git测试已通过，覆盖目录内容、旧文件移除、只读状态不变、原操作重试与并发首写单一成功。持久operation和项目Git外部接口尚未完成，不称S05整步完成。S06 typed来源映射实现开始，尚未运行或迁移新表。

第一轮S03～S05集中测试编译成功，**68项执行，56通过、12归档错误、0跳过**；错误均来自schema检查时Fastjson省略required version:null，已修序列化并重测。Node合同脚本在修正真实sourceKey和React类型后 **24正向＋28拒绝**通过。S04实际结果以随后JUnit重测记录为准。

T01已交付[离线准备目录](../fixtures/leave-approval/README.md)：意图清单、环境绑定、只读盘点入口与8个纯Node预检测试；没有真实OA正文、表发布或审批运行记录，不等于TestDB OA验收。

前端依赖曾因vendor子工作区安装而产生错误junction，代理停止手工修复。root发现当前pnpm11.19的optimistic-repeat-install快速检查即使--force也提前退出；正规执行 `pnpm install --frozen-lockfile --force --optimistic-repeat-install=false` 完成1806包安装，schema tsc实体入口再次可用。未手工删除或改写用户目录指针，锁文件未改；恢复后的类型检查与T01入口验证继续执行。

冻结补充：旧archiveSources来源运行映射不进新包、不迁入映射；仅FULL研发快照保留真实tombstones，交换导入不执行删除。appSetUp只按已证明非秘密配置白名单归档，不能整对象导出或把所有配置误当第5类运行数据；PARTIAL追加保留目标全局设置。未分类mobile/optAgent等字段仍须明确诊断和源码核对。

## 本地提交检查点（2026-10-02）

按用户要求保存当前阶段源码与文档，不推送。提交包含 S01 合同、S02 已验证配置实现、S03～S07 已落源码及待集中执行测试、T01 离线准备；并不代表一期全部完成。无关的 metadata 任务历史改动保留在工作区。Token、加密密钥、数据库备份、登录信息与测试私有记录不纳入仓库。提交后继续集中 clean 测试和新 API 接入；不因提交暂停后续工作。

## 提交后继续及原生正文调整（2026-10-02）

已本地提交 `b7ac9f7ca`（180文件），未推送；metadata任务历史改动保留。随后clean实际执行139项，102通过/37错误/0跳过：S03真实采集器17项通过，归档合成样例15错误、引用正则17错误、H2参数5错误。修正后再次执行81项，80通过/1错误/0跳过，剩余为H2的1000个UNION解析StackOverflow；已改参数批量表达，待复测。该轮也验证root新增裸Git标签及快照操作链，但不是TestDB完整验收。

用户指出Git不需要业务文件格式转换，当前实现正在直接改为原生JSON BODY，并删除不再使用的codec、artifact-index和源码拆分；这不是历史兼容或新增版本分支。Git保持全量原主键，导入才转换主键。先前codec相关通过结果只记当时执行，不能替代调整后的测试。S05状态/历史/diff/快照预览、执行和操作查询已接新API源码，尚未重新打包部署。

原生正文调整后实际执行141项，139通过/2错误/0跳过：剩余分别是新编写的无workspace样例仍引用已移除节点，以及目标读取将原生时间戳误读为数字；这两项不涉及历史格式兼容。前者仅修正样例为引用完整的当前对象，后者按实际JDBC类型修正。用户新增PrettyFormat要求已落实到统一采集BODY出口与manifest输出，Git/ZIP保留相同字节；已补相应格式和往返断言，待下一轮执行。

S09发布管理与S10当前/固定发布版本整体和部分导出、上传预览已继续落源码并接入新路由；冻结下载不重读当前项目正文。新功能尚未重新打包部署，不能视为TestDB或远程GitLab验收。

随后 JDK17 集中执行 **159 项全部通过，0 失败、0 错误、0 跳过**：覆盖原生采集/依赖、归档读写与 PrettyFormat、Git 全树与固定读取、发布状态和重试事务、整体/目录导出和上传冻结、来源映射与真实目标证明、持久 ZIP 产物边界。此次计数包含新增发布 H2 7 项、开发交换 5 项、产物存储 17 项；包构建跳过测试不能替代这些实际测试。现代前端独立 JSON 下载出口已使用 `JSON.stringify(..., null, 2)`，表/元数据归档统一走后端 PrettyFormat 出口；HTTP JSON 响应与内部摘要不作文件格式化改造。

继续推进 S11 的真实追加事务和 S08 的共同写入门禁。审计发现普通 Workspace/页面/API 等写入口还未统一接入项目行锁与 generation，因此当前不能声称恢复或导入已具备完整并发安全，也未接未完成的恢复执行入口。下一切片优先补真实 Workspace 请求/持久队列的 expectedGeneration 和服务端事务门禁，再补其他活动写入口。

新增资源关联 context 保留规则及 ER 每个实际 canvas 的原生版本证明后，再定向执行引用转换 21 项、真实目标 H2 9 项，**30 项全部通过**。来源包中的 W 关联不授予目标 W 权限，APPEND 不新建或扩大资源授权；列与表的版本证明分别核对实际来源位置，不能借用同 ID 的另一 canvas 摘要。此轮不重复无修改的已通过测试。

## 前一续接切片：S08/S11 收尾与恢复内部事务（2026-10-02）

最近本地提交仍为 b7ac9f7ca，未提交/推送本轮变更。所有既有未提交与未跟踪成果保留，无关 metadata/task-histories.md 未动；无 pull/sync/分支切换、服务重启、真实库迁移或远端 Git 写入。8080 仍为此前 S02 包。

实际门禁补齐 Role/RolePower、ontology 六写和共享 table/meta 保存、批量、关系旧/新端点、回退、发布、元数据同步。共同 scope 按真实 App 排序锁定，保持原权限；共享请求使用读取时冻结的 X-Project-Generations canonical string map，发送时不补值。租户全局角色保护真实租户 App 集合，只给有 typed 定义影响的 App 计数。资源 scope 按实际服务/关联重核、完整 LOB 摘要及提交/回滚缓存失效；资源绑定也锁同一服务行。metadata GET 发布预览自愈 DAO 写已删除，明确发布才变 S，已有 precision 与缺失主键恢复行为保持。详情见[当前门禁核对](s08-write-gates-audit.md)第 8 节。

前端实际 clean replacement 贯通 shell/VFS/editor/preview：POST 前干净编辑器/maintenance/outbox/conflict保护、原幂等请求，DB_APPLIED 回执核验后原子 IndexedDB CAS、正文重载与关闭 clean 文件 tab；未知结果继续冻结。成功 replacement 后新宿主轮换 native client，旧异步请求保留原代数/map。工作台更新确认后使用原 revision/generation 重新预检，pending 只能在核实原操作 FAILED 且未应用后结束。MCP 原 generation、shared map 和 receipt 保护、README/活动 skills 已同步。

Restore 已验证同项目原键增改删/无变化、一次计数和 DB_APPLIED 同 TX、异常回滚、保护/目标漂移、UserRole/正式模块/共享表阻断、资源证明顺序和 workspace 控制重建。新增 captureInVersionTransaction 必须平台 TX + VERSION scope，复用同一原生 collector 读取自己的未提交正文，使用本事务预计 revision；不是 REQUIRES_NEW 的 capture。此内部采集尚未接 Apply/外部编排，准确结果持久关联原操作仍待落实，恢复路由未公开。

| 本轮验证 | 结果/范围 |
| --- | --- |
| core reactor compile | SUCCESS；后续 Maven test 阶段编译覆盖本轮新增源码，不是 skipTests 测试证据 |
| Apply7 + ConfigurationDAO2 | 首次复跑 9/9；fixture 采用真实 CLOB 与完整原 tombstones，未削弱校验 |
| 门禁/资源绑定集中 | 38/38；后续 Gate/Role 新增回归以最新集中轮为准 |
| metadata/回执/索引 | 52/52，0 跳过 |
| B/C Apply8 + ontology3 | 11/11；同包真实规划/分配/DAO/映射，权限为fixture seam，不是全范围实际验收 |
| 最新 Gate/Role/collector | 42/42：Gate16、Role5、SnapshotManager14、DatabaseLoader7；typed references4另轮通过 |
| 最终 Apply/Restore/config | 23/23：Apply8、Restore13、ConfigurationDAO2，0 跳过 |
| MCP 全套 | 627：626 通过、1 既有跳过、0 失败；typecheck/目标格式通过 |
| 前端定向 | shell192、最后native client/shared34、editor-ui55、preview45、core11，API18、permission88、授权binding24/host1、本体123通过；计数有重叠，不相加 |
| 静态检查 | 相关shell/preview/API/admin/permission/ontology typecheck与目标Prettier通过；任务范围diff检查通过，既有两份task-histories不改格式 |

完整日志名及失败后复跑经过在[交接记录](session-handoff-20261002.md)。Restore10 首轮 fixture scope/诊断读取失败已按真实合同修，最终13项通过；中间 Gate assertion/Role重复建表 fixture失败已复跑通过。一次误传 pnpm 参数触发 shell 整包测试，在 application-runtime-url.test.ts 出现3个dev origin断言失败后取消，未改该无关文件。不得称全仓前后端测试通过。

下一起点为固定历史 SHA、source/protection 双包持久、准确恢复结果与 DB_APPLIED 同事务冻结、向前 Git 与原产物阶段重试，然后合同/Controller/UI接线和必要故障测试。实际 MySQL read-view/gap/collation、运行数据完整基线、TestDB/OA、B/C全范围、正式tag/下载与浏览器验收尚未完成。真实迁移/部署遵循根AGENTS，不以当前源码和H2结果冒充验收。

## 当前连续实施：已推送与恢复编排接线（2026-10-02）

用户后续明确授权提交并推送，且要求持续在本会话执行，不按小切片切换会话。`12746d1af` 已提交 305 个任务文件并推送配置的代码仓库 origin/master；两份既有 task-histories 修改保留在工作树，未纳入该提交。代码仓库既有传输配置不构成产品 Git 的 SSH 能力；产品继续仅 HTTP/HTTPS Token。无 pull/sync/分支切换，无关 metadata 历史未动。

Restore 计划固定 40 位 sourceCommitId 和源/保护 FULL DRAFT 包、原身份/租户、revision/generation/configRevision、仓库 key 与双 HEAD。执行严格七字段，先持久原源包及保护包，再在实际 VERSION/App 锁内重核配置 revision 并原键 Apply。准确原生结果树通过 captureInVersionTransaction 在同一数据库事务内写入原 operation checkpoint CLOB，与回执、领域写和计数一起提交/回滚，不在数据库事务内做 ZIP/Git/文件 IO。普通字段限额保留，大树独立受统一包总量/条目/UTF-8 检查；后续 phase 追加不能修改树，公开回执不暴露树或路径。

DB_APPLIED 后只物化确切结果 ZIP、生成前向 commit 并验证原树字节和 HEAD；Git 失败派生 DB_APPLIED_GIT_PENDING，显式重试只补原结果/原阶段，不重新 Apply 或采后来编辑。配置/generation/HEAD 漂移、准确树损坏以及已登记 ZIP 缺失/损坏拒绝继续；没有 worker/自动恢复。公开 restore-plans/restores、原操作查询/重试和严格七字段合同已同步。工作台固定历史 SHA 提供恢复预览、保护摘要、增改删清单及显式确认，并接真实 clean replacement；已知 DB_APPLIED 待补 Git 与未知回执继续保留原身份和冻结保护。

| 当前实际验证 | 结果 |
| --- | --- |
| restore-durable-tree-current-tests.log | 31/31，零跳过：Apply H2 16、Operation Manager 9、原 DAO H2 3、checkpoint decoder 3 |
| restore-orchestration-current-tests.log | 31/31，零跳过：真实 ZIP/bare 编排 12、Artifact 18、实际大树 CLOB/SQL CAS/原子回滚 H2 1 |
| executable Restore 合同向量 | Node 31 正例/44 拒绝通过；不代替 Controller/实际环境验收 |
| dev origin 定向 | 23/23，包括两项优先级回归；shell typecheck 通过 |
| Restore 前端定向 | shell 3 文件 65、真实 VFS 11、preview DOM/registry 9 通过；与其他轮重叠 |
| shell 整包最终复跑 | 43 文件/726 测试全部通过，0 失败；maxWorkers=4；日志 C:/Users/codef/AppData/Local/Temp/locode-s12-full-shell-20261002.log |
| 恢复前端静态检查 | 最后 shell/preview typecheck 均通过，8 个触及 TS/TSX Prettier 通过 |

此前三个 dev origin 断言失败来自本地 `.env.local` 的 VITE_APPLICATIONS_ORIGIN 泄漏到测试，且 `(import.meta as ...)?.env` 绕过 Vite 对 import.meta.env 的测试变换。已改为直接读取 import.meta.env 并显式隔离测试环境、增加优先级回归；未修改本地配置或 URL 选择规则。无需用户决策或手动操作。shell 整包第一次正确复跑为 677/678：另一个 suite 缺真实 FILE_TYPE_EXTENSIONS mock 导出、一个 DB read 参数断言漏 captureDatabaseGeneration；均已按实际合同修测试，最终恢复全部 suite 后 726/726 通过。

当前工作顺序继续 S05 冷缓存远端历史、S12～S14 资源/精确版本交互和旧在线 GitLab 同步清理；不因记录本段结束会话。实际联调必须确认 TestDB 所在环境，当前 locodetest 无该项目，已请求选择在当前库新建隔离 TestDB/B/C 或提供已有后端。新 DDL 未实际应用，新接口未部署；真实 MySQL/OA/B/C/远端/浏览器验收仍待完成。

Restore 缓存窄核对完成：页面/流程草稿及本体文档每次直接读 DAO，API 缓存只加载未被恢复改动的正式定义，data-scope 每次读取实际权限/范围；RolePower 的提交后失效同时清角色与 scope-configured 缓存。ontology/relation 聚合是正式证明，只 REUSE；本体草稿及 ER 关系原生正文归 document，仍按原 docId 恢复，不写 OntologyDefine/MetaRelation 或物理库。没有为此新增缓存框架或正式写入。

## 当前后续收尾与本地部署（2026-10-02）

恢复提交 `6c36664e4`（38 文件）也已推送 origin/master。此后持续在同一会话推进 S05/S12～S15，没有创建新会话。冷 bare 缓存从仅 HTTP/HTTPS Token 的原远端拉取对象，验证 FULL 原生身份/租户/类型后才推进私有 refs/locode-cache；只读刷新不修改本地 branch/HEAD。冷写从原远端 head 向前建立本地 CAS，读取/diff 只返回 manifest 管理树，写入保留原非管理普通文件并拒绝碰撞。没有 force/checkout/pull 或历史格式兜底。

导入 UI 已补包外文件、资源/关系明确原键和精确版本映射，修正 ruleId 与 typed 原键选项，不再猜首字段。上传的依赖路径/必需性/版本及后端最终 bindings/requiredAccess/exactVersions 显示在预检中；仍用原八字段、原 revision/generation，闭包与授权由现有后端证明。在线 Locode 不再注册旧 gitlab-sync 或构造可写删的 VFS adapter；独立 OAuth GitLab 工程用途保留。

补齐实际 no-op 语义：Apply 的 changed Boolean 公开到原回执，原 appliedGeneration 同样显式投影。只有已知 IMPORT/RESTORE DB_APPLIED、changed=false、原 expected/applied revision/generation 全吻合的回执才释放真实 clean guard，不读新 snapshot、不 adopt generation、不关闭 clean tab、不轮换 native client。缺字段、字符串false、未知/错误阶段/类型、错计数或矛盾嵌套证据仍阻断；Git 待补保留原操作 marker，不再错误要求所有操作必增 generation。

| 当前实际验证 | 结果及边界 |
| --- | --- |
| git-cold-restore-current-retest.log | 26/26、零跳过：Cold Git9、原生 Git5、Restore 编排12；首轮 byte[] parse 编译错误已修 |
| git-release-exchange-noop-retest.log | GitManager4、Release H2 7、Exchange5 均通过；新 no-op test fixture 两次错误完成入口/空回执已纠正，未削弱生产校验 |
| operation-noop-current-final.log | Operation Manager10/10、零跳过，包含公开 no-op 原计数及显式 Boolean |
| S14 shell / preview | bindings20 + 实际 VFS22 共42/42；导入 UI/registry/hook/adapter35/35；最后 RolePower 复合键 DOM/八字段计划回归7/7；shell/preview typecheck及目标Prettier通过；与此前测试重叠 |
| 受影响应用构建 | shell/preview production build 各成功，仅已有大 chunk 警告；构建在最后 RolePower tuple 小修前，之后已做7项定向测试、preview typecheck及格式检查；打包不作为测试证据 |
| SQL 表达式静态回归 | validate-version-schema-checks.mjs 23项通过；只针对实际MySQL CHECK引号转义呈现，不放宽表达式语义 |
| MySQL 隔离演练 | 三脚本各执行两次，精确列/索引/CHECK验证通过，7临时对象0残留；原表结构/行保持；两次早期SIGNAL失败已定位/修复 |
| 真实增量迁移 | operation/mapping 新建、F_APPLICATION_VERSION增量已成功；89应用原身份/计数保留、原版本0行保留，不回填83未迁移项目、不提升旧版本 |
| 双阶段后端构建 | current-core-install.log、current-api-package.log SUCCESS；均skipTests，不计测试通过 |
| 前端依赖 | pnpm install --frozen-lockfile SUCCESS，58 workspace，pnpm11.19.0；锁文件未改 |
| 实际本地部署 | 核实/备份并停13204旧API，新Java17 API PID1192在8080启动；5173开发服务继续使用活动源码，不启动5180 |
| HTTP smoke | 既有授权登录及probe直连/5173代理12 GET全部通过；不存在的操作键明确NOT_FOUND，非真实操作回执验收 |
| 实际拒绝检查 | Restore计划分支名/执行残缺字段、设置写缺generation均code611拒绝，probe项目计数/名称不变；非真实恢复/导入验收 |

实际迁移私有备份/原DDL/精确行摘要在 `C:/Users/codef/.locode/version-work/2026-10-02/schema-applied-20261002-205454-009e49a8/`；隔离演练记录在 `schema-20261002-205100-4bc106e1/`，旧JAR及启动/HTTP日志同属私有目录，秘密不进仓库。MySQL8.0.30、lower_case_table_names=1、max_allowed_packet=50MiB；超大恢复结果的数据库传输容量与统一包256MiB上限有区别，当前小样例不需调全局参数，不宣称任意256MiB结果可写成功。

接下来在本会话做真实 TestDB/OA、部分追加、B/C独立键/未选哨兵、运行第5/6类基线、恢复与Git故障、发布tag/下载及浏览器验收。当前TestDB位置选择仍待用户回答；只需确定在现locodetest新建隔离TestDB/B/C还是提供已有后端，不需要用户修dev origin测试或手动执行构建/迁移。上述本地部署/拒绝检查不能替代这些验收，S08/S11/S15不标整步完成。
