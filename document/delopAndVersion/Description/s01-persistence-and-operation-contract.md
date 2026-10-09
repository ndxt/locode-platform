# S01：项目身份、修订与持久操作合同

本文冻结一期版本操作的最小持久化合同，配套[总体方案](project-version-and-release-design.md)及[分会话计划](../process/project-version-and-release-plan.md)。本轮只核对源码并写设计合同，没有执行 SQL、访问 TestDB、配置 Git、运行接口或新增生产 PO。字段和索引由后续实施步骤实现，不表示数据库已具备这些能力。

用户已确认旧 Git/Version 公开接口未真实使用、没有其他调用。一期直接重构或删除旧 endpoint、DTO、导入算法及对应测试/文档，不增加别名、双读双写或格式回退。旧来源包、旧版本业务兼容和旧来源映射迁入不在本期范围；真实用户内容和运行数据仍须保留，实库结构与容量迁移仍须审计。

## 1. 现状证据与迁移方式

| 已核对位置 | 当前事实 | 合同处理 |
| --- | --- | --- |
| `document/platform/sql/createTables.sql:20–36` | ApplicationInfo 的 APPLICATION_ID、TOP_UNIT 为 varchar(32)，git_config 为 varchar(2000)，APP_SET_UP 为 longtext；APPLICATION_ID 是全表主键 | 新增状态列，不改变现有应用主键或租户归属 |
| `ApplicationInfo.java:24`；`ApplicationManagerImpl.java:117–142` | 默认 RANDOM_ID `7:P`，但调用者可提交自定义 applicationId，服务检查全表 ID 是否存在 | 自定义应用 ID 不当作七位 ID 或 UUID22；新表引用列按 32 字符保存 |
| `createTables.sql:72–86`；`ApplicationVersion.java:21–69` | 版本主键列 varchar(32)、生成器 UUID22；现存 D/P、sourceType、mergeStatus、backupFilePath；commit 列仅 varchar(48)，无标签唯一约束 | 主键和既有数据保留；发布状态、tag、摘要和 operation 单独定义 |
| `ModuleInfo.java`；`ModuleInfoDao.java`；`createTables.sql` 的 `F_MODULE_INFO` | 新应用通用模块使用确定性 32 字符 ID；读取按实际应用的唯一 `MODULE_TYPE='C'` 记录取得已存 ID；模块 APPLICATION_ID 的历史容量为 varchar(8) | 归属列迁移到 varchar(32)，MODULE_ID/PRE_MODULE_ID 及模块引用保留 32 字符合同；不重命名已存通用模块 |
| `ApplicationDocument.java:97–111` | 普通文档 UUID32；workspace/testStats 单例使用 MD5(applicationId/docType) | 不把所有领域数据库键统一改成 UUID22 |
| `WorkspaceSyncManagerImpl.java:713–730,765–773` | workspace 单例行锁；revision 位于文档 JSON，默认字符串 `0`，独立维护 changes/recentOperations | 保留现有 workspace 协议；新增项目修订不复用此计数 |
| `WorkspaceVersionArtifacts.java:133–175` | 当前 mappings/archiveSources 以来源 appId、sourceId 等查找；文档生成 UUID32，其他工件/目录生成 UUID22 | 旧查找算法直接替换，不迁入旧来源映射；原生数据库键按领域生成 |
| `p8_upgrade_f_dde_job_run.sql:5–50` | 增量脚本查询 information_schema 后 PREPARE/EXECUTE，支持重复执行 | 沿用可核验的显式 SQL 升级方式 |
| `20260912_workspace_schema_execution.md`；`20260912_workspace_data_migration.md` | 先私有备份、真实 test 库演练、dry-run/audit，再显式 apply；不提交连接秘密和业务备份 | 后续结构与配置迁移采用同样流程 |
| Maven 配置；`SystemBeanConfig.java:79–83` | 未发现启用的 Flyway/Liquibase 升级链，`@DependsOn("flyway")` 为注释；平台主库使用 DataSourceTransactionManager | 不声称启动服务会自动执行新表迁移，也不借 DDE JobRun 执行版本操作 |

Java 位置除 SystemBeanConfig 外相对 `locode-platform-core/src/main/java/net/locode/platform/`；SystemBeanConfig 位于 `locode-background-apis`。SQL 和执行记录是结构基线，实际库还须读取 information_schema，不能把文件内容等同于已部署结构。

## 2. 身份、长度与租户边界

### 2.1 三种身份

| 身份 | 固定规则 |
| --- | --- |
| applicationId | 现有业务主键，自定义值最大 32 字符；不重新分配、不由包覆盖，不从长度猜租户或来源 |
| projectIdentity / sourceProjectIdentity | 独立生成 UUID22，22 个 URL-safe ASCII 字符，大小写敏感；来源项目身份不是来源 applicationId |
| objectKey | 包内 `{kind, portableKey}`，由包规范定义 kind 和稳定 portableKey；一个对象的 definitions[] 区分草稿、正式及必需精确版本，不为每份 definition 建独立来源映射 |

projectIdentity 由服务端在创建项目时生成，迁移时为已有项目一次性生成。使用 `UuidOpt.getUuidAsString22()`；本地同级依赖源码 `../centit-commons/centit-utils/src/main/java/com/centit/support/algorithm/UuidOpt.java:39–59` 使用 URL-safe Base64 UUID，不能使用 MySQL UUID() 的 36 字符文本替代。已存身份永不因改名、保存、发布、同项目恢复而变化；导入另一个项目不替换目标身份。

新内部 ID（operationId、mappingId）也生成 UUID22；ApplicationVersion 保留现有 varchar(32) 主键列和 UUID22 生成器。普通文档、确定性本体 ID、模块语义键和业务代码继续遵循本领域合同。

