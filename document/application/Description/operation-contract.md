# 项目版本持久化与操作合同

所属领域：application。本文维护现行规范与使用说明；验证方法见[测试指南](testing.md)，阶段性审计与实施记录见[合同评审过程记录](../process/version-contract-review-notes.md)。过程记录不作为当前规范或验收结论。

本文描述现行项目身份、修订、版本操作和回执合同，配套[归档格式](archive-format.md)、[引用映射](reference-mapping.md)与[验证范围](testing.md)。源码已实现ApplicationInfo的projectIdentity/projectRevision/generation、独立操作与版本管理；目标数据库是否完成相应DDL仍需在部署环境核查。

旧Git/Version公开入口已按新合同直接替换，不维护别名、双读双写或历史格式回退；真实用户内容和运行数据仍须保留。

## 1. 当前结构与部署边界

当前字段和DDL以ApplicationInfo、ModuleInfo及代码资源/部署SQL为准。applicationId/moduleId归属列按32字符合同维护，ProjectArchiveIO/Schema及各Project*Manager执行现行类型化算法。

初始化DDL位于后台src/main/resources/db/bootstrap，显式增量DDL位于后台deploy/sql；没有自动启用的Flyway/Liquibase链，文件存在不等于目标库已经迁移。workspaceRevision独立于projectRevision/generation/configRevision，不借DDE JobRun承载项目版本操作。

## 2. 身份、长度与租户边界

### 2.1 三种身份

| 身份 | 固定规则 |
| --- | --- |
| applicationId | 现有业务主键，自定义值最大 32 字符；不重新分配、不由包覆盖，不从长度猜租户或来源 |
| projectIdentity / sourceProjectIdentity | 独立生成 UUID22，22 个 URL-safe ASCII 字符，大小写敏感；来源项目身份不是来源 applicationId |
| objectKey | 包内 `{kind, portableKey}`，由包规范定义 kind 和稳定 portableKey；一个对象的 definitions[] 表达实际采集的草稿与正式定义版本，不为每份 definition 建独立来源映射 |

projectIdentity 由服务端在创建项目时生成，迁移时为已有项目一次性生成。使用 `UuidOpt.getUuidAsString22()`；本地同级依赖源码 `../centit-commons/centit-utils/src/main/java/com/centit/support/algorithm/UuidOpt.java:39–59` 使用 URL-safe Base64 UUID，不能使用 MySQL UUID() 的 36 字符文本替代。已存身份永不因改名、保存、发布、同项目恢复而变化；导入另一个项目不替换目标身份。

新内部 ID（operationId、mappingId）也生成 UUID22；ApplicationVersion 保留现有 varchar(32) 主键列和 UUID22 生成器。普通文档、确定性本体 ID、模块语义键和业务代码继续遵循本领域合同。

`portableKey` 与新映射 `targetId` 的数据库容器均为 varchar(128)。128 是索引容器长度，不是领域 ID 长度限制；真实来源/目标键另由 sourceKey 及映射表 JSON 完整保存。不能截断键、缩短 UUID，也不能因为索引容器较宽就把过长主键写进领域表。含多个 definition 时仍由同一对象索引定位，定义版本留在 definitions[]；不能拼成另一个任意 sourceId。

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

规范化 fixtures 仅证明封套、摘要和映射规则；真实采集器仍须按上述领域字段提取，并通过独立采集验证。

### 2.3 实际租户与大小写

服务先加载 applicationId 对应的 ApplicationInfo，再使用其真实 TOP_UNIT 授权。操作、版本、映射查询均带实际租户、项目和当前 projectIdentity；请求或包中的 sourceTopUnit 只作来源说明。

新 UUID22、摘要、Git SHA、kind 和幂等键使用 ASCII 二进制比较；portableKey、targetId、用户版本标签使用 utf8mb4 二进制比较。既有 TOP_UNIT/APPLICATION_ID 引用列沿用实际主表的字符集和排序规则；先加载真实主表记录并使用其规范值，不把客户端大小写变体写成另一租户或项目。主表现有应用 ID 全表唯一，本文新增租户组合唯一键是隔离约束，不把它改为一租户一套可重复 applicationId。

以下类型表中的“ASCII binary”落地为 `CHARACTER SET ascii COLLATE ascii_bin`，“utf8mb4 binary”为 `CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`；所有列明确设置，不能继承当前库的大小写不敏感默认值。数值范围由服务端检查并在可用的 MySQL 8 CHECK 约束中再次限制，CAS 更新不得溢出。

同项目恢复同时检查 projectIdentity、applicationId 与真实租户。已硬删除再创建的同名项目不能接管旧版本、操作或映射；即使 applicationId 相同，identity 不同仍拒绝。旧孤立记录须显式审计处理，不能自动重新挂接。

### 2.4 应用与模块字段容量

applicationId 最大 32 字符，moduleId 最大 32 字符。`F_MODULE_INFO.APPLICATION_ID` 的历史 varchar(8) 归属列须迁移为 varchar(32)；MODULE_ID、PRE_MODULE_ID 及文档/API/页面/流程上下文/OptDataScope/本体和 RolePower 模块目标引用遵循原 32 字符身份合同，不扩成 64 字符身份。实库及测试结构须逐项读取核对；例如 OptDataScope 的 MODULE_ID 不能保留只能容纳 16 字符的测试定义。

只有新应用初始化调用 `ModuleInfo.commonModuleId(applicationId)`：对 UTF-8 `"locode:common-module:v1" + NUL + 完整 applicationId` 求 SHA-256，取前 16 字节的小写十六进制，固定 32 字符。该规则摘要完整应用 ID，不截断应用 ID 或显示名。写入前检查生成键是否已占用；冲突明确拒绝，并以模块主键约束最终保证唯一，不能合并、替代或再生成另一身份。

所有读取、默认 API/本体归属和跨项目 COMMON 绑定均查询目标应用的唯一 `MODULE_TYPE='C'` 原生记录，使用已存真实 moduleId；缺失或多条记录明确阻断，不按名称或生成算法猜测。已存通用模块无需符合新创建公式，其 ID、正文、权限、成员和实例引用保持原值；不重命名、不复制、不添加别名。结构迁移只修正实际容量，未满足真实目标容量时保留原意图并拒绝写入，不能截断或静默重分配 ID。

## 3. ApplicationInfo 的身份与修订列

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

该表承载应用发布记录。当前开发 ZIP 导出、部分导出及追加导入不创建 ApplicationVersion；普通 Git 开发保存也不创建它。

打开发布对话框时，ReleasePlan 冻结正式内容和 Git 基线，并返回该快照的对象数、文件数。下载预览包读取同一计划的快照。点击“确认发布”时，ReleaseCommand 提交原计划凭据、版本号和可选说明。服务端复核项目修订、正式内容摘要和 Git 基线，校验版本号和标签，在创建发布操作的事务中保留版本号。版本号和说明计入请求指纹，后续按原操作核对或续办。发布列表展示成功版本记录的 `note`。

