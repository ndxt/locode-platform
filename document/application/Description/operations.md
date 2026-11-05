# 项目 Git 配置与运行操作

本文说明项目版本配置、部署前结构核对和操作恢复。概念与来源边界见[项目版本与内容交换](workspace-exchange.md)，状态及请求参数见[操作合同](operation-contract.md)。历史环境操作、一次性清理授权和部署说明保存在[过程记录](../process/application-operations-notes.md)，不构成其他环境的清理授权。

## 常用按钮的区别

| 按钮 | 实际行为 |
| --- | --- |
| 手动同步 | 先预览、再确认本地与远程 development/release/V 前缀 Tag 的拉取或推送；只新增或快进，不把 Git 内容写回平台草稿。详细规则见下文 |
| 刷新 | 重新读取当前页 Git 状态/提交历史或应用发布列表，同时核对本机正在跟踪的原操作回执；不保存编辑内容、不创建版本或续办写入。冷仓库读取可能初始化本地仓库或缓存远程对象 |
| 核对服务器原操作 | 查询当前用户在本项目未结束的服务器版本操作，找回中断的跟踪；按钮只读列表，选择原记录、重试或停止是后续独立动作 |
| 重新加载工作区 | 检查编辑器和同步队列干净后重新加载浏览器工作区、读取项目上下文；未保存/生成中、待同步/失败/冲突/待恢复或未结束版本跟踪会阻止重载。不从 Git 恢复，不删除数据库内容或历史 |

“项目开发快照”和“应用发布版本”卡片的右上角都提供 **Git 配置 → 手动同步**。两处使用同一份项目配置和同一个同步预览。未启用远程或尚未读到状态时，“手动同步”保持可见但禁用；仍可配置 Git、保存本地开发快照或发布本地版本。

Git 保存历史依次显示“提交、说明、提交时间、作者、操作”，可查看提交内容或预览恢复。版本发布列表依次显示“版本、说明、发布时间、状态、操作”。版本名只占一行；显示为省略号时，悬停可查看全名。已发布版本同行提供“下载”和“恢复此版本”：前者获取完整版本包，后者先预览对当前开发草稿的影响，确认后才执行恢复。

项目 Git 保存和版本发布都在对话框中填写说明、查看预览并确认。保存草稿时，打开“预览并保存到 Git”即读取开发快照计划；说明可选，在确认时随原计划提交。发布时先输入版本号和可选说明，再预览并确认；改动这两个字段须重新预览，因为它们属于发布计划。仅打开或取消对话框不会产生 Git 提交或 Tag。

控制台的单文件“创建版本”会先显示可编辑的默认提交备注（如 `Commit document: <docId>`）。取消不会保存或提交当前文件；确认后才沿用原流程，先保存并同步当前文件，再将其提交到 `development`。项目内容没有变化时，沿用 Git 服务原有的提交复用规则。

例如，手动同步结果显示 `refs: 4`、`skipped: 4`，表示本次计划涉及 4 个分支或标签，4 个都已跳过，没有更新任何引用。这两个数字不统计文件，也不表示 Git 保存失败。

Git 保存、版本发布、导出内容和导入模块的标题栏都提供“异常处理”。打开菜单可选择“核对服务器原操作”或“重新加载工作区”，其他编辑页提示上下文未加载时也可从这里进入。打开或关闭菜单时，标题栏和下方内容保持原位。仅 Git 保存和版本发布在菜单旁提供“刷新”，分别用于更新提交历史和发布版本列表。