`portableKey` 与新映射 `targetId` 的数据库容器均为 varchar(128)。128 是索引容器长度，不是领域 ID 长度限制；真实来源/目标键另由 sourceKey 及映射表 JSON 完整保存。不能截断键、缩短 UUID，也不能因为索引容器较宽就把过长主键写进领域表。含多个 definition 的精确版本引用由对象索引解析，不能拼成另一个任意 sourceId。

### 2.2 稳定键的规范化与真实容量

每个 kind 的 sourceKey 字段由 ReferenceAdapter 固定白名单从真实领域身份提取。标量例如 pageId、apiId、docId、nodeId；复合例如 I18nMessage 的 applicationId+msgKey、FlowRoleDefine 的 moduleId+roleCode、FlowVariableDefine 的 moduleId+varName。普通对象不从显示名、文件路径或正文猜主键；varName、msgKey 虽为业务局部代码，仍是上述领域已声明的真实复合主键。版本型对象以稳定对象部分组成 sourceKey，精确 version 放 definitions[]，不因草稿/正式产生不同对象身份。

已核对的容量证明如下；实际库仍须复核，不能把源码和建表文件当已部署 DDL。

| 真实键 | 已知容量 / 证据 | 容量结论 |
| --- | --- | --- |
| FlowRoleDefine(moduleId,roleCode) | PO `workflow/po/FlowRoleDefine.java:18–26`；SQL :517–518 为 32+100；moduleId 最大 32 字符 | 原字段已可超过 128，不能再拼分隔符放入 portableKey |
| FlowVariableDefine(moduleId,varName) | PO `workflow/po/FlowVariableDefine.java:19–27`；SQL :612–613 为 32+100 | 同上 |
| I18nMessage(applicationId,msgKey) | PO `resource/po/I18nMessage.java:18–26`；SQL :659–660 为 32+100 | 原元组已可超过 128；没有 language 键 |
| MetaColumn(tableId,columnName) | PO `resource/po/MetaColumn.java:23–31`；SQL :754–755 为 64+64 | 加分隔符或 JSON 即超过 128；当前列随 table 定义保存，不据此新增独立 kind |
| workspace nodeId | `WorkspaceSyncManagerImpl.java:613–619,634` 允许 identifier 最长 160 | 合法 129～160 字符标量不能因为索引容器较短被拒绝或截断 |

规范规则只有一套：

1. 单一标量键长度不超过 128 且不以保留前缀 `sha256:` 开始时，portableKey 保存原键，大小写和值不变。该上限按 Unicode 码点与 JSON schema 的 maxLength 一致；原领域接受长度仍遵循它已有的规则。
2. 所有复合键、合法长度超过 128 的标量键，以及使用该保留前缀的标量键，portableKey 固定为 `sha256:` + SHA256(canonicalJSON({kind,sourceKey})) 的 64 位小写十六进制，总长 71。canonicalJSON 与包摘要使用相同紧凑 UTF-8、对象键排序规则；不改变原值，不用未转义字符串拼接。
3. manifest 的 sourceKey 保存完整字段和值；读取器按 kind 的键白名单验证形态并重算 portableKey。包 schema 的 portableKey 上限统一 128，不能保留另一套 512 字符合同。
4. 映射表 SOURCE_KEY_JSON 保存完整 canonical sourceKey，TARGET_KEY_JSON 保存完整目标键。TARGET_ID 对标量/复合使用同一规则，摘要封套仍为 `{kind,sourceKey}`，其中 sourceKey 值置为完整目标键；它只作为查找索引。复合 digest 不是领域主键，DAO 使用 TARGET_KEY_JSON 的真实元组。
5. 命中索引仍比较完整来源元组和目标元组/实际领域归属。相同摘要但原元组不同属于冲突，整项阻断，不吞碰撞、不按显示名合并。JSON 字段不建索引；领域键长度、类型和容量仍按各自合同校验。

规范化 fixtures 仅证明封套、摘要和映射规则，不自称真实领域 codec 已完成；后续收集器必须按上述真实字段提取。

### 2.3 实际租户与大小写

服务先加载 applicationId 对应的 ApplicationInfo，再使用其真实 TOP_UNIT 授权。操作、版本、映射查询均带实际租户、项目和当前 projectIdentity；请求或包中的 sourceTopUnit 只作来源说明。

新 UUID22、摘要、Git SHA、kind 和幂等键使用 ASCII 二进制比较；portableKey、targetId、用户版本标签使用 utf8mb4 二进制比较。既有 TOP_UNIT/APPLICATION_ID 引用列沿用实际主表的字符集和排序规则；先加载真实主表记录并使用其规范值，不把客户端大小写变体写成另一租户或项目。主表现有应用 ID 全表唯一，本文新增租户组合唯一键是隔离约束，不把它改为一租户一套可重复 applicationId。

以下类型表中的“ASCII binary”落地为 `CHARACTER SET ascii COLLATE ascii_bin`，“utf8mb4 binary”为 `CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`；所有列明确设置，不能继承当前库的大小写不敏感默认值。数值范围由服务端检查并在可用的 MySQL 8 CHECK 约束中再次限制，CAS 更新不得溢出。

同项目恢复同时检查 projectIdentity、applicationId 与真实租户。已硬删除再创建的同名项目不能接管旧版本、操作或映射；即使 applicationId 相同，identity 不同仍拒绝。旧孤立记录须显式审计处理，不能自动重新挂接。

### 2.4 已发现的长度差异

applicationId 最大 32 字符，moduleId 最大 32 字符。`F_MODULE_INFO.APPLICATION_ID` 的历史 varchar(8) 归属列须迁移为 varchar(32)；MODULE_ID、PRE_MODULE_ID 及文档/API/页面/流程上下文/OptDataScope/本体和 RolePower 模块目标引用遵循原 32 字符身份合同，不扩成 64 字符身份。实库及测试结构须逐项读取核对；例如 OptDataScope 的 MODULE_ID 不能保留只能容纳 16 字符的测试定义。