| 列 | 类型 | 新发布记录约束 |
| --- | --- | --- |
| APP_VERSION_ID | 现有 varchar(32) | 主键，服务端 UUID22，沿用现有生成器 |
| APPLICATION_ID | varchar(32) | 必填，实际目标项目 |
| TOP_UNIT（新增） | varchar(32) | 必填，实际应用租户 |
| PROJECT_IDENTITY（新增） | char(32) ASCII binary | 必填，与真实应用一致；仍使用 UUID22 |
| VERSION_LABEL | varchar(200) utf8mb4 binary | 必填，去除首尾空白后验证，Git tag 合法性另检验；大小写敏感 |
| NOTE_INFO | 现有 varchar(2000) | 可空，用户说明，不承载状态或完整包正文 |
| FORMAT_VERSION（新增） | int | 新合同固定 2；仅审计保留的原始记录可空，不提供旧格式读取业务 |
| CONTENT_DIGEST（新增） | char(64) ASCII binary | 冻结产物的规范业务摘要，产物未生成前可空 |
| REPOSITORY_KEY（新增） | char(64) ASCII binary | 规范化无凭据仓库地址的 SHA256，绑定发布时仓库，不因当前配置改变而重新解释旧提交 |
| GIT_COMMIT_ID | 扩为 varchar(64) ASCII binary | 本地提交生成后写入完整 SHA；不接受短 SHA；对象格式须符合实际 JGit 能力 |
| TAG_NAME（新增） | varchar(255) utf8mb4 binary | 完整项目 tag 名；验证总长度与 Git ref 规则 |
| TAG_OBJECT_ID（新增） | varchar(64) ASCII binary | 注释 tag 对象 ID，不能仅保存 peeled commit |
| RELEASE_STATE（新增） | varchar(16) ASCII binary | PREPARING / SYNC_PENDING / RELEASED / FAILED |
| OPERATION_ID（新增） | char(32) ASCII binary | 发布主操作 ID，每个版本一个；仍使用 UUID22 |
| CREATE_TIME、CREATOR | 现有 datetime、varchar(32) | 服务端意图创建时间和实际用户 |
| RELEASE_TIME（新增） | datetime | 仅远端核验及记录最终提交成功后设置 |

唯一约束：`uk_version_label(TOP_UNIT, APPLICATION_ID, VERSION_LABEL)`；`uk_version_operation(OPERATION_ID)`。另加查询索引 `idx_version_project_state(TOP_UNIT, APPLICATION_ID, RELEASE_STATE, CREATE_TIME)`。每次访问还须校验 PROJECT_IDENTITY，不能仅由索引满足即放行。

PREPARING 表示已保留标签及原操作，尚未具有完整本地产物；SYNC_PENDING 表示完整 commit/tag 已记录，远端或最后记录尚待确认；RELEASED 表示预期 commit、注释 tag 与数据库记录一致；FAILED 表示原操作有已证实错误，可按原操作显式重试。状态可重试不代表可重新采集；RELEASED 不降级或覆写。进程中断且远端结果未知时维持 PREPARING/SYNC_PENDING，操作标为 NEEDS_REVIEW，不能武断设为 FAILED。

VERSION_TYPE、SOURCE_TYPE、MERGE_STATUS、MERGE_TIME 不再驱动新接口。直接替换旧 endpoint/DTO/方法并移除过时 PO 字段，同步替换内部依赖、测试和文档；没有旧业务兼容层。历史数据库列/备份只为真实数据审计保留。BACKUP_FILE_PATH 不是来源权威：保留真实原值，新版本 ZIP 由固定 commit 重建，不要求新建文件库附件或实体文件记录。

迁移时不能把旧 VERSION_TYPE=P 自动变为 RELEASED，也不能伪造 tag/digest。已有记录的新增状态保持空并不进入新发布 API；原字段与原始备份保留或按经核实的审计档案归档。重复标签、缺应用、缺租户等数据必须先报告，未完成明确处理前不得强行加唯一约束、改名或丢弃行。

## 5. 专用轻量操作表

表名冻结为 `F_APPLICATION_VERSION_OPERATION`，独立于 F_DDE_JOB_RUN。当前只允许一个主 API 实例同步执行，不建 worker、租约、排队或自动重启续跑。

| 列 | 类型 / 约束 | 含义 |
| --- | --- | --- |
| OPERATION_ID | char(32) ASCII binary，PK | 服务端 UUID22 |
| TOP_UNIT、APPLICATION_ID | varchar(32)，NOT NULL | 服务端实际租户/项目 |
| PROJECT_IDENTITY | char(32) ASCII binary，NOT NULL | 防止同名重建项目接管旧操作；仍使用 UUID22 |
| OPERATION_TYPE | varchar(16) ASCII binary，NOT NULL | SNAPSHOT / RESTORE / RELEASE / IMPORT / GIT_SYNC；自动推送续用原保存/发布/恢复操作，独立手动同步使用 GIT_SYNC，重试均续用原操作 |
| IDEMPOTENCY_KEY | varchar(64) ASCII binary，NOT NULL | 客户端发请求前生成并保存，限定无空白可打印 ASCII `[!-~]{1,64}`，不从标签或时间拼猜 |
| REQUEST_FINGERPRINT | char(64) ASCII binary，NOT NULL | 不含秘密的原执行计划输入摘要；同键异输入拒绝 |
| OPERATION_STATE | varchar(16) ASCII binary，NOT NULL | RUNNING / NEEDS_REVIEW / FAILED / SUCCEEDED / ABANDONED；后者用于显式停止自动Git后续动作或手动同步，保留已完成与未知事实 |
| OPERATION_PHASE | varchar(32) ASCII binary，NOT NULL | 当前确切处理阶段，和业务版本状态分开 |
| EXPECTED_REVISION、EXPECTED_GENERATION | bigint，NOT NULL | 持久写操作均来自原计划；RESTORE写入前在真实项目行锁内重新核验原计数和配置修订 |
| EXPECTED_HEAD | varchar(64) ASCII binary，可空 | Git 原预期父提交；空 ref 的情况由冻结 Git 信息区分 |
| CONTENT_DIGEST | char(64) ASCII binary，可空 | 冻结内容摘要，确定后不可用重采样产物替换 |
| ARTIFACT_KEY | varchar(255)，可空 | 服务端受控持久目录/文件的相对定位键，不是客户端路径 |
| PROTECTION_ARTIFACT_KEY | varchar(255)，可空 | RESTORE 的目标研发保护快照 |
| FROZEN_INPUT_JSON | longtext，可空，Fastjson2 JSON | 固定选择/依赖/目标目录/映射/冲突决定、来源 SHA/versionId、配置修订和 Git 地址/ref/预期远端信息；发布恢复另冻结来源tag对象/commit/原包及研发投影摘要，模块导入另关联sessionId和阶段；不存 Token 或可执行命令 |
| CHECKPOINT_JSON | longtext，可空，Fastjson2 JSON | 已完成的commit/tag/远端refs等证据；RESTORE额外保存同事务准确结果的不可变原生ZIP（Base64）和完整treeDigest，公开响应不返回正文/路径 |
| RESULT_JSON | longtext，可空，Fastjson2 JSON | 固定回执，包含 appliedRevision/generation、数量、来源说明和版本 ID |
| ERROR_CODE、ERROR_DETAIL | varchar(64)、varchar(2000)，可空 | 稳定错误类别与脱敏诊断，长度限额，不记录秘密或全部正文 |
| CREATE_TIME、LAST_UPDATE_TIME | datetime，NOT NULL | 服务端时间 |
| CREATOR、LAST_OPERATOR | varchar(32)，NOT NULL | 原用户及最近核对/重试用户 |