外部 MCP 的项目 Git 保存、版本发布与结果查询复用同一后台合同；单文件版本恢复先形成 artifact stage，再由普通草稿提交保存。工具范围见[MCP 合同](../../mcp/Description/contracts.md#项目-git-与单文件版本)，不通过刷新、手动同步或工作区重载代替这些写操作。

## 平台结构与部署入口

SQL 真源统一位于 `locode-background-apis/deploy/sql`，新库定义位于后台 bootstrap 建表资源；文档目录不保存执行副本。根据目标数据库的实际结构选择适用脚本，检查字段、约束、索引、引擎及执行结果，不能把脚本存在或本地测试通过当作实际环境已迁移。

| 脚本 | 作用 |
| --- | --- |
| [20261002_application_git_config_schema.sql](../../../locode-background-apis/deploy/sql/20261002_application_git_config_schema.sql) | Git 配置结构、项目身份和修订计数 |
| [20261002_application_release_schema.sql](../../../locode-background-apis/deploy/sql/20261002_application_release_schema.sql) | 发布版本记录 |
| [20261002_application_version_operation_schema.sql](../../../locode-background-apis/deploy/sql/20261002_application_version_operation_schema.sql) | 版本操作与持久回执 |
| [20261002_application_import_mapping_schema.sql](../../../locode-background-apis/deploy/sql/20261002_application_import_mapping_schema.sql) | 来源映射 |
| [20261019_application_project_identity_backfill.sql](../../../locode-background-apis/deploy/sql/20261019_application_project_identity_backfill.sql) | 既有项目身份及运行配置字段归属核对、回填 |
| [20261027_application_import_session.sql](../../../locode-background-apis/deploy/sql/20261027_application_import_session.sql) | 持久导入会话 |
| [20261027_restore_git_abandonment.sql](../../../locode-background-apis/deploy/sql/20261027_restore_git_abandonment.sql) | 允许阶段的 Git 后续停止状态 |
| [20261027_project_local_git.sql](../../../locode-background-apis/deploy/sql/20261027_project_local_git.sql) | 同应用 tag 唯一性及手动同步类型 |
| [20261028_application_version_identity_length.sql](../../../locode-background-apis/deploy/sql/20261028_application_version_identity_length.sql) | 版本表与操作表 `PROJECT_IDENTITY`、`OPERATION_ID` 长度统一为 32；不改标识值和业务规则 |

结构不符时先核对，不通过删记录或伪造结构回执跳过检查。DDL 不具有平台业务事务的整体回滚保证。含 `DELIMITER` 的 MySQL 脚本可通过 CLI `source` 执行；JDBC 等调用必须按脚本语句边界处理整个存储过程，不把过程体按分号拆散。身份回填脚本只处理其明确允许的字段归属，不转换仓库或凭据；未知配置字段会拒绝，需要先核实真实用途。

新增应用或控制表仍须先与用户讨论用途、必要性和替代方案。重新启动遵守仓库 AGENTS 的后台重建、前端依赖安装和登录/代理核验流程；服务启动本身不能证明业务验收通过。

## Git Token 框架加密与重新配置

新增和替换令牌统一通过 `GitConfigCrypto` 调用 `SecurityOptUtils.encodeSecurityString(token, "aescbc")`；读取调用单参数 `SecurityOptUtils.decodeSecurityString(ciphertext)`。服务端写入 `encryptionVersion=CENTIT_AES_CBC_V1` 与 `aescbc:` 密文，严格检查前缀、规范 Base64、16字节块长度及解密后的 Token 格式，不接受明文或其他加密格式的回退。

Git 凭据使用框架加密能力，不另配置 Git 专属密钥文件。API 只返回 `hasCredential` 等状态，不回传令牌；非空状态不代表凭据可解密或远程权限已验证。

保存配置时显式选择 KEEP、REPLACE 或 CLEAR。不可解密的凭据不能通过 KEEP 或重启修复，应通过受保护接口重新提供 Token，或关闭远程并明确清除。启用远程必须有有效凭据；操作仍核对当前权限和配置修订。连接检测只读仓库，写权限在实际推送时验证。修改配置不会重放历史操作或把未知写入标为完成。

普通项目 `PUT /app/info` 仅接收项目资料和 `appSetUp` 补丁，用原始字符串 `projectRevision` 做 CAS；Git、身份、租户及其他专用字段不通过此入口写入。`PUT /app/info/config/{applicationId}` 请求为 `{"expectedProjectRevision":"原修订号","appSetUp":{}}`，对嵌套扩展进行补丁合并。成功后重新读取详情获得新计数器。运行设置已知布尔/文本/日志级别字段检查原始 JSON 类型，递归拒绝 Git 专属秘密字段，普通提交和合并后配置均有 8 MiB UTF-8 上限。

## 分阶段导入的持久表与排障

导入会话结构使用上表的专用脚本，建表不发布应用物理表。部署前核对实际平台库字段、唯一键和存储引擎；会话结构是部署前提，不由每次导入创建。冻结 ZIP 位于现有 project-version-artifacts 存储，由会话持久引用；等待用户 DDL 的包不能按短期预检过期清除。

会话按当前应用身份、租户及创建者隔离。恢复会话只读取当前阶段，不重复生成设计或执行内容导入。SOURCE_FROZEN 可改映射重预检；WAITING_PUBLICATION 通过正常表设计发布并同步，再核验；METADATA_VERIFIED 预检导入，内容提交前再次核对证据。已应用阶段只补回执。

ER 文件和其工作区节点按来源文件身份作为一个动作导入。可信映射指向已有文件时按计划替换；回收文件经正常恢复入口恢复原 ID，再替换正文。不会因为数据库映射相同而合并文件，不按名称覆盖无关文件，也不自动追加“(2)”来掩盖冲突。预检显示实际目标目录、名称与文件动作；真正目录冲突需要改名、换目录或明确处理相关范围。冻结后并发占名或修订变化必须重新预检，不能执行中临时改名。

每个来源数据库分别选择目标，允许多个来源库使用同一目标。多个来源表落入同库同名表时明确选择一个来源定义。已有同名共享 TableStruct 草稿以该来源覆盖，保留 draftId 并检查并发摘要；文件导入和草稿覆盖均不自动执行 DDL。

放弃只结束会话。已完成设计、物理结构及元数据保留；清理仍使用对应领域入口。原操作结果未知时先查询或重试原操作；进程重启由既有操作恢复机制将中断 RUNNING 转为待核对，不直接清除未知意图。是否可以放弃由服务端阶段及 nextActions 决定；RUNNING 或未知写入先核实，不能仅凭超时推断未提交。不能靠删除浏览器 localStorage、改幂等键或直接改操作状态绕过。

诊断说明文件/对象、字段、根因、是否阻断和可选操作。物理表缺失进入正常 DDL 发布；元数据缺失或漂移先同步和重检；设计或连接变化修复后重新预检。类型转换和比较采用 centit-database 的 dbtype/fieldType，能力不足记录 WARN、PARTIALLY_VERIFIED 和未核验范围，不单独阻断导入；实际缺表、结构差异、连接失败与权限不足不能冒充能力不足忽略。

跳过通过精确对象键选择，并报告依赖及实际范围；必要原生依赖的拥有者须一并跳过或完成合法绑定。运行时无效引用和显式流程版本保留原值并报告，不能把部分导入显示为全量成功。字典、规则、公式覆盖仍需真实目标修改权限与共享影响提示。

已落库恢复的 Git 停止续办需要 `locode-background-apis/deploy/sql/20261027_restore_git_abandonment.sql`。它扩展操作状态 CHECK，不改历史行；仅接受已知且启用的旧/新约束，未知结构明确停止并要求核对。初始化定义与 schema 检查同步更新。

令牌修复、配置修订或分支 HEAD 变化可能使原冻结自动 Git 操作无法继续。此时先核对原回执与仓库事实，再明确确认停止后续动作：仅 FAILED/NEEDS_REVIEW 可转 ABANDONED；SNAPSHOT 接受 ARTIFACT_READY、LOCAL_COMMITTED、BRANCH_PUSHED、REMOTE_VERIFIED；RELEASE 另接受 TAG_CREATED、TAG_PUSHED；这两类不得有 dbApplied=true。RESTORE 仍须 dbApplied=true，接受 DB_APPLIED、LOCAL_COMMITTED、BRANCH_PUSHED、REMOTE_VERIFIED。PREPARED、RUNNING、成功状态和手动 GIT_SYNC 不使用该入口。ARTIFACT_READY 可能已有未确认的 Git 副作用，停止不能证明未创建提交或 ref。

停止保留原 phase、工件、源输入、结果、错误与全部已完成或未知的本地/远端事实，checkpoint.gitSyncAbandoned=true，回执 GIT_SYNC_ABANDONED，不标为成功、不删除任何 ref。RELEASE 保留其未完成发布记录、版本号和 tag 预留，不改成 RELEASED；后续明确选择新版本或审查原记录，不能把放弃当成功发布。停止后可结束跟踪，工作区仍按正常干净重载规则处理；后续保存需要新预检，不复用旧操作作新提交。

## 固定本地 Git 仓库与手动远程同步

Git 配置 `enabled` 只启用远程仓库；凭据要求指远程访问。每应用本地仓库固定为 `framework.app.repo-dir/<applicationId>/`，内部标记核对租户、applicationId、projectIdentity。修改远程地址不切换本地仓库，关闭远程不删除本地历史；不同应用可分别使用相同发布 tag。目录及控制记录包含真实操作事实，不按过去的测试清理授权自动删除。

开发分支固定 `development`，发布分支固定 `release`，新发布 tag 固定为 `V` 加版本号。三者为代码常量，Git 配置接口不接收或存储 developmentBranch、releaseBranch、tagPrefix；不提供旧配置或旧目录读取回退。

远程关闭时，Git 保存以本地开发提交完成，版本发布以本地发布提交和固定 tag 完成，回执为 `LOCAL_ONLY`、`remoteVerified=false`。本地历史读取、发布版本导出和发布 tag 恢复不要求当前远程可达。远程启用时保存、恢复及版本发布仍自动推送，远端失败保留原操作、本地提交/tag 及未完成阶段，不自动改为本地成功；先查询原回执，再重试或使用该操作明确提供的停止出口。

版本工作台的手动同步先预览受控开发/发布分支和发布 tag。确认时冻结应用身份、配置修订、ref 原值及目标值，只允许新增或快进拉取/推送。分叉、同名 tag 对象不同、外应用内容和不合格归档列为冲突，可显式跳过；不 merge、不 force push、不移动既有 tag。只读预览可能下载 Git 对象，但不改变平台草稿、正式定义、工作区或物理数据库；执行同步也不将 Git 内容恢复到平台。需要更新平台研发内容时，另选固定开发提交或本应用发布版本，走正常恢复预检与确认。

手动同步按 ref 保存完成回执。部分成功或断线后查询原 `GIT_SYNC` 操作并核对，不换幂等键重放；配置或 ref 漂移不能借重试替换冻结目标。明确停止仅结束后续同步并保留已完成的拉取/推送事实，状态为 `ABANDONED`，不伪装成全部成功，不回退 Git refs；后续以新计划重新预检。等待核对时不持有数据库长事务，已完成的外部 Git 写入也不承诺由平台事务回滚。