只有新应用初始化调用 `ModuleInfo.commonModuleId(applicationId)`：对 UTF-8 `"locode:common-module:v1" + NUL + 完整 applicationId` 求 SHA-256，取前 16 字节的小写十六进制，固定 32 字符。该规则摘要完整应用 ID，不截断应用 ID 或显示名。写入前检查生成键是否已占用；冲突明确拒绝，并以模块主键约束最终保证唯一，不能合并、替代或再生成另一身份。

所有读取、默认 API/本体归属和跨项目 COMMON 绑定均查询目标应用的唯一 `MODULE_TYPE='C'` 原生记录，使用已存真实 moduleId；缺失或多条记录明确阻断，不按名称或生成算法猜测。已存通用模块无需符合新创建公式，其 ID、正文、权限、成员和实例引用保持原值；不重命名、不复制、不添加别名。结构迁移只修正实际容量，未满足真实目标容量时保留原意图并拒绝写入，不能截断或静默重分配 ID。

## 3. ApplicationInfo 的最小新增列

| 列 / Java 属性 | MySQL 目标类型 | 约束和初值 | 写入时机 |
| --- | --- | --- | --- |
| PROJECT_IDENTITY / projectIdentity | char(22) ASCII binary | 新项目非空；迁移先 nullable，回填验证后 NOT NULL；全局 UNIQUE | 创建项目、一次性迁移；之后不可由普通更新/包修改 |
| PROJECT_REVISION / projectRevision | bigint | NOT NULL DEFAULT 0，范围 0～9223372036854775807 | 一次成功的项目设计/文档/配置写事务递增一次 |
| GENERATION / generation | bigint | NOT NULL DEFAULT 0，同上范围 | 恢复或导入造成实际项目变更时，在同一事务递增一次 |
| GIT_CONFIG_REVISION / gitConfigRevision | bigint | NOT NULL DEFAULT 0，同上范围 | Git 专用配置写事务递增一次 |

索引：`uk_application_project_identity(PROJECT_IDENTITY)`。身份生成碰撞须重新生成，数据库唯一约束为最终保障。

所有新增 revision/generation/configRevision 的 HTTP 值都是非负十进制字符串，格式 `0` 或不带前导零的正整数，不接受 JSON number、符号、小数或超出 signed BIGINT 的值。Java 使用 Long，传输 DTO 明确转字符串，前端不得 Number() 化后比较或递增。

项目 revision 不包含 Git 纯读、Git 保存/推送、下载、操作日志或版本记录状态更新。领域草稿编辑、文档、目录、模块/角色/权限/资源关联及正式设计发布会改变可采集内容，必须递增项目 revision。全局资源管理员改变共享资源时，不批量递增所有引用项目；预检和执行另核对所依赖资源的规范摘要。

workspace 的 revision/baseRevision 仍由 workspaceSync 维护，可独立变化；API 必须区分 projectRevision 与 workspaceRevision，不能把二者互相贴标。一次 archive commit 可包含多个工件与 workspace 变化，但外围项目事务只递增一次 projectRevision。纯复用、同幂等键重读结果不重复递增任何计数。

设计写入口读取 generation，缺失或过期均拒绝。已有未带 generation 的浏览器队列先备份并失效，更新活动 shell、MCP、技能与调用者，不设默认 0 或兼容放行。generation 随队列任务创建时保存；获取新 generation 后不允许重新贴标旧内容回放。

## 4. ApplicationVersion 的发布记录合同

该表以后只承载新应用发布记录。当前开发 ZIP 导出、部分导出及追加导入不创建 ApplicationVersion；普通 Git 开发保存也不创建它。

| 列 | 类型 | 新发布记录约束 |
| --- | --- | --- |
| APP_VERSION_ID | 现有 varchar(32) | 主键，服务端 UUID22，沿用现有生成器 |
| APPLICATION_ID | varchar(32) | 必填，实际目标项目 |
| TOP_UNIT（新增） | varchar(32) | 必填，实际应用租户 |
| PROJECT_IDENTITY（新增） | char(22) ASCII binary | 必填，与真实应用一致 |
| VERSION_LABEL | varchar(200) utf8mb4 binary | 必填，去除首尾空白后验证，Git tag 合法性另检验；大小写敏感 |
| NOTE_INFO | 现有 varchar(2000) | 可空，用户说明，不承载状态或完整包正文 |
| FORMAT_VERSION（新增） | int | 新合同固定 2；仅审计保留的原始记录可空，不提供旧格式读取业务 |
| CONTENT_DIGEST（新增） | char(64) ASCII binary | 冻结产物的规范业务摘要，产物未生成前可空 |
| REPOSITORY_KEY（新增） | char(64) ASCII binary | 规范化无凭据仓库地址的 SHA256，绑定发布时仓库，不因当前配置改变而重新解释旧提交 |
| GIT_COMMIT_ID | 扩为 varchar(64) ASCII binary | 本地提交生成后写入完整 SHA；不接受短 SHA；一期验证实际 JGit 支持的对象格式 |
| TAG_NAME（新增） | varchar(255) utf8mb4 binary | 完整项目 tag 名；验证总长度与 Git ref 规则 |
| TAG_OBJECT_ID（新增） | varchar(64) ASCII binary | 注释 tag 对象 ID，不能仅保存 peeled commit |
| RELEASE_STATE（新增） | varchar(16) ASCII binary | PREPARING / SYNC_PENDING / RELEASED / FAILED |
| OPERATION_ID（新增） | char(22) ASCII binary | 发布主操作 ID，每个版本一个 |
| CREATE_TIME、CREATOR | 现有 datetime、varchar(32) | 服务端意图创建时间和实际用户 |
| RELEASE_TIME（新增） | datetime | 仅远端核验及记录最终提交成功后设置 |