唯一键 `uk_operation_idempotency(TOP_UNIT, APPLICATION_ID, IDEMPOTENCY_KEY)`，不把用户或 OPERATION_TYPE 加进唯一键。同项目一个键只能对应一个原操作。查询索引 `idx_operation_project_state(TOP_UNIT, APPLICATION_ID, OPERATION_STATE, CREATE_TIME)`。租户/项目/identity/原用户及当前权限均核验后才返回结果；相同键但不同输入或用户不作为成功复用。

操作回执字段及状态语义不因界面简化而改变。前端只对无异常的 SUCCEEDED SNAPSHOT/RELEASE 使用简洁成功卡，标题按 operationType 决定，operationId 及已有统计在折叠详情中保留；完成仍走原跟踪核对与结束流程。Git 保存、版本发布、导出内容和导入模块在所有回执状态下都通过同一“异常处理”菜单提供核对和重载。RESTORE/IMPORT 和异常状态的原保护与处理动作保持。

阶段使用有限枚举：PREPARED、ARTIFACT_READY、DB_APPLIED、LOCAL_COMMITTED、TAG_CREATED、BRANCH_PUSHED、TAG_PUSHED、REMOTE_VERIFIED、COMPLETED。不同操作使用其中适用阶段，不强迫 RESTORE 与 RELEASE 按同一总序走；CHECKPOINT_JSON 保存已证实节点。

- RUNNING：当前进程正在执行原请求；HTTP 超时本身不改变该状态。
- NEEDS_REVIEW：进程重启发现未决操作或副作用结果不明，等待显式核对；不自动续跑。
- FAILED：已确认该步骤失败，保留全部已完成证据；可以按原计划重试，不自动释放标签或冻结包。
- SUCCEEDED：该操作目标及回执已证实完成。IMPORT须区分IMPORT_DESIGN与IMPORT_CONTENT：前者只证明设计阶段完成，不能称整个模块完成；后者证明依赖工件开发态已写入。RELEASE的成功同时对应RELEASED，SNAPSHOT按实际本地及远端证据返回同步状态。
- ABANDONED：原用户明确停止自动Git后续动作，或通过独立入口停止手动同步；保留最后证实phase、已应用内容、原回执及所有已完成或未知的commit/ref/tag/远端事实，不表示Git完成，不允许重试转RUNNING或改标SUCCEEDED。自动停止覆盖SNAPSHOT、RELEASE及已DB_APPLIED的RESTORE；RELEASE原未完成发布记录及label/tag预留保留，不改为RELEASED。

SNAPSHOT 本地成功但推送失败，原操作保持 FAILED/NEEDS_REVIEW 且保存 LOCAL_COMMITTED 证据；读取必须明确“本地已提交、远端未确认”，后续只补原推送。RESTORE 的 DB 已提交但 Git 后续失败，返回派生结果码 DB_APPLIED_GIT_PENDING；它不是新版本状态或另一个数据库操作。

EXPORT_PLAN 是短期只读冻结包，不进入 operation 表，也不分配持久 operationId 或幂等写回执。CURRENT/RELEASE 的合法 FULL/PARTIAL 导出按 manifest 合同生成冻结文件及摘要，只返回受用户/租户/来源授权约束的 planId/fingerprint/expiresAt。临时计划与工件 TTL 固定 30 分钟；到期或计划来源/权限/绑定失效即拒绝下载并清理，重复下载同一有效冻结产物不重采样。进程重启后无法验证原短期计划时使其失效，用户重新生成只读计划；不启动恢复任务，也不创建 ApplicationVersion、commit 或 tag。此临时 TTL 不能用于清理未决持久写操作的保护点与冻结产物。

### 5.1 创建与提交顺序

1. 校验计划和真实权限，在短平台事务中先插入原 operation 和幂等键；RELEASE 同事务保留版本记录与唯一标签。事务失败前不做 Git、文件或领域写入。
2. 在受控持久暂存根写冻结包，完成校验后持久化ARTIFACT_KEY/digest；路径由operationId派生。RESTORE额外保存保护快照；发布来源再保存已核验的原RELEASE包。任何必需产物缺失均在DB写入前阻断，并从原操作恢复存储或核对，不自动换包。
3. Git 操作持进程内物理仓库串行锁，校验 expectedHead，生成 commit/tag 并分阶段保存证据。普通 push 后重新核验远端，不 force push。
4. RESTORE/IMPORT 锁真实项目行，再锁 workspace/领域行；复核 revision/generation、资源摘要与绑定。内容、workspace、映射、revision/generation 以及 operation 的 DB_APPLIED 与固定回执在同一平台事务提交。所有活动路径统一锁顺序，不能与旧 workspace-first 路径形成反序。
5. 事务提交后失效缓存；RESTORE 的 Git 后续记录可以另失败，IMPORT 不自动保存 Git。当前幂等重读先查询原操作，不再次进入领域写事务。
6. RELEASE 最后在短平台事务内写 RELEASED/releaseTime 与 operation SUCCEEDED；远端已成功而这一步失败时，由原操作的远端证据核对后补记，不重新采样。

