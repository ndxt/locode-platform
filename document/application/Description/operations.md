# 项目Git配置与运行操作

所属领域：application。现行合同；历史实施批次名称仅说明来源，未通过范围见本领域backlog。

结构迁移文件：`document/platform/sql/20261002_application_git_config_schema.sql`。该脚本只扩容 Git 配置列、添加身份与三个计数器、核对类型和唯一索引；不包含任何配置值。执行前备份已有项目行，MySQL CLI 可直接 `source`；JDBC/Python 需移除 `DELIMITER` 行，将整个 `CREATE PROCEDURE ... END` 作为一个语句执行，随后依次 `CALL`、`DROP PROCEDURE` 和结构核验查询。结构不符会 `SIGNAL` 拒绝，DDL 不是事务回滚操作，应先在独立演练表核对。已有项目身份暂可空；新建库的 `createTables.sql` 定义为非空，历史身份回填完成后再审核收紧已有列。

服务接口 `ApplicationConfigurationMigrationManager.preflight(applicationId, fieldOwners, user)` / `apply(applicationId, request, user)` 只供显式维护入口。HTTP 均需已有登录会话，管理员权限使用库中项目的真实租户核对；租户管理员维护本租户，系统管理员可逐项目维护全部历史记录，包括已删除项目的配置清理。没有自动启动迁移或普通读取回退。

1. `POST /app/info/configuration-migrations/{applicationId}/preflight`，请求 `{}`。返回字段名、冲突字段、未知字段、`safeToApply`、`hasChanges`、摘要和三个字符串计数器，不返回原配置值、Token或密文。
2. 未知字段需要管理员核对真实归属。当前可显式提交 `{"fieldOwners":{"确认属于运行设置的未知字段":"RUNTIME"}}` 再预检；无法确定归属时不能执行。已知字段不能通过此映射重分类。已知运行字段冲突按旧 `gitConfig` 值优先，既有 `appSetUp` 的 IM、移动端和其他扩展保留。
3. `POST /app/info/configuration-migrations/{applicationId}/apply`，提交同一份 `fieldOwners`（无未知字段可为 `{}`）、预检 `fingerprint`、`expectedGitConfigRevision`、`expectedProjectRevision`、`expectedGeneration`。三个计数器必须原样为十进制字符串。执行会锁定项目行，再验证三个计数器和源内容摘要；不允许跳过预检摘要。
4. 迁移后重新预检，要求 `hasChanges=false`，再核对项目运行设置和 Git 专用设置。重复执行无变化的预检请求不写库、不增加计数器。分项目执行，记录项目ID和成功/失败状态；不要记录请求里的配置值或密钥。

迁移只处理运行字段归属和现行原生 Git 合同，不转换旧仓库类型、URL、分支或明文令牌。现行 Git 配置继续使用 `repositoryUrl`、开发/发布分支与 `tokenCiphertext`；运行字段迁移保持已有分支、密文和真实 `projectIdentity`，不重新加密凭据。非法仓库 URL 或已有密文却缺身份时整个项目迁移失败。旧加密版本不会通过运行字段迁移变得可用，须由用户另行明确 REPLACE 或 CLEAR。

## Git Token 框架加密与重新配置

新增和替换令牌统一通过 `GitConfigCrypto` 调用 `SecurityOptUtils.encodeSecurityString(token, "aescbc")`；读取调用单参数 `SecurityOptUtils.decodeSecurityString(ciphertext)`。服务端写入 `encryptionVersion=CENTIT_AES_CBC_V1` 与 `aescbc:` 密文，严格检查前缀、规范 Base64、16字节块长度及解密后的 Token 格式，不接受明文或其他加密格式的回退。

不设置 `locode.git.credentials-key`、`LOCODE_GIT_CREDENTIALS_KEY`，API 不导入 `.locode/git-credentials.properties`；本次未创建该文件，也未将该路径部署为活动配置。框架使用内置 key/IV，不实施 Git 专用密钥生成、轮换或密文迁移；历史私有文件和证据保留原样。AES-CBC 不提供原 AES-GCM 的认证标签或项目身份 AAD 绑定，项目权限与归属校验保持既有合同。

旧 encryptionVersion 的非空凭据不兼容：GET 仍返回 hasCredential=true，但不表示可用；KEEP 不论 enabled 真/假均提示凭据不可解密或校验失败，远端访问也拒绝，不能靠重启恢复或自动转换。用户下次通过受保护的 Git 配置接口以 REPLACE 重新提供 Token，或同时设 enabled=false 并以 CLEAR 明确清除。CLEAR 不解密；enabled=true 且无凭据仍提示启用 Git 时必须保存 Token，清除凭据时须同时停用 Git；重新配置仍需原权限与配置 revision，不重放历史 Git 成功或 unknown 操作。重新配置与连接验证结果分别记录，不据此声称快照、发布或恢复已重新验收。

普通项目 `PUT /app/info` 仅接收项目资料和 `appSetUp` 补丁，用原始字符串 `projectRevision` 做 CAS；Git、身份、租户及其他专用字段不通过此入口写入。`PUT /app/info/config/{applicationId}` 请求为 `{"expectedProjectRevision":"原修订号","appSetUp":{}}`，对嵌套扩展进行补丁合并。成功后重新读取详情获得新计数器。运行设置已知布尔/文本/日志级别字段检查原始 JSON 类型，递归拒绝 Git 专属秘密字段，普通提交和合并后配置均有8MiB UTF8上限；一次性维护保留历史运行字段的原始类型。