唯一约束：`uk_version_label(TOP_UNIT, APPLICATION_ID, VERSION_LABEL)`；`uk_version_operation(OPERATION_ID)`。另加查询索引 `idx_version_project_state(TOP_UNIT, APPLICATION_ID, RELEASE_STATE, CREATE_TIME)`。每次访问还须校验 PROJECT_IDENTITY，不能仅由索引满足即放行。

PREPARING 表示已保留标签及原操作，尚未具有完整本地产物；SYNC_PENDING 表示完整 commit/tag 已记录，远端或最后记录尚待确认；RELEASED 表示预期 commit、注释 tag 与数据库记录一致；FAILED 表示原操作有已证实错误，可按原操作显式重试。状态可重试不代表可重新采集；RELEASED 不降级或覆写。进程中断且远端结果未知时维持 PREPARING/SYNC_PENDING，操作标为 NEEDS_REVIEW，不能武断设为 FAILED。

VERSION_TYPE、SOURCE_TYPE、MERGE_STATUS、MERGE_TIME 不再驱动新接口。直接替换旧 endpoint/DTO/方法并移除过时 PO 字段，同步替换内部依赖、测试和文档；没有旧业务兼容层。历史数据库列/备份只为真实数据审计保留。BACKUP_FILE_PATH 不是来源权威：保留真实原值，新版本 ZIP 由固定 commit 重建，不要求新建文件库附件或实体文件记录。

迁移时不能把旧 VERSION_TYPE=P 自动变为 RELEASED，也不能伪造 tag/digest。已有记录的新增状态保持空并不进入新发布 API；原字段与原始备份保留或按经核实的审计档案归档。重复标签、缺应用、缺租户等数据必须先报告，未完成明确处理前不得强行加唯一约束、改名或丢弃行。

## 5. 专用轻量操作表

表名冻结为 `F_APPLICATION_VERSION_OPERATION`，独立于 F_DDE_JOB_RUN。一期只允许一个主 API 实例同步执行，不建 worker、租约、排队或自动重启续跑。

| 列 | 类型 / 约束 | 含义 |
| --- | --- | --- |
| OPERATION_ID | char(22) ASCII binary，PK | 服务端 UUID22 |
| TOP_UNIT、APPLICATION_ID | varchar(32)，NOT NULL | 服务端实际租户/项目 |
| PROJECT_IDENTITY | char(22) ASCII binary，NOT NULL | 防止同名重建项目接管旧操作 |
| OPERATION_TYPE | varchar(16) ASCII binary，NOT NULL | SNAPSHOT / RESTORE / RELEASE / IMPORT；各自独立持久写入口，同步/重试续用原操作，不另建类型记录 |
| IDEMPOTENCY_KEY | varchar(64) ASCII binary，NOT NULL | 客户端发请求前生成并保存，限定无空白可打印 ASCII `[!-~]{1,64}`，不从标签或时间拼猜 |
| REQUEST_FINGERPRINT | char(64) ASCII binary，NOT NULL | 不含秘密的原执行计划输入摘要；同键异输入拒绝 |
| OPERATION_STATE | varchar(16) ASCII binary，NOT NULL | RUNNING / NEEDS_REVIEW / FAILED / SUCCEEDED |
| OPERATION_PHASE | varchar(32) ASCII binary，NOT NULL | 当前确切处理阶段，和业务版本状态分开 |
| EXPECTED_REVISION、EXPECTED_GENERATION | bigint，NOT NULL | 持久写操作均来自原计划；RESTORE写入前在真实项目行锁内重新核验原计数和配置修订 |
| EXPECTED_HEAD | varchar(64) ASCII binary，可空 | Git 原预期父提交；空 ref 的情况由冻结 Git 信息区分 |
| CONTENT_DIGEST | char(64) ASCII binary，可空 | 冻结内容摘要，确定后不可用重采样产物替换 |
| ARTIFACT_KEY | varchar(255)，可空 | 服务端受控持久目录/文件的相对定位键，不是客户端路径 |
| PROTECTION_ARTIFACT_KEY | varchar(255)，可空 | RESTORE 的目标研发保护快照 |
| FROZEN_INPUT_JSON | longtext，可空，Fastjson2 JSON | 固定选择/依赖/目标目录/映射/冲突决定、来源 SHA/versionId、配置修订和 Git 地址/ref/预期远端信息；不存 Token 或任意可执行命令 |
| CHECKPOINT_JSON | longtext，可空，Fastjson2 JSON | 已完成的commit/tag/远端refs等证据；RESTORE额外保存同事务准确结果的不可变原生ZIP（Base64）和完整treeDigest，公开响应不返回正文/路径 |
| RESULT_JSON | longtext，可空，Fastjson2 JSON | 固定回执，包含 appliedRevision/generation、数量、来源说明和版本 ID |
| ERROR_CODE、ERROR_DETAIL | varchar(64)、varchar(2000)，可空 | 稳定错误类别与脱敏诊断，长度限额，不记录秘密或全部正文 |
| CREATE_TIME、LAST_UPDATE_TIME | datetime，NOT NULL | 服务端时间 |
| CREATOR、LAST_OPERATOR | varchar(32)，NOT NULL | 原用户及最近核对/重试用户 |

唯一键 `uk_operation_idempotency(TOP_UNIT, APPLICATION_ID, IDEMPOTENCY_KEY)`，不把用户或 OPERATION_TYPE 加进唯一键。同项目一个键只能对应一个原操作。查询索引 `idx_operation_project_state(TOP_UNIT, APPLICATION_ID, OPERATION_STATE, CREATE_TIME)`。租户/项目/identity/原用户及当前权限均核验后才返回结果；相同键但不同输入或用户不作为成功复用。