RESTORE的ARTIFACT_KEY/CONTENT_DIGEST指实际要应用的FULL DRAFT source包（`restore-source.zip`）；开发SHA来源即原DRAFT，发布来源是独立研发投影。PROTECTION_ARTIFACT_KEY指当前目标保护包`protection.zip`。发布来源另在CHECKPOINT_JSON.releaseArtifactKey记录`restore-release.zip`，保留原RELEASE字节；FROZEN_INPUT_JSON的sourceContentDigest是原包摘要，projectedContentDigest是研发投影摘要，连同sourceVersionId/sourceTagName/sourceTagObjectId/sourceCommitId进入计划fingerprint，不在执行或重试中重解析tag。VERSION事务内全部领域写与markChanged后，使用MANDATORY `captureInVersionTransaction`采集确切原生结果，在内存中压缩为含manifest的原生ZIP，以Base64写入`restoreAppliedArchive.zipBase64`；每路径字节摘要构成的treeDigest、restoreContentDigest与captureRevision一并写入原CHECKPOINT_JSON，与DB_APPLIED和计数同提交。事务内不做Git、网络或文件IO。ZIP回读按现有归档限额验证，普通journal patch和public result仍限256KiB，后续阶段不能替换冻结正文。

DB_APPLIED的checkpoint及result中，sourceContentDigest始终表示实际交给Apply的DRAFT源包，与计划projectedContentDigest相同；完成回执只能追加相同值，不能以原RELEASE摘要覆盖。发布恢复完成时另用releaseSourceContentDigest公开所选原RELEASE摘要，同时保留projectedContentDigest及确切已应用结果的restoreContentDigest。开发SHA恢复的源包与投影相同，不产生releaseSourceContentDigest。完成回执失败后，原操作依据自身冻结proof和已核验阶段续办，不重做Apply、提交或推送，也不修改已有摘要证据。

DB_APPLIED之后从该不可变树生成原operation的restore.zip，记录内部restoreArtifactKey并创建expectedHead之后的向前commit；读取ZIP/commit须逐路径原字节匹配冻结树。后来普通CONTENT修改可改变在线revision，但generation/configRevision/repositoryKey/identity和原Git保护条件必须仍成立，续Git不得采入后来内容。Git待补状态由RESTORE+dbApplied+非SUCCEEDED派生DB_APPLIED_GIT_PENDING，不污染不可变回执。原结果损坏、代数/配置/HEAD变化时阻断原重试，不能重新Apply或换原产物。

发布恢复提交的父提交只取原计划中的当前开发HEAD；原发布commit/tag作为来源证明，不成为merge父提交，不reset或force push，不移动发布分支/tag。ARTIFACT_READY重试回读冻结来源、投影及保护证据，继续原Apply；DB_APPLIED之后不要求重新读取来源tag或三个前置包来重做转换，只核对同事务应用结果和既有Git提交/推送证据。并发或证据错误须明确返回原操作核对入口；原结果未知不能换键、换包或重新落库。

自动Git保存、发布或已落库恢复因配置/HEAD等变化无法续办时，原操作提供显式收口：POST `/app/version/{applicationId}/operations/{operationId}/abandon`，严格body为`{expectedState,expectedPhase,confirmStopGitSync:true}`。expectedState只允许FAILED/NEEDS_REVIEW。阶段按类型严格匹配：SNAPSHOT允许ARTIFACT_READY/LOCAL_COMMITTED/BRANCH_PUSHED/REMOTE_VERIFIED；RELEASE另允许TAG_CREATED/TAG_PUSHED；这两类不得有dbApplied=true。RESTORE必须dbApplied=true，允许DB_APPLIED/LOCAL_COMMITTED/BRANCH_PUSHED/REMOTE_VERIFIED。PREPARED、RUNNING、成功状态及手动GIT_SYNC拒绝此入口。ARTIFACT_READY可能已有未确认Git副作用，停止不能证明未创建提交或ref。服务端校验原creator与当前真实项目权限，在操作行锁内核对state/phase及适用的dbApplied；并发变化拒绝，相同确认重复读取同一终态。公开回执为state=ABANDONED、原phase/dbApplied、checkpoint.gitSyncAbandoned=true、syncStatus=GIT_SYNC_ABANDONED、canRetry=false；canAbandonGitSync按同一矩阵表示此出口可用。该入口不要求旧gitConfigRevision仍相同，不访问Git、不回写草稿或改变项目计数，也不修复/删除损坏证据；仅追加停止决定的时间/操作者。RELEASE保持原未完成状态、label和tag预留，不能作为RELEASED版本读取。

确认前先核对本地和远端事实，推送可能已发生而回执未知；停止不撤销远端提交。客户端只在取得匹配原operationId及上述终态证明后清除原待处理跟踪，再通过现有安全工作区重载读取当前DB，保留dirty保护。后续需Git同步时执行正常Git保存的新预检，不能把本次ABANDONED说成推送成功。公司MySQL部署须先显式执行[状态CHECK增量迁移](../../../locode-background-apis/deploy/sql/20261027_restore_git_abandonment.sql)，不由服务启动执行；bootstrap及初建验证器同步五种状态，迁移只更改CHECK、不更新原操作行。

每个 Git commit/tag 携原 operationId，便于“副作用完成但阶段记录失败”时核对。冻结配置保存 configRevision、无密 repositoryUrl/repositoryKey、branch/tagName；待重试时配置已改变应阻断并展示差异，不能把旧提交推到新配置的仓库。

### 手动 Git 同步

`POST /app/git/{applicationId}/sync-plans` 接收 `{}` 或 `{skippedRefs:[完整ref名]}`，冻结当前本地/远端对象 ID、项目身份、配置修订和引用处理方向。仅处理固定 `development`、`release` 分支及 `V` tag；开发与发布分支各自快进，不相互合并。预览下载受控对象但不修改本地分支/tag 或平台内容。分叉、tag 不同对象、外应用内容或非法归档均为逐引用冲突，允许明确跳过并重新预检。

执行 `/syncs` 严格接收原 `planId/fingerprint/expectedRevision/expectedGeneration/configRevision` 和新的 `idempotencyKey`。请求创建 `GIT_SYNC` 持久操作，逐 ref 使用原双方 ID 核对，只允许缺失引用创建或同分支快进；不 force push，不移动既有 tag。每项完成后追加紧凑 `synchronizedRefs` 证据，最后再次只读核验所有未跳过引用，防止部分完成期间发生漂移而误报成功。预检先核持久证据容量，超限可跳过部分引用分批处理，不能写到一半才因回执超限卡住。

部分成功或结果未知保持 NEEDS_REVIEW，原键查询/重试不重复已证实的步骤。停止入口 `/app/version/{applicationId}/operations/{operationId}/sync-abandonments` 严格接收 `expectedState/expectedPhase/confirmStopSync:true`，仅本人 GIT_SYNC 的 FAILED/NEEDS_REVIEW 可转 ABANDONED，checkpoint 追加 `manualSyncAbandoned`，保留已同步和未知事实。停止后可以新预检，不能把停止解释为同步成功。手动同步从不更新平台草稿、正式定义或业务数据库；将固定 Git 内容应用为草稿仍须单独恢复预检。

