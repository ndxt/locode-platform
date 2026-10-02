# S02 显式配置迁移操作合同

结构迁移文件：`document/platform/sql/20261002_application_git_config_schema.sql`。该脚本只扩容 Git 配置列、添加身份与三个计数器、核对类型和唯一索引；不包含任何配置值。执行前备份已有项目行，MySQL CLI 可直接 `source`；JDBC/Python 需移除 `DELIMITER` 行，将整个 `CREATE PROCEDURE ... END` 作为一个语句执行，随后依次 `CALL`、`DROP PROCEDURE` 和结构核验查询。结构不符会 `SIGNAL` 拒绝，DDL 不是事务回滚操作，应先在独立演练表核对。已有项目身份暂可空；新建库的 `createTables.sql` 定义为非空，历史身份回填完成后再审核收紧已有列。

服务接口 `ApplicationConfigurationMigrationManager.preflight(applicationId, fieldOwners, user)` / `apply(applicationId, request, user)` 只供显式维护入口。HTTP 均需已有登录会话，管理员权限使用库中项目的真实租户核对；租户管理员维护本租户，系统管理员可逐项目维护全部历史记录，包括已删除项目的配置清理。没有自动启动迁移或普通读取回退。

1. `POST /app/info/configuration-migrations/{applicationId}/preflight`，请求 `{}`。返回字段名、冲突字段、未知字段、`safeToApply`、`hasChanges`、`credentialEncryptionRequired`、摘要和三个字符串计数器，不返回原配置值、Token或密文。
2. 未知字段需要管理员核对真实归属。当前可显式提交 `{"fieldOwners":{"确认属于运行设置的未知字段":"RUNTIME"}}` 再预检；无法确定归属时不能执行。已知字段不能通过此映射重分类。已知运行字段冲突按旧 `gitConfig` 值优先，既有 `appSetUp` 的 IM、移动端和其他扩展保留。
3. `POST /app/info/configuration-migrations/{applicationId}/apply`，提交同一份 `fieldOwners`（无未知字段可为 `{}`）、预检 `fingerprint`、`expectedGitConfigRevision`、`expectedProjectRevision`、`expectedGeneration`。三个计数器必须原样为十进制字符串。执行会锁定项目行，再验证三个计数器和源内容摘要；不允许跳过预检摘要。
4. 迁移后重新预检，要求 `hasChanges=false`，再核对项目运行设置和 Git 专用设置。重复执行无变化的预检请求不写库、不增加计数器。分项目执行，记录项目ID和成功/失败状态；不要记录请求里的配置值或密钥。

旧 Git 真正字段仅为 `gitType/gitUrl/gitToken/localBranch/remoteBranch`，一次性转为新合同。`gitUrl` 必须是无内嵌凭据的 HTTP(S) 地址；SSH 不转换。旧分支分别映射开发/发布分支，不猜改已有名称。非空旧 Token 通过 `GitConfigCrypto` 绑定真实 `projectIdentity` 加密后存库，所需密钥 `locode.git.credentials-key` 或 `LOCODE_GIT_CREDENTIALS_KEY` 由部署私有提供，Base64 编码32字节，没有默认值。无密钥、非法旧配置或已有密文却缺身份时整个项目迁移失败，不保留明文回退。旧/新 Git 字段混杂须先人工核对。

普通项目 `PUT /app/info` 仅接收项目资料和 `appSetUp` 补丁，用原始字符串 `projectRevision` 做 CAS；Git、身份、租户及其他专用字段不通过此入口写入。`PUT /app/info/config/{applicationId}` 请求为 `{"expectedProjectRevision":"原修订号","appSetUp":{}}`，对嵌套扩展进行补丁合并。成功后重新读取详情获得新计数器。运行设置已知布尔/文本/日志级别字段检查原始 JSON 类型，递归拒绝 Git 专属秘密字段，普通提交和合并后配置均有8MiB UTF8上限；一次性维护保留历史运行字段的原始类型。