阶段使用有限枚举：PREPARED、ARTIFACT_READY、DB_APPLIED、LOCAL_COMMITTED、TAG_CREATED、BRANCH_PUSHED、TAG_PUSHED、REMOTE_VERIFIED、COMPLETED。不同操作使用其中适用阶段，不强迫 RESTORE 与 RELEASE 按同一总序走；CHECKPOINT_JSON 保存已证实节点。

- RUNNING：当前进程正在执行原请求；HTTP 超时本身不改变该状态。
- NEEDS_REVIEW：进程重启发现未决操作或副作用结果不明，等待显式核对；不自动续跑。
- FAILED：已确认该步骤失败，保留全部已完成证据；可以按原计划重试，不自动释放标签或冻结包。
- SUCCEEDED：该操作目标及回执已证实完成。IMPORT 的成功是开发态已写入，RELEASE 的成功必须同时对应 RELEASED，SNAPSHOT 返回 LOCAL_ONLY 或 REMOTE_SYNCED 的确切同步结果。

SNAPSHOT 本地成功但推送失败，原操作保持 FAILED/NEEDS_REVIEW 且保存 LOCAL_COMMITTED 证据；读取必须明确“本地已提交、远端未确认”，后续只补原推送。RESTORE 的 DB 已提交但 Git 后续失败，返回派生结果码 DB_APPLIED_GIT_PENDING；它不是新版本状态或另一个数据库操作。

EXPORT_PLAN 是短期只读冻结包，不进入 operation 表，也不分配持久 operationId 或幂等写回执。CURRENT/RELEASE 的合法 FULL/PARTIAL 导出按 manifest 合同生成冻结文件及摘要，只返回受用户/租户/来源授权约束的 planId/fingerprint/expiresAt。临时计划与工件 TTL 固定 30 分钟；到期或计划来源/权限/绑定失效即拒绝下载并清理，重复下载同一有效冻结产物不重采样。进程重启后无法验证原短期计划时使其失效，用户重新生成只读计划；不启动恢复任务，也不创建 ApplicationVersion、commit 或 tag。此临时 TTL 不能用于清理未决持久写操作的保护点与冻结产物。

### 5.1 创建与提交顺序

1. 校验计划和真实权限，在短平台事务中先插入原 operation 和幂等键；RELEASE 同事务保留版本记录与唯一标签。事务失败前不做 Git、文件或领域写入。
2. 在受控持久暂存根写冻结包，完成校验后持久化 ARTIFACT_KEY/digest；路径由 operationId 派生。RESTORE 额外保存保护快照；任何必需产物缺失都阻止副作用。
3. Git 操作持进程内物理仓库串行锁，校验 expectedHead，生成 commit/tag 并分阶段保存证据。普通 push 后重新核验远端，不 force push。
4. RESTORE/IMPORT 锁真实项目行，再锁 workspace/领域行；复核 revision/generation、资源摘要与绑定。内容、workspace、映射、revision/generation 以及 operation 的 DB_APPLIED 与固定回执在同一平台事务提交。所有活动路径统一锁顺序，不能与旧 workspace-first 路径形成反序。
5. 事务提交后失效缓存；RESTORE 的 Git 后续记录可以另失败，IMPORT 不自动保存 Git。当前幂等重读先查询原操作，不再次进入领域写事务。
6. RELEASE 最后在短平台事务内写 RELEASED/releaseTime 与 operation SUCCEEDED；远端已成功而这一步失败时，由原操作的远端证据核对后补记，不重新采样。

RESTORE 的 ARTIFACT_KEY/CONTENT_DIGEST 始终指原 source 包，PROTECTION_ARTIFACT_KEY 指原目标保护包。VERSION事务内全部领域写与markChanged后，使用MANDATORY `captureInVersionTransaction`采集确切原生结果，在内存中压缩为含manifest的原生ZIP，以Base64写入 `restoreAppliedArchive.zipBase64`；每路径字节摘要构成的treeDigest、restoreContentDigest与captureRevision一并写入原CHECKPOINT_JSON，与DB_APPLIED和计数同提交。事务内不做Git、网络或文件IO。ZIP回读按现有归档条目/压缩大小/单文件/总量限额严格验证，普通journal patch和public result仍限256KiB，后续阶段不能替换冻结正文。避免将完整树文本多次JSON转义后作为大SQL参数发送。

DB_APPLIED之后从该不可变树生成原operation的restore.zip，记录内部restoreArtifactKey并创建expectedHead之后的向前commit；读取ZIP/commit须逐路径原字节匹配冻结树。后来普通CONTENT修改可改变在线revision，但generation/configRevision/repositoryKey/identity和原Git保护条件必须仍成立，续Git不得采入后来内容。Git待补状态由RESTORE+dbApplied+非SUCCEEDED派生DB_APPLIED_GIT_PENDING，不污染不可变回执。原结果损坏、代数/配置/HEAD变化时阻断原重试，不能重新Apply或换原产物。

每个 Git commit/tag 携原 operationId，便于“副作用完成但阶段记录失败”时核对。冻结配置保存 configRevision、无密 repositoryUrl/repositoryKey、branch/tagName；待重试时配置已改变应阻断并展示差异，不能把旧提交推到新配置的仓库。

进程启动只把遗留 RUNNING 记录标为 NEEDS_REVIEW，不拉取、导入、提交或推送。核对/重试仍需当前权限及进程内锁；依据本地与远端真实 commit/tag/DB_APPLIED 回执补既定步骤，禁止无证据手工设为成功。未决操作产物不参与普通过期清理，已完成产物的清理策略不能删除 Git 来源、保护点或用户文件。

## 6. 持久来源映射