进程启动只把遗留 RUNNING 记录标为 NEEDS_REVIEW，不拉取、导入、提交或推送。核对/重试仍需当前权限及进程内锁；依据本地与远端真实 commit/tag/DB_APPLIED 回执补既定步骤，禁止无证据手工设为成功。未决操作产物不参与普通过期清理，已完成产物的清理策略不能删除 Git 来源、保护点或用户文件。

### 5.2 模块导入持久会话

#### 原操作核对与本地跟踪恢复

正常接受的工作台操作在冻结输入中保存原始 `tracking:{kind,command,sessionId?}`。`GET operations?pending=true`仅列出当前有效操作者的未完成记录；前端通过原operationId重新核对后恢复本地跟踪，不猜造原命令。

- `POST operations/resolutions` 接收原tracking。在与接受操作相同的项目锁内查询原幂等键；已有记录返回EXISTING，没有记录则为该键保存ABANDONED/NOT_ACCEPTED证明，从而拒绝迟到请求。单次GET返回null不是未接受证明。
- `POST operations/{id}/reconciliations` 接收严格的expectedState/expectedPhase。仅处理IMPORT：等待真实项目/操作事务锁后，DB_APPLIED及原结果同事务存在则补SUCCEEDED；否则仅PREPARED/ARTIFACT_READY可明确标记尚未提交。并发阶段变化须重新读取，不凭超时判失败，不重放内容或DDL。
- `POST operations/{id}/takeovers` 为项目管理员/租户管理员记录reason和reviewOperator，保留creator；接管后的旧操作者不能继续写。与会话接管组合时加入同一个事务，不能持项目锁再开启等待自身的新事务。
- 损坏的本地跟踪先保留原始证据及摘要，再从服务器核对。必须重置时，管理员使用 `POST operations/tracking-resets`，提交expectedRevision/expectedGeneration/idempotencyKey/evidenceDigest/reason；存在RUNNING/NEEDS_REVIEW则拒绝。核对完成后增加项目代数，隔离尚未接受的旧请求，并保存幂等审计回执。此操作不宣称旧内容未提交。

操作事务有界等待，超时后仍查询原键。跨资源锁统一排序；归档Java锁等待30秒可中断。等待用户处理的会话不持项目锁。

#### 持久会话阶段

`F_APPLICATION_IMPORT_SESSION`保存真实租户、应用、projectIdentity、creator、创建幂等键/输入摘要、sessionRevision、完整来源artifactKey/contentDigest及context/plan/result。完整来源、选择、目标目录、来源数据库清单、逐库映射、真实draft/doc、各阶段计划和已接受操作证明持久保存；读取验证当前权限及有效操作者（未接管时为creator，接管后为reviewOperator）。管理员可读取待接管摘要，不能据此直接替原用户写入。创建会话不生成IMPORT写操作，不写业务草稿或DDL。`GET import-sessions?idempotencyKey=...`核对创建结果；`GET import-sessions/{sessionId}`恢复固定来源及阶段。

会话读取以`sourceAvailable`明确表示冻结包能否读取。缺失或完整性校验失败时，`source=null`、`databaseCount=null`，返回具体原因及处理动作，不把未知来源伪装成空包；历史会话的单个冻结包不可用不得拖垮整个列表。原操作回执仍独立核对，已完成/已放弃事实保留。依赖冻结内容的设计、核验与导入预检继续拒绝执行；可恢复原包后重读，或在原写入结果已明确时放弃会话并重新导入。结果未知时只能核对原操作，不能通过新幂等键绕过。创建成功后的前端先保留并打开已返回会话，再刷新列表，避免列表读取异常掩盖已创建事实。

公开写入只经`/app/version/{applicationId}/import-sessions/{sessionId}/...`阶段接口：

| 阶段接口 | 请求与作用 | 状态/完成证据 |
| --- | --- | --- |
| POST import-sessions | uploadId、selection、targetDirectoryId、idempotencyKey | SOURCE_FROZEN；保存完整原包，不依赖后续upload TTL |
| POST design-plans | databaseMappings、tableChoices、可选skippedObjectKeys、expectedSessionRevision、expectedRevision、expectedGeneration | 逐源库显式目标，允许多对一；同目标库同名表的冲突组显式选一个来源；ER按来源文件身份处理，不选择designTargets |
| POST designs | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | 原IMPORT操作stage=IMPORT_DESIGN；同事务保存共享草稿、tableDesign、workspace及阶段回执，不执行DDL/写正式metadata |
| POST verifications | idempotencyKey | 从WAITING_PUBLICATION核验正常发布后的设计指纹、物理结构、metadata及关系；记录真实metadataId和摘要；通过为METADATA_VERIFIED，未通过继续等待 |
| POST import-plans | moduleBindings、resourceBindings、confirmedUpdateKeys、可选skippedObjectKeys、expectedRevision、expectedGeneration | 从固定来源及真实已核验绑定规划剩余开发工件；不把draftId充作metadataId |
| POST imports | 与designs相同五个冻结字段 | 原IMPORT操作stage=IMPORT_CONTENT；内容、静态文件元数据、映射、workspace、后续发布候选及DB_APPLIED同事务，提交后独立逐项发布；导入完成与发布结果分开记录 |
| POST decisions | expectedSessionRevision、moduleBindings、resourceBindings、skippedObjectKeys、confirmedUpdateKeys | 保存绑定、跳过及覆盖确认，旧内容计划失效；不代替实际目标核验 |
| POST publication-retries | expectedSessionRevision | 对本次导入未完成发布项调用原领域发布服务，使用当前修复后的草稿；成功项不重复发布 |
| POST abandon | expectedSessionRevision | 可核对原操作后ABANDONED；不撤销已写设计/用户DDL，不允许未知操作换键绕过 |
| POST takeovers | expectedSessionRevision、reason | 项目管理员/租户管理员接管续办；保留creator与原事实，reviewOperator成为唯一有效操作者 |
| POST source-restorations | multipart file | 仅恢复与会话冻结manifest摘要及contentDigest均相同的原包，不重新采样或改变已接受意图 |

设计写入使用CONTENT/共享资源门禁，增加相关projectRevision而不制造版本恢复generation；剩余工件使用既有VERSION门禁。设计无表时仍完成全部来源库映射，可直接进入METADATA_VERIFIED；零表来源库不能隐藏。FULL与PARTIAL均冻结完整原包的数据库清单并逐源显式映射。多个源库汇入同一目标时按serviceId+规范表名分组，`tableChoices:[{targetServiceId,tableName,sourceTableId}]`必须为冲突组选择一个来源；该组统一引用真实目标表，仅被选来源提供结构。已有同名共享草稿以来源覆盖，保持draftId并核对旧fingerprint；不执行DDL。

