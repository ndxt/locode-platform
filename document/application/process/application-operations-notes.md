# 项目Git配置与运行操作

> 过程记录：以下保留整理前的方案、现状描述、阶段决定及验证说明，反映记录当时的上下文；不作为当前实现、通用操作授权或全量验收结论。现行规范见[应用版本部署与操作过程](../Description/operations.md)。

所属领域：application。现行合同；历史实施批次名称仅说明来源，未通过范围见本领域backlog。

版本表标识列扩容：`locode-background-apis/deploy/sql/20261028_application_version_identity_length.sql`，仅将版本表与操作表的 `PROJECT_IDENTITY`、`OPERATION_ID` 长度改为32，不修改标识值及业务规则。现有数据库先执行此脚本，再运行更新后的 S05/S09 结构核验；新建库使用更新后的建表定义。

结构迁移文件：`document/platform/sql/20261002_application_git_config_schema.sql`。该脚本只扩容 Git 配置列、添加身份与三个计数器、核对类型和唯一索引；不包含任何配置值。执行前备份已有项目行，MySQL CLI 可直接 `source`；JDBC/Python 需移除 `DELIMITER` 行，将整个 `CREATE PROCEDURE ... END` 作为一个语句执行，随后依次 `CALL`、`DROP PROCEDURE` 和结构核验查询。结构不符会 `SIGNAL` 拒绝，DDL 不是事务回滚操作，应先在独立演练表核对。已有项目身份暂可空；新建库的 `createTables.sql` 定义为非空，历史身份回填完成后再审核收紧已有列。

存量身份与配置归属回填：`locode-background-apis/deploy/sql/20261019_application_project_identity_backfill.sql`（项目未上线，变更直接通过数据解决，无在线迁移接口）。

1. 脚本前置盘点待迁移行与 `git_config` 键集合；存储过程发现任何非运行字段（Git 专属字段或未知字段，含 `tokenCiphertext`）即 `SIGNAL` 中止，此类项目需人工核清字段归属后另行处理，不得直改。
2. `git_config` 为空的项目仅补 22 位 `PROJECT_IDENTITY`（`UUID_TO_BIN(UUID())` + base64url，与 `UuidOpt.getUuidAsString22()` 同构），不推进计数器。
3. `git_config` 全为运行字段的项目用 `JSON_MERGE_PATCH` 并入 `appSetUp`、清空 `git_config`，并推进 `GIT_CONFIG_REVISION`/`PROJECT_REVISION`/`GENERATION` 各 +1。
4. 脚本幂等（已迁移行自动跳过），尾部三项校验要求残留 NULL、格式非法、重复均为 0；执行前备份 `f_application_info`。依赖 MySQL 8。

回填只处理运行字段归属和现行原生 Git 合同，不转换旧仓库类型、URL、分支或明文令牌。现行 Git 配置继续使用 `repositoryUrl`、开发/发布分支与 `tokenCiphertext`；回填保持已有分支、密文和真实 `projectIdentity`，不重新加密凭据。旧加密版本不会通过回填变得可用，须由用户另行明确 REPLACE 或 CLEAR。

## Git Token 框架加密与重新配置

新增和替换令牌统一通过 `GitConfigCrypto` 调用 `SecurityOptUtils.encodeSecurityString(token, "aescbc")`；读取调用单参数 `SecurityOptUtils.decodeSecurityString(ciphertext)`。服务端写入 `encryptionVersion=CENTIT_AES_CBC_V1` 与 `aescbc:` 密文，严格检查前缀、规范 Base64、16字节块长度及解密后的 Token 格式，不接受明文或其他加密格式的回退。

不设置 `locode.git.credentials-key`、`LOCODE_GIT_CREDENTIALS_KEY`，API 不导入 `.locode/git-credentials.properties`；本次未创建该文件，也未将该路径部署为活动配置。框架使用内置 key/IV，不实施 Git 专用密钥生成、轮换或密文迁移；历史私有文件和证据保留原样。AES-CBC 不提供原 AES-GCM 的认证标签或项目身份 AAD 绑定，项目权限与归属校验保持既有合同。