表名冻结为 `F_APPLICATION_IMPORT_MAPPING`。它映射稳定项目对象，不保存三方 base、importNamespace、另建副本、后台状态或来源升级删除指令。

| 列 | 类型 / 约束 | 说明 |
| --- | --- | --- |
| MAPPING_ID | char(22) ASCII binary，PK | 服务端 UUID22 |
| TARGET_TOP_UNIT、TARGET_APPLICATION_ID | varchar(32)，NOT NULL | 实际目标作用域，不取包字段 |
| TARGET_PROJECT_IDENTITY | char(22) ASCII binary，NOT NULL | 插入及每次复用时与真实目标一致 |
| SOURCE_PROJECT_IDENTITY | char(22) ASCII binary，NOT NULL | 包的稳定来源身份，不能以 sourceApplicationId 替代 |
| OBJECT_KIND | varchar(32) ASCII binary，NOT NULL | 来自包合同的 typed kind |
| PORTABLE_KEY | varchar(128) utf8mb4 binary，NOT NULL | 按第 2.2 节生成的稳定查找键，一份对象的多个 definitions 共用 |
| SOURCE_KEY_JSON | text utf8mb4 binary，NOT NULL，无索引 | 完整 canonical 来源键字段和值；与 manifest 的 sourceKey 一致 |
| TARGET_ID | varchar(128) utf8mb4 binary，NOT NULL | 按第 2.2 节生成的目标查找键；复合摘要不是领域主键 |
| TARGET_KEY_JSON | text utf8mb4 binary，NOT NULL，无索引 | 按目标领域约束分配/选择的完整真实标量或复合键；DAO 用其真实字段定位 |
| MAPPING_MODE | varchar(16) ASCII binary，NOT NULL | CREATED / BOUND；目标已有模块等被显式绑定时为 BOUND，不能据此获得覆盖权 |
| LAST_SOURCE_DIGEST | char(64) ASCII binary，NOT NULL | 上次来源规范内容摘要，不保存来源正文 base |
| LAST_IMPORTED_TARGET_DIGEST | char(64) ASCII binary，NOT NULL | 上次转换到目标身份并成功写入/确认复用后的领域规范摘要 |
| LAST_OPERATION_ID | char(22) ASCII binary，NOT NULL | 最近成功导入操作 |
| CREATE_TIME、LAST_UPDATE_TIME | datetime，NOT NULL | 服务端审计 |

唯一索引 `uk_import_source(TARGET_TOP_UNIT, TARGET_APPLICATION_ID, SOURCE_PROJECT_IDENTITY, OBJECT_KIND, PORTABLE_KEY)`；反向查询索引 `idx_import_target(TARGET_TOP_UNIT, TARGET_APPLICATION_ID, OBJECT_KIND, TARGET_ID)`。反向索引不设统一 UNIQUE：明确绑定多个源模块到同一已有模块可能合法，是否允许由 typed adapter 验证。页面/API 等独立对象不能借 BOUND 规则偷偷合并成一个键。

每次命中还比较完整 SOURCE_KEY_JSON 元组、TARGET_KEY_JSON 元组、TARGET_PROJECT_IDENTITY、目标领域归属及回收状态；哈希命中不等于键相同。不匹配时报告孤立/冲突，不按名称找替代对象。两个 JSON 字段按真实 key 白名单写入，校验 UTF-8 字节不超过 TEXT 容量，不截断。仅在完整导入事务成功后插入/更新映射；dry-run 确定 ID 不能先留下“已导入”记录。并发首次导入由项目行锁与唯一索引共同保护。

原生 SOURCE_ID 是补充定位证据，适用于 module/page/api/flow；其目标查询严格限实际目标租户、项目和对象类型。先核可信 typed 映射，未命中时唯一同sourceId对象复用 ID；没有匹配且原 ID 在该领域全库未占用时保留原 ID，有占用则生成独立 ID。预检将 sourceId、matchedExisting、originalIdOccupied 冻结到对象决定；执行在原项目/领域锁内重新证明同sourceId唯一目标、原ID占用和实际目标sourceId，归属/正文/CAS漂移仍拒绝。导入写适用对象保留来源sourceId，不随目标主键重编。跨 sourceProjectIdentity 指向同一独立对象仅允许真实同lineage证明一致，首次建立此别名映射为 BOUND，原 CREATED 映射不切换模式；仍各存完整来源tuple和来源摘要，不允许任意多源BOUND合并。TestDB/B/C在同一库时，源键已被源对象占用、同sourceId查询又不能跨目标项目，因此B/C键仍独立。

目标身份转换后，若新来源内容与目标规范摘要一致，计划可复用。目标摘要偏离 LAST_IMPORTED_TARGET_DIGEST 或新来源与目标不同，则默认冲突；仅用户明确更新本次所选已导入对象后写入。未选对象和源包未出现对象保留。重复同一个幂等操作返回原回执，不重新更新摘要、代数或映射。

module/page/api/flow 的既有映射还须比较本次引用转换后的原生草稿规范摘要与真实目标草稿摘要；模块比较 CURRENT，页面/接口/流程比较 DRAFT。完整原生定义（包括正式定义）摘要继续承担原并发校验，不能与单份预期草稿混比；仅有正式定义而缺草稿时仍需确认 UPDATE 创建草稿，正式定义保持。原来源摘要和上次导入目标摘要均未漂移，不能据此略过转换结果的差异。该差异同样要求所选 typed key 的明确更新确认；共享 BOUND 表/关系继续只验证资源绑定并 REUSE，不使用草稿正文比较更新共享资源。

共享服务、字典、规则、权限表达式和外部文件采用 ImportPlan/FROZEN_INPUT_JSON 中的明确绑定列表，执行前重新校验目标租户、类型、授权、能力与摘要；不把它们混进项目对象无类型主键表。执行只更新本项目引用，不默认创建或覆盖共享资源。一期不新建通用资源映射表。