草稿导入提交后，只发布本次实际 CREATE/UPDATE 的页面、接口和流程。候选与导入内容同事务写入现有会话，发布及每项结果在独立领域事务内保存；单项失败继续后续对象，失败不撤销导入。首次发布核对导入后的草稿基线，显式重试使用当前草稿并保持权限及项目身份核验。本体不加入发布列表，表结构仍手动发布。会话列表只读取摘要，选中会话才读取冻结包和详情。

本体导入单独按归档版本处理：document/CURRENT/0 写文档草稿；ontology/正版本每个本体只取来源最高版本 N，不逐一迁入来源历史，按冻结目标身份和引用映射直接写正式本体与依赖，先删除目标同一本体 version≥N 的正式记录，再写来源 N，低版本保留，依赖全量替换为 N 的归档索引。同一事务还将完整正式正文覆盖到目标模块的单一根草稿：复用已有根文档的 docId/name，无根文档才分配新 UUID32；软删除旧分组并同步工作区节点，避免下次发布重复合并。正式定义、依赖、根草稿与分组/节点处理一起提交或回滚，不加入页面/API/流程的发布队列，不调用本体 publisher，不自动递增本体 version。预检展示并冻结受影响草稿，手工修改需要确认覆盖，执行时再次核验草稿摘要及原生身份、授权、项目/映射 CAS。导入后可继续编辑根草稿，再通过正常本体发布生成后续版本。

设计文档按来源文件保留名称和身份，预检检查目标同父目录的大小写折叠重名及完整目录结构。冲突报告来源文件、目标节点和目录，可正常改名、重新选择目标目录或结束会话后重建范围；不能按名称覆盖无关文档。拟写名称和目录在计划中展示并冻结。执行通过正常workspace增量提交并核对projectRevision/generation；冻结后并发占名或修订变化须重新预检，不在执行或重试中自动改名，也不改变已接受的原意图。

正常表发布沿`metadata→tableDesign/共享草稿→Diff/SQL预览→明确DDL发布→物理读回/metadata同步→真实绑定`，复用当前表发布链路，不由会话自动补DDL。verifications本身只读物理结构并持久证据；不是发布命令。同键核验返回原证据，结构修复后需新核验键；后续计划/执行仍复核证据未漂移。待DDL的会话不冻结整个应用；新的项目修订进入新的阶段计划，不修改已接受操作的原冻结输入。

生成设计后允许用户为目标数据库调整字段、默认值和主键等结构并正常发布。`verifications` 保持原目标草稿、资源及表身份核验，以当前设计核对正式元数据和实际物理结构。与冻结来源的差异只作为来源适配报告，不要求原草稿指纹保持不变，不重新生成或覆盖用户设计。原包及设计阶段输入仍不可变；核验证据保存本次接受的当前草稿指纹和来源差异。内容预检和执行均使用该目标证据检查后续漂移，不能把“允许来源适配”当作忽略当前设计与实际结构不一致或权限检查的开关。

已由本会话准备的 ER 文档及其文件入口允许随正常设计编辑和发布更新。内容预检核对其原目标身份、项目/模块归属、文档类型和文件配对后，以当前目标摘要冻结为保留对象，不再要求文档正文等于设计准备时的旧摘要，也不以来源正文覆盖用户适配。此规则只适用于会话登记的设计文档及入口；其他准备对象仍按原证据核对，内容计划生成后的变化仍由执行阶段并发校验拒绝。

类型转换和比较使用centit-database现有dbtype/fieldType能力。缺少比较能力时记录WARN与PARTIALLY_VERIFIED及未核验项，不冒充完整证明，也不单独阻断导入；已经证实的缺表、字段差异、权限不足或连接失败仍需处理。最终内容事务按项目、操作、领域对象的统一顺序锁定真实草稿、元数据及关系，并重新核对冻结证明和物理结构，避免设计核验后到内容落库前的漂移。

`skippedObjectKeys`使用`{kind,portableKey}`精确指定对象。跳过文档与其文件节点作为同一个文件动作，不写该正文或来源映射；必要原生依赖的拥有者也须显式跳过或完成合法绑定，不能生成无效权限记录。设计阶段的跳过决定冻结并传递到内容阶段，修改时重做未接受的设计计划。完成报告明确实际scope、skippedObjects和warningCount，部分成功不能显示为全量成功。运行引用无效时保留原值并报告对象、文件和字段，不把它当作必要原生身份外键。

未执行阶段计划有效期30分钟，已接受操作不依赖内存plan/upload。每次写前保存该阶段幂等键，超时先查会话nested operation及原operations接口；RUNNING/NEEDS_REVIEW或结果未知时只能核对/续原操作。预检冲突允许调整尚未接受的映射/目标并重做计划；明确放弃后可新建会话，已成功设计及物理事实保留。源码/元数据/资源授权或归属错误必须给出对应修复或重新预检入口，不将等待状态冒充完成。

## 6. 持久来源映射

ER 文件按可信来源文件身份导入/替换，仅内部数据库重新映射。已回收目标按正常恢复链同ID恢复；文档与节点是一个文件动作，不独立选择或确认改绑。每个来源ER文件保留，不能因数据库多对一而合并。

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

原生 SOURCE_ID 是补充定位证据，适用于 module/page/api/flow；其目标查询严格限实际目标租户、项目和对象类型。先核可信 typed 映射，未命中时唯一同sourceId对象复用 ID；没有匹配且原 ID 在该领域全库未占用时保留原 ID，有占用则生成独立 ID。预检将 sourceId、matchedExisting、originalIdOccupied 冻结到对象决定；执行在目标项目/领域锁内重新证明同sourceId唯一目标及实际目标sourceId，归属/正文/CAS漂移仍拒绝。原来源主键占用只读作定位事实，不对另一项目的来源行加写锁，避免互相导入时形成跨项目锁环；实际新目标仍有唯一键及当前读保护。导入写适用对象保留来源sourceId，不随目标主键重编。跨 sourceProjectIdentity 指向同一独立对象仅允许真实同lineage证明一致，首次建立此别名映射为 BOUND，原 CREATED 映射不切换模式；仍各存完整来源tuple和来源摘要，不允许任意多源BOUND合并。多个目标与来源在同一库时，源键已被源对象占用、同sourceId查询又不能跨目标项目，因此各目标键仍独立。

目标身份转换后，若新来源内容与目标规范摘要一致，计划可复用。已有可信映射且当前目标摘要等于 LAST_IMPORTED_TARGET_DIGEST 时，来源变化或本次引用转换导致的差异自动 UPDATE，由服务端规则授权，不要求 confirmedUpdateKeys。目标摘要偏离该基线时仍要求明确确认；首次 sourceId 匹配到不同正文且没有已导入基线时也需确认。预检分别报告 TARGET_CHANGED 和 EXISTING_SOURCE_ID_CONTENT_DIFFERENT，避免把正常来源更新称为目标冲突。冻结动作中的 confirmedUpdate 表示该更新已由服务端规则或明确选择授权，不是客户端可直接声明的目标写权限。未选对象和源包未出现对象保留。重复同一个幂等操作返回原回执，不重新更新摘要、代数或映射。