旧 encryptionVersion 的非空凭据不兼容：GET 仍返回 hasCredential=true，但不表示可用；KEEP 不论 enabled 真/假均提示凭据不可解密或校验失败，远端访问也拒绝，不能靠重启恢复或自动转换。用户下次通过受保护的 Git 配置接口以 REPLACE 重新提供 Token，或同时设 enabled=false 并以 CLEAR 明确清除。CLEAR 不解密；enabled=true 且无凭据仍提示启用 Git 时必须保存 Token，清除凭据时须同时停用 Git；重新配置仍需原权限与配置 revision，不重放历史 Git 成功或 unknown 操作。重新配置与连接验证结果分别记录，不据此声称快照、发布或恢复已重新验收。

普通项目 `PUT /app/info` 仅接收项目资料和 `appSetUp` 补丁，用原始字符串 `projectRevision` 做 CAS；Git、身份、租户及其他专用字段不通过此入口写入。`PUT /app/info/config/{applicationId}` 请求为 `{"expectedProjectRevision":"原修订号","appSetUp":{}}`，对嵌套扩展进行补丁合并。成功后重新读取详情获得新计数器。运行设置已知布尔/文本/日志级别字段检查原始 JSON 类型，递归拒绝 Git 专属秘密字段，普通提交和合并后配置均有8MiB UTF8上限；一次性维护保留历史运行字段的原始类型。

## 分阶段导入的持久表与排障

新会话表使用 `locode-background-apis/deploy/sql/20261027_application_import_session.sql`；新建库定义同步在后台 bootstrap/createTables.sql。脚本只增加平台会话控制表，不发布应用物理表。部署前在实际平台库检查该表字段、唯一键和存储引擎；本轮代码/本地 H2 验证不能替代公司 MySQL 迁移。冻结 ZIP 位于现有 project-version-artifacts 存储，由会话持久引用；等待用户 DDL 的包不能按短期预检过期清除。

会话按当前应用身份、租户及创建者隔离。恢复会话只读取当前阶段，不重复生成设计或执行内容导入。SOURCE_FROZEN 可改映射重预检；WAITING_PUBLICATION 通过正常表设计发布并同步，再核验；METADATA_VERIFIED 预检导入，内容提交前再次核对证据。已应用阶段只补回执。

表设计预检会按目标同级目录的原生文件名规则分配独立可用名称；全部工件统一比较文件名与扩展名且不区分大小写，重名使用`名称(2)`等后缀。确认前核对预览中的设计文档名，生成后按该名称和docId进入设计器，保留原有文档、成员与布局。冻结后并发占名或工作区修订变化须重新预检，执行不会临时改名或覆盖。已接受的旧计划保持原样；若该阶段明确失败且未提交，核对原回执后放弃会话，再创建新会话预检，不能修改冻结输入后重试。

放弃只结束会话。已完成设计、物理结构及元数据保留；清理仍使用对应领域入口。原操作结果未知时先查询或重试原操作；进程重启由既有操作恢复机制将中断 RUNNING 转为待核对，不直接清除未知意图。已确认未提交的失败才能持久放弃并结束本地跟踪。不能靠删除浏览器 localStorage、改幂等键或直接改操作状态绕过。

诊断区分物理表缺失（发布DDL）、metadata缺失/漂移（同步并重检）、设计变更（审阅并新预检）、连接不可用（修复连接）、未知结构项（换支持的目标或排除相关内容）、关系未就绪（正常发布逻辑关系）。排除内容必须同时处理 required 依赖，不能仅忽略错误继续落库。

已落库恢复的 Git 停止续办需要 `locode-background-apis/deploy/sql/20261027_restore_git_abandonment.sql`。它扩展操作状态 CHECK，不改历史行；仅接受已知且启用的旧/新约束，未知结构明确停止并要求核对。初始化定义与 schema 检查同步更新。