新映射只由当前原生格式合法包的成功导入事务产生。适用原生sourceId参与上述定位并保存，不作为旧格式、旧codec或旧映射的读取兜底。workspace archiveSources、旧来源包及旧应用版本不迁入新映射，不重放来源控制记录；删除旧算法时备份并保留真实业务正文和既有用户数据。TableStruct导出补值和允许CREATE的来源追溯不改变全局表授权与CREATED/BOUND保护，正式/共享资源仍只按明确绑定REUSE。

## 7. HTTP Git 配置与运行字段归属

Git 配置仍存 ApplicationInfo.gitConfig，不新增通用凭据表。GIT_CONFIG_REVISION 在专用配置事务 CAS 更新；configVersion 表示结构版本，和配置修订不同。

| 归属 | 字段及更新规则 |
| --- | --- |
| gitConfig 可公开配置 | configVersion、enabled、repositoryUrl、authType=TOKEN、developmentBranch、releaseBranch、tagPrefix、authorName、authorEmail；只允许 HTTP/HTTPS clone URL |
| gitConfig 服务端秘密 | encryptionVersion、tokenCiphertext；仅专用后端读，普通项目实体序列化、日志、操作 JSON、Git/ZIP 都排除；不增加凭据引用表 |
| appSetUp 运行设置 | logLevel、loginPage、frameworkPage、pageCode、powerLimit、heartbeat、i18n、useCss/cssCode、useJs/jsCode、useRoute/routeCode、publicApiDoc，共14个RUNTIME_FIELDS键；loginPage/frameworkPage为source/id引用对象，pageCode为独立业务入口；IM 配置继续在 appSetUp.im |
| ApplicationInfo 实体字段 | appName、applicationDesc、logoFileId 等保持原归属；可移植业务 DTO 不顺带写 gitConfig、IM群、成员、凭据或目标项目 ID |

登录页与框架页的引用只在source=platform时通过`$.appSetUp.loginPage.id`、`$.appSetUp.frameworkPage.id`提取真实页面依赖；source=builtin的稳定ID原样保留，不参与平台资源映射。缺失、null或空字符串表示未配置，运行端使用内置默认。跨项目追加导入保留目标appSetUp及登录页、框架页、业务入口配置；来源FULL包的配置用于来源描述和依赖核对，不借导入覆写目标全局设置。PARTIAL应用描述不携带appSetUp。同项目FULL DRAFT Git保存与恢复直接序列化完整appSetUp JSONObject（含未知扩展、旧类型、空对象或null），恢复完整替换，不用运行配置白名单或字段类型校验；顶层gitConfig、imGroupId和项目计数器仍不由包覆盖。引用提取只记录元数据，不据此判断Git保存/恢复是否合法。

专用 Git GET 只返回公开配置、configRevision、hasCredential 与已验证能力，不返回 tokenCiphertext 或可解析秘密的原始 gitConfig。PUT 使用 credentialAction=KEEP/REPLACE/CLEAR；KEEP 不修改秘密，REPLACE 必须有非空新值，CLEAR 明确移除。非空密文的旧 encryptionVersion 不解密、不迁移；KEEP 不论 enabled 真/假均提示凭据不可解密或校验失败，远端访问也拒绝，要求用户 REPLACE 重新配置或在 enabled=false 时 CLEAR 清除。CLEAR 不解密；enabled=true 且无凭据仍提示启用 Git 时必须保存 Token，清除凭据时须同时停用 Git。hasCredential 仅表示有非空密文，旧版本也可为 true，不代表凭据可用。输入 token 不进入 URL、shell 参数、截图或持久 operation。encryptionVersion 由服务端设定为 `CENTIT_AES_CBC_V1`，不允许调用者提交密文、选择解密格式或引用另一个项目的凭据。

现有 git_config 为 varchar(2000)。S02 在配置 JSON 迁移前把它宽化为 TEXT，既有列字符集保持；专用 DTO 对字段长度和完整 JSON UTF-8 字节大小设置不超过 TEXT 容量的限额，超限拒绝，不能截断 Token 密文或丢未知扩展。此变化属于已知结构迁移清单，不在 S01 执行。

当前代码证据为 `SettingsWorkbenchView.tsx:285–315,333–350` 优先从 gitConfig 读运行字段，`settings-configuration.ts:17–25` 写运行字段到 gitConfig 并保留未知扩展；这不是已具备 Git 表单。后续一次性迁移先备份两个 JSON：若旧 gitConfig 的运行字段存在，以当前活动界面使用值迁入 appSetUp；appSetUp 的非运行字段保留；不同值记录脱敏字段冲突及确定结果。未知字段先盘点 owner，不删除或改名猜测。迁移验证后一次性切换所有活动调用者为单一 appSetUp 运行读取，禁止双读双写。

普通运行配置更新增加 PROJECT_REVISION，不改 GIT_CONFIG_REVISION；Git 配置更新反之。一次性运行字段迁移增加项目 revision，并使旧浏览器/队列失效，配置合同变化增加 configRevision；不把迁移脚本重复执行变成持续代数递增。

Git Token 复用框架安全库：`SecurityOptUtils.encodeSecurityString(token, "aescbc")` 写入，`SecurityOptUtils.decodeSecurityString(ciphertext)` 读取。`GitConfigCrypto` 仅接受 `aescbc:` 前缀、规范 Base64 和16字节块长度的密文，解密后再验证 Token 长度与控制字符；拒绝明文及其他加密前缀。框架使用内置 key/IV，无 Git 专用密钥配置、AES-GCM 分支或旧密文兼容路径；不承诺认证标签或项目身份 AAD 绑定，项目权限与归属检查继续由既有授权合同承担。实际 Token 和密文不进入本合同。