导入报告以 `retention` 解释 `KEEP_TARGET`，`counts` 按 `TARGET_CONFIG`（保留目标配置）、`EXISTING_RESOURCE`（绑定已有资源）、`SOURCE_CONTEXT`（仅作来源上下文）统计，三类合计等于原动作计数。`objects` 只包含分类、原因码、冻结来源身份与名称，以及真实存在的目标绑定身份；不含连接凭据或对象正文。预检和会话 `importReport` 提供完整明细；操作 `RESULT_JSON` 只保存分类数量，维持原 256 KiB 有界回执限制。操作结果展开明细时，通过已有会话读取入口取得报告并核对操作身份，不将其他会话或其他操作的明细拼到当前回执。分类不参与执行决定，不修改冻结计划指纹和实际写入边界。

普通文件的旧映射目标已回收时，预检生成同映射ID的恢复并替换动作，经正常领域恢复和workspace入口执行；硬缺失时在该身份未被其他对象占用的前提下重建原映射身份。实际外项目对象不能视为缺失。文档与文件节点共同核验docType/remoteId，不要求用户另选或分别确认改绑。完整来源元组、当前目标归属和状态在项目及领域锁内重新核验，映射更新采用CAS；漂移须重新预检。原生SOURCE_ID与配对约束不因恢复而放宽。

module/page/api/flow 的既有映射还须比较本次引用转换后的原生草稿规范摘要与真实目标草稿摘要；模块比较 CURRENT，页面/接口/流程比较 DRAFT。完整原生定义（包括正式定义）摘要继续承担原并发校验，不能与单份预期草稿混比；只有正式定义而缺草稿时，仍按目标是否偏离可信基线决定自动更新或要求确认，正式定义保持。原来源摘要和上次导入目标摘要均未漂移，也要识别引用转换结果的差异并按自动规则 UPDATE，而不是错误 REUSE 或强制人工确认。共享 BOUND 表/关系继续只验证资源绑定并 REUSE，不使用草稿正文比较更新共享资源。执行时仍核对冻结目标摘要、映射 CAS、项目 revision/generation；并发变化不得自动接受新基线重放写入。

共享服务、字典、规则、权限表达式和外部文件采用 ImportPlan/FROZEN_INPUT_JSON 中的明确绑定列表，执行前重新校验目标租户、类型、授权与并发摘要；不混入项目对象无类型主键表。普通字典缺失时创建，已有合法目标按来源覆盖；规则、公式以来源覆盖所选目标。内置 DT/PR/RT/ST/RL 映射目标租户同类字典，保留目标配置，条目按代码合并，目标独有保留、来源独有补入、同码来源覆盖。缺失目标的创建计划必须冻结不存在的事实，执行时若已被其他写入占用须重新预检，不能转成无条件覆盖。以上均要求实际资源修改权限并报告共享影响，预检不写入资源。服务连接及外部文件不套用覆盖规则。不新建通用资源映射表。

新映射只由当前原生格式合法包的成功导入事务产生。适用原生sourceId参与上述定位并保存，不作为旧格式、旧codec或旧映射的读取兜底。workspace archiveSources、旧来源包及旧应用版本不迁入新映射，不重放来源控制记录；删除旧算法时备份并保留真实业务正文和既有用户数据。TableStruct导出补值和允许CREATE的来源追溯不改变全局表授权与CREATED/BOUND保护，正式/共享资源仍只按明确绑定REUSE。

## 7. HTTP Git 配置与运行字段归属

Git 配置仍存 ApplicationInfo.gitConfig，不新增通用凭据表。GIT_CONFIG_REVISION 在专用配置事务 CAS 更新；configVersion 表示结构版本，和配置修订不同。

| 归属 | 字段及更新规则 |
| --- | --- |
| gitConfig 可公开配置 | configVersion、enabled（仅远程开关）、repositoryUrl、authType=TOKEN、authorName、authorEmail；只允许 HTTP/HTTPS clone URL。开发分支 `development`、发布分支 `release`、Tag 前缀 `V` 为后端常量，不接收或存储可配置字段 |
| gitConfig 服务端秘密 | encryptionVersion、tokenCiphertext；仅专用后端读，普通项目实体序列化、日志、操作 JSON、Git/ZIP 都排除；不增加凭据引用表 |
| appSetUp 运行设置 | logLevel、loginPage、frameworkPage、pageCode、powerLimit、heartbeat、i18n、useCss/cssCode、useJs/jsCode、useRoute/routeCode、publicApiDoc，共14个RUNTIME_FIELDS键；loginPage/frameworkPage为source/id引用对象，pageCode为独立业务入口；IM 配置继续在 appSetUp.im |
| ApplicationInfo 实体字段 | appName、applicationDesc、logoFileId 等保持原归属；可移植业务 DTO 不顺带写 gitConfig、IM群、成员、凭据或目标项目 ID |

登录页与框架页的引用只在source=platform时通过`$.appSetUp.loginPage.id`、`$.appSetUp.frameworkPage.id`提取真实页面依赖；source=builtin的稳定ID原样保留，不参与平台资源映射。缺失、null或空字符串表示未配置，运行端使用内置默认。跨项目追加导入保留目标appSetUp及登录页、框架页、业务入口配置；来源FULL包的配置用于来源描述和依赖核对，不借导入覆写目标全局设置。PARTIAL应用描述不携带appSetUp。同项目FULL DRAFT Git保存与恢复直接序列化完整appSetUp JSONObject（含未知扩展、旧类型、空对象或null），恢复完整替换，不用运行配置白名单或字段类型校验；顶层gitConfig、imGroupId和项目计数器仍不由包覆盖。引用提取只记录元数据，不据此判断Git保存/恢复是否合法。

专用 Git GET 只返回公开配置、configRevision、hasCredential 与已验证能力，不返回 tokenCiphertext 或可解析秘密的原始 gitConfig。PUT 使用 credentialAction=KEEP/REPLACE/CLEAR；KEEP 不修改秘密，REPLACE 必须有非空新值，CLEAR 明确移除。非空密文的旧 encryptionVersion 不解密、不迁移；KEEP 不论 enabled 真/假均提示凭据不可解密或校验失败，远端访问也拒绝，要求用户 REPLACE 重新配置或在 enabled=false 时 CLEAR 清除。CLEAR 不解密；enabled=true 且无凭据仍提示启用 Git 时必须保存 Token，清除凭据时须同时停用 Git。hasCredential 仅表示有非空密文，旧版本也可为 true，不代表凭据可用。输入 token 不进入 URL、shell 参数、截图或持久 operation。encryptionVersion 由服务端设定为 `CENTIT_AES_CBC_V1`，不允许调用者提交密文、选择解密格式或引用另一个项目的凭据。