令牌修复、配置修订或分支 HEAD 变化可能使原冻结自动 Git 操作无法继续。此时先核对原回执与仓库事实，再明确确认停止后续动作：仅 FAILED/NEEDS_REVIEW 可转 ABANDONED；SNAPSHOT 接受 ARTIFACT_READY、LOCAL_COMMITTED、BRANCH_PUSHED、REMOTE_VERIFIED；RELEASE 另接受 TAG_CREATED、TAG_PUSHED；这两类不得有 dbApplied=true。RESTORE 仍须 dbApplied=true，接受 DB_APPLIED、LOCAL_COMMITTED、BRANCH_PUSHED、REMOTE_VERIFIED。PREPARED、RUNNING、成功状态和手动 GIT_SYNC 不使用该入口。ARTIFACT_READY 可能已有未确认的 Git 副作用，停止不能证明未创建提交或 ref。

停止保留原 phase、工件、源输入、结果、错误与全部已完成或未知的本地/远端事实，checkpoint.gitSyncAbandoned=true，回执 GIT_SYNC_ABANDONED，不标为成功、不删除任何 ref。RELEASE 保留其未完成发布记录、版本号和 tag 预留，不改成 RELEASED；后续明确选择新版本或审查原记录，不能把放弃当成功发布。停止后可结束跟踪，工作区仍按正常干净重载规则处理；后续保存需要新预检，不复用旧操作作新提交。

## 固定本地 Git 仓库与手动远程同步

Git 配置 `enabled` 只启用远程仓库；本文前述“启用/停用 Git”的凭据要求均指启用/停用远程访问。每应用的本地仓库固定为 `framework.app.repo-dir/<applicationId>/`，以内部标记核对租户、applicationId、projectIdentity。修改远程地址不切换本地仓库，关闭远程不删除本地历史；不同应用可分别使用相同发布 tag。系统尚未上线，本轮按用户授权在停止后台后直接清理 repo-dir 测试文件及版本、操作、导入会话三控制表的测试记录，重新建立新合同基线；不备份或迁移旧测试仓库，不增加旧目录回退。业务草稿、正式定义、元数据与物理数据库保留，远程 Git refs 不删除。相关平台结构使用 `locode-background-apis/deploy/sql/20261027_project_local_git.sql`，调整同应用 tag 唯一性和手动同步操作类型。

开发分支固定 `development`，发布分支固定 `release`，新发布 tag 固定为 `V` 加版本号。Git 配置接口请求和响应均移除 developmentBranch、releaseBranch、tagPrefix，git_config 也不保存它们；直接提交这些键会被拒绝。存量配置通过一次性部署移除三键，不修改业务 revision/generation，不转换旧冻结操作。新代码不为旧配置、旧冻结合同或旧 tag 前缀增加兼容读取，验收重新创建新合同的 `V` tag；历史 tag 恢复指该新合同产生的历史版本。

远程关闭时，Git 保存以本地开发提交完成，版本发布以本地发布提交和固定 tag 完成，回执为 `LOCAL_ONLY`、`remoteVerified=false`。本地历史读取、发布版本导出和发布 tag 恢复不要求当前远程可达。远程启用时保存、恢复及版本发布仍自动推送，远端失败保留原操作、本地提交/tag 及未完成阶段，不自动改为本地成功；先查询原回执，再重试或使用该操作明确提供的停止出口。

版本工作台的手动同步先预览受控开发/发布分支和发布 tag。确认时冻结应用身份、配置修订、ref 原值及目标值，只允许新增或快进拉取/推送。分叉、同名 tag 对象不同、外应用内容和不合格归档列为冲突，可显式跳过；不 merge、不 force push、不移动既有 tag。只读预览可能下载 Git 对象，但不改变平台草稿、正式定义、工作区或物理数据库；执行同步也不将 Git 内容恢复到平台。需要更新平台研发内容时，另选固定开发提交或本应用发布版本，走正常恢复预检与确认。

手动同步按 ref 保存完成回执。部分成功或断线后查询原 `GIT_SYNC` 操作并核对，不换幂等键重放；配置或 ref 漂移不能借重试替换冻结目标。明确停止仅结束后续同步并保留已完成的拉取/推送事实，状态为 `ABANDONED`，不伪装成全部成功，不回退 Git refs；后续以新计划重新预检。等待核对时不持有数据库长事务，已完成的外部 Git 写入也不承诺由平台事务回滚。