## 8. 同项目恢复的资源与运行保护

- 恢复是完整项目开发态 replace，项目 identity、ID、租户、Git 配置及运行关联不由包覆盖；所有删除项预览。跨项目包或 PARTIAL 包不能进入此路径。
- 资源定义快照是来源说明，不通过同项目Git恢复回写整个租户或重绑定业务引用。恢复不检查历史字段值、引用完整性或资源类型/能力是否仍适合正文；资源关联写入仍核对真实项目/租户与ResourceAdmin权限，表草稿写入核对实际服务权限和共享影响。不能用源W标识给目标加权。
- 表结构只恢复TableStruct草稿原始内容和状态，不对比MetaTable/Column/Relation、不重算发布状态、不更新正式元数据、不执行DDL、不修改业务行。接口、页面、流程只恢复研发草稿，不发布、不覆盖正式版本。共享表草稿可能影响其他项目时仍核对真实权限与项目范围。
- 恢复移除角色前检查 UserRole、移除模块/上下文前检查运行实例等引用。不得复用会级联删用户分配的方法：`RolePowerManagerImpl.deleteRole():74–82` 与 `ApplicationManagerImpl.deleteApplication():276–284` 明确会删除 UserRole。必要删除被引用时完整恢复计划阻断，不声称一部分跳过后已完整恢复。
- 固定源版本、当前保护快照和已应用检查点都通过统一归档格式校验并可回读，允许保存未完成的业务正文；来源身份、原生主键、JSON/目录结构、路径、bytes/SHA和摘要仍需有效。项目内容、权限、workspace、revision/generation 和 DB_APPLIED 回执同事务提交。恢复不得导入旧操作记录、旧版本状态或旧在线 workspace revision/receipt。
- Git 保存/发布记录不是被恢复的项目设计，不回退本合同表中的历史操作和版本；既有来源映射目标被恢复移除后，下次导入命中不存在/回收目标应报告冲突，不能自动复活。
- 第 5/6 类已有记录和实体文件在版本操作前后保持；版本操作日志、保护产物、operation 回执与测试样例准备的已说明增量单独计量，不把正常审计误判为迁移运行数据。

## 9. 后续迁移执行顺序与门槛

1. 读取真实库、主表/引用表的列长度、collation、索引、实际历史记录及孤立所属记录；确认目标是平台测试库，TestDB 是项目名而不是数据库连接名称。S01 不建立连接。不以用户确认旧接口未使用为由删掉真实表数据。
2. 生成增量 SQL 与 dry-run 数据迁移工具，建议使用新的日期脚本并同步 createTables.sql；采用已有 information_schema 判存在模式，检查已存在列的类型/索引组成，不能“存在就跳过错误定义”。脚本不自动随服务启动执行。
3. 私有保存表结构、应用配置、版本记录及相关映射的原始备份与摘要；敏感 JSON 不进入仓库或普通执行日志。先在隔离 test 数据/临时表演练和故障回滚，输出数量、约束冲突及字段迁移审计。
4. 添加 ApplicationInfo nullable identity 和计数列，回填一次 UUID22，验证长度/唯一性，再收紧 identity 非空。按实际短列清单统一宽化应用/模块引用，不修改原生 ID；新建 operation/mapping 表与组合索引。
5. 版本表增量列与类型修改先保留历史可空状态，回填真实租户和 identity；旧记录不自动发布。重复标签或缺属主先解决明确归档方案；有冲突则停在检查阶段，不自动改标签、删记录或略过 UNIQUE。
6. 迁移 Git/运行 JSON 与秘密写入，核验 unknown owner 和冲突报告；一次性切换活动调用者、请求门禁和读 DTO，再更新前端队列。直接改造或删除旧 Git/Version endpoint、DTO、算法及对应测试/文档；新映射起始为空，不为旧包或旧业务版本设计迁入和兼容路由。
7. 手工 apply 前确认备份可读、目标库/项目和差异正确。MySQL DDL 不能当作普通多表 DML 回滚；按阶段备份、核对和补救，不承诺事务能自动撤销全部 ALTER。
8. 完成后核对列、组合索引、NULL/重复记录、身份稳定、计数单次递增与字段迁移等价；保留未执行/失败项。再按 AGENTS 的重建/依赖安装流程启动、验证登录与代理，真实测试必须没有 assumption skip。

一期不新增外键级联删除。新表通过 typed 服务的实际租户/项目/identity 检查维护关联完整性，唯一键处理并发；删除项目或资源的其他业务流程不得顺带清除来源证据，必要清理由后续明确审计完成。

## 10. 本合同的核验与实施阻断清单

本轮核验是源码/SQL 静态读取，没有测试通过或实库执行证据。后续必须验证：自定义长应用 ID 及派生通用模块不截断；UUID22 大小写区分；同租户/不同租户操作键隔离；同键异内容拒绝；HTTP BIGINT 十进制字符串无精度损失；workspace/project 修订独立；配置 owner 迁移不丢运行字段；DB_APPLIED 与数据写入原子；进程中断只待核对；同来源不同目标主键独立且映射唯一；复合键及 160 字符 nodeId 的原元组/摘要不丢失；同 digest 不同完整元组阻断；只读导出没有持久 operation 且 30 分钟失效；旧记录不会冒充 RELEASED。

以下是实施前必须取得的环境事实，不新增业务选项：实际数据库 DDL/版本/排序规则及短列宽化清单；真实历史记录约束冲突与孤立数据处置报告；实际可用的框架 aescbc 加解密依赖；单主 API 实例及持久暂存目录保障。旧来源证明和旧包兼容不再是一期任务或门槛。无法取得所需环境事实时保留现有数据，报告精确阻断，不执行猜测迁移。