`git_config` 使用 TEXT 保存 Git 专用配置；运行设置由 `appSetUp` 单独保存。专用 DTO 校验字段长度和完整 JSON UTF-8 字节容量，超限拒绝，不截断 Token 密文。活动调用者按上述字段归属读写，不设置双读双写兼容路径。

普通运行配置更新增加 PROJECT_REVISION，不改 GIT_CONFIG_REVISION；Git 配置更新反之。一次性运行字段迁移增加项目 revision，并使旧浏览器/队列失效，配置合同变化增加 configRevision；不把迁移脚本重复执行变成持续代数递增。

Git Token 复用框架安全库：`SecurityOptUtils.encodeSecurityString(token, "aescbc")` 写入，`SecurityOptUtils.decodeSecurityString(ciphertext)` 读取。`GitConfigCrypto` 仅接受 `aescbc:` 前缀、规范 Base64 和16字节块长度的密文，解密后再验证 Token 长度与控制字符；拒绝明文及其他加密前缀。框架使用内置 key/IV，无 Git 专用密钥配置、AES-GCM 分支或旧密文兼容路径；不承诺认证标签或项目身份 AAD 绑定，项目权限与归属检查继续由既有授权合同承担。实际 Token 和密文不进入本合同。

## 8. 同项目恢复的资源与运行保护

- 恢复是完整项目开发态replace，项目identity、ID、租户、Git配置及运行关联不由包覆盖；所有删除项预览。开发来源必须同应用FULL DRAFT；发布来源必须本应用已核验RELEASED版本的FULL RELEASE，先明确投影为FULL DRAFT。跨应用与PARTIAL包进入模块导入路径，不进入Git恢复。
- 资源定义快照是来源说明，不通过同项目Git恢复回写整个租户或重绑定业务引用。恢复不检查历史字段值、引用完整性或资源类型/能力是否仍适合正文；资源关联写入仍核对真实项目/租户与ResourceAdmin权限，表草稿写入核对实际服务权限和共享影响。不能用源W标识给目标加权。
- 开发SHA恢复TableStruct草稿原文和状态；发布版本恢复从归档FORMAL_BASELINE元数据派生真实TableStruct与V2 tableDesign，状态为N并清历史发布/物理声明。当前仍须关联原同一授权资源，按真实serviceId+表名核验已有草稿；实际同名草稿未进入保护包时明确阻断，不静默覆盖。两路径均不更新正式MetaTable/Column/Relation、不执行DDL或修改业务行。共享影响不能证明时保留保护。
- 正式页面/API转同对象草稿并清发布/运行回执；流程转同flowCode的0，native节点/边与flowJsonDesc明确身份字段一致分配新全局主键，不复制正式子行PK、不替换表达式或普通文本。当前正式页面/API、正版本流程及运行实例保持。RELEASE里真实DRAFT/0照实转换，不伪造正版本；本体开发来源还原原生文档，正式来源将definitionJson投影为根文档草稿info_0；不回写OntologyDefine/依赖索引，不调用本体发布。
- 本体正式来源每个 ontologyId 取最高正版本，在所属模块投影一个根文档。优先复用当前根文档身份和节点，否则使用未占用的合法 sourceDraftId，再分配新文档 ID；正文只将 x-ontology-group 设为空，内部语义身份与版本原值保留。完整恢复按预览移除旧分组；同模块多个正式本体身份或多个当前根文档拒绝投影，不猜测合并。
- 恢复移除角色前检查 UserRole、移除模块/上下文前检查运行实例等引用。不得复用会级联删用户分配的方法：`RolePowerManagerImpl.deleteRole():74–82` 与 `ApplicationManagerImpl.deleteApplication():276–284` 明确会删除 UserRole。必要删除被引用时完整恢复计划阻断，不声称一部分跳过后已完整恢复。
- 固定源版本、当前保护快照和已应用检查点都通过统一归档格式校验并可回读，允许保存未完成的业务正文；来源身份、原生主键、JSON/目录结构、路径、bytes/SHA和摘要仍需有效。项目内容、权限、workspace、revision/generation 和 DB_APPLIED 回执同事务提交。恢复不得导入旧操作记录、旧版本状态或旧在线 workspace revision/receipt。
- Git 保存/发布记录不是被恢复的项目设计，不回退本合同表中的历史操作和版本；既有来源映射目标被恢复移除后，下次导入按第 6 节核验可信映射、实际归属和回收状态，通过正常链路恢复或重建原映射身份；不能接管其他项目对象或跳过计划及并发核验。
- 第 5/6 类已有记录和实体文件在版本操作前后保持；版本操作日志、保护产物、operation 回执与测试样例准备的已说明增量单独计量，不把正常审计误判为迁移运行数据。

阻断须提供可用处理出口：资源失效先恢复合法关联/权限后重做预检；未保护同名草稿先在本应用ER中显式关联后生成新保护计划；共享表/角色用户分配/正式模块引用不能证明可移除时，先在对应资源或领域页面处理，或改用保留现状的模块导入。BODY身份、包损坏或跨应用来源换用正确完整来源；revision/HEAD/配置变化重新预检。DB_APPLIED后的未决恢复必须留在原operation查询/重试，不能用新恢复覆盖未知结果。

## 9. 部署与验证要求

部署前核对目标库的实际列定义、长度、字符集/排序规则、组合索引与 CHECK；源码和 SQL 文件存在不等于目标环境已执行。初始化结构和增量脚本分别位于后台的 `src/main/resources/db/bootstrap` 与 `deploy/sql`，迁移只能显式执行，不随服务启动自动应用。

涉及已有数据的迁移须先核对真实应用/租户、身份、NULL、重复或孤立记录，明确保留与处置范围；不得通过截断身份、改标签、跳过 UNIQUE 或伪造发布证明完成迁移。MySQL DDL 不能依靠普通 DML 事务自动撤销，执行前须有对应的核验与补救方案。新增表须先与用户讨论并取得决定。

Git 凭据依赖框架 aescbc 工具，写操作依赖单主 API 实例及受控持久暂存目录；环境不满足时报告具体差异，不执行猜测迁移。表间关联通过 typed 服务的真实租户、项目和 identity 校验维护，唯一键处理并发，不新增外键级联删除；删除项目或资源不得顺带清除来源证据。

迁移后复核字段、约束、身份稳定和计数单次递增。重启遵循仓库 AGENTS 的后端重建、前端依赖安装流程，并检查登录与 API 代理。回归范围见[测试指南](testing.md)；初次实施计划和静态审计说明保存在[合同评审过程记录](../process/version-contract-review-notes.md)，不能视作当前环境的执行结果。
