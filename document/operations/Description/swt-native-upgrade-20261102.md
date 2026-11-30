# 137.12 cloud-v0.1.70 原生升级与商务厅迁移操作记录

执行日期：2026-11-02。当前入口：`https://192.168.137.12:8088/locode2/`。

本记录覆盖已执行的升级、增量结构迁移和表设计导入；应用内容与运行验收的当前状态见[本轮报告](../process/swt-native-validation-20261102.md)。不是重新首装记录。历史部署基础见[原生部署运维手册](loongarch-vastbase-deployment.md)。

## 基线与部署结构

- 源码：`cloud-v0.1.70` 的实际提交 `720769aaaba83bfbfc92e6586f19ae20a1e98398`，对应云端 Java 后台 56。适配分支：`codex/swt-native-20261102`。
- 系统：龙芯 3A6000 / loongarch64、麒麟 V10 SP1、glibc 2.28；沿用 Java 17、Node 22.16.0、Redis 7.4.11、Poppler 和原有 Nginx。
- 数据库：沿用 Vastbase G100 V3.0 Build 9（PG 模式，5432）。平台库 `locode_platform`、原示例库 `locode_business` 保留；商务厅最终使用 `jsswtsp_oracle_mig` / `jsswtsp` 和 `swt_local`，第一阶段 `swt_business` 保留。原 MySQL 及其他应用数据保留，商务厅资源不连接 MySQL。
- 程序：`/home/locode/current` 指向 `/home/locode/releases/20261102-0170-r1`。旧程序 `/home/locode/releases/20261022-r1` 保留。
- 配置与证书：`/home/locode/config`；持久数据：`/home/locode/data`；日志：`/home/locode/logs`；备份：`/home/locode/backups`。使用独立 `locode` 服务账号。
- 对外 Java API：`/locode2/api/`；Agent：`/locode2/agents/`；应用端：`/locode2/applications/`；文档：`/documents/`。内部 Java 8080、Agent 3100、任务服务 8081、Redis 6379 均沿用本机地址。

```mermaid
flowchart LR
  B[测试浏览器] -->|可信 HTTPS 8088| N[Nginx]
  N --> W[Web / 应用端 / 文档静态文件]
  N -->|/locode2/api/| J[Java 后台 8080]
  N -->|/locode2/agents/| A[Node Agent 3100]
  J --> R[Redis 6379]
  T[Java 任务服务 8081] --> R
  J --> V[Vastbase PG 5432]
  T --> V
  J --> F[文件及 Git 持久目录]
  A --> S[Agent 持久状态]
```

数据库驱动不是在浏览器或数据库服务器目录单独安装：当前后台 `/home/locode/current/backend.jar` 和任务服务 `/home/locode/current/tasks.jar` 的 `BOOT-INF/lib/postgresql-42.6.0.jar` 提供 `org.postgresql.Driver`。两包摘要见运行产物清单；本轮实测的是该 pgJDBC 与 Vastbase PG 模式组合，没有把它称为海量厂商专用驱动。Maven 构建会将依赖打入运行包。

商务厅业务资源必须同时满足：JDBC 为 `jdbc:postgresql://127.0.0.1:5432/jsswtsp_oracle_mig?currentSchema=jsswtsp`、账号 `jsswtsp_mig`、`extProps.schema=jsswtsp`。密码从受限凭据保管处配置，不写本手册或仓库。内置资源仍映射 `swt_local`，控制库保持 `locode_platform`。

## 构建与产物

使用干净独立工作树；没有带入主目录未提交的根 `package.json` 或个人资料。逐文件重新合入国产适配，保留新版导入会话及严格校验。Java 使用 17，包管理器使用 pnpm 11。

```powershell
# 在独立工作树根目录；先确认 Java 17 与 pnpm 11
mvn -pl locode-platform-core -am clean install -DskipTests
mvn -f locode-background-apis/pom.xml clean package -Poffline-distribution -DskipTests
mvn -f locode-timed-task-agent/pom.xml clean package -Poffline-distribution -DskipTests
pwsh -File locode-www/deploy/loongarch/build-web.ps1
```

`build-web.ps1` 执行冻结依赖安装、必要依赖构建、Web/应用端/Agent 和文档构建，并设置原生环境路径。`-ReuseBuiltDependencies` 仅适用于本工作树已完成相同冻结依赖安装和依赖构建的场景。删除 Java 配置类后必须清理任务服务构建目录，避免旧 `.class` 进入 JAR。

程序包为受限目录中的 `swt-native-0170.tar.gz`，不含凭据、业务 ZIP 或运行备份。包内包含两个 JAR、Web、应用端、文档和 Agent；`server.cjs` 才是执行 `startServer()` 的 Agent 启动入口，`server.mjs` 是导入模块。原生 SQLite JNI、Graal 库和龙芯 Node/Redis 沿用实机已有产物。

校验和见[产物清单](../deliveries/swt-native-20261102/runtime-manifest.json)。运行前核对清单中的 JAR、Agent 和入口 HTML 摘要；凭据不写入仓库或构建日志。

## 备份与增量迁移

升级前进行了两次协调备份；最终切换前检查点为 `/home/locode/backups/20261102T120749`。平台库、原业务库、文件/Git、Agent、Redis、配置、证书及运行程序均包含在备份中，校验通过。

最终接入完整历史库后，备份清单扩展为五库：

```text
# /home/locode/config/backup-databases.conf
locode_platform
locode_business
swt_business
swt_local
jsswtsp_oracle_mig
```

备份脚本校验名称、重复项和基线库，保存 `databases.txt`、`database-owners.tsv`、`database-schemas.tsv`、回执及校验和。不能只备份旧的两个数据库。默认压缩等级 1，可用 `LOCODE_BACKUP_COMPRESSION=0..9` 调整，回执记录实际值；完整历史 BLOB 可能需要数分钟以上，停写期间等待备份结束，失败时由退出处理恢复原有服务。

结构迁移脚本：`locode-background-apis/deploy/sql/20261102_vastbase_cloud_0170_upgrade.sql`。先在备份的独立恢复库执行两遍，并比较历史版本操作摘要；确认无变后才应用至实机。脚本增加 `f_application_import_session`、必要索引，以及版本操作字段长度和约束变更。保留历史控制记录；不执行 MySQL 脚本、不运行首装器。

```bash
sudo -u vastbase bash -c 'source /home/vastbase/.Vastbase; gsql -d locode_platform -p 5432 -v ON_ERROR_STOP=1 -f /home/rthf/swt-upgrade.sql'
```

执行前将已审核脚本放到上述路径。切换先停止写入并备份，再停止五项服务，执行迁移，准备新发布目录及持久目录链接，切换 `current` 后启动。配置和证书保持外置。已有业务表通过原生表发布器逐表预览、确认指纹后发布，没有直接对业务库批量执行转换后的建表 SQL。

## 服务检查与已修故障

```bash
sudo systemctl status locode-redis locode-backend locode-agent locode-tasks locode-web
curl -fsS http://127.0.0.1:8080/apis/sys/auth/heartbeat
curl -fsS http://127.0.0.1:3100/health
curl -fsS http://127.0.0.1:8081/agent/heartbeat
```

不能只根据瞬间 `active` 判断就绪：本轮发现任务服务因旧适配重复声明 Redis Bean 而重启，已删除旧任务服务配置，使用新版核心共享会话配置。修复后检查了 `/agent/heartbeat`、任务注册同步状态，并通过并发手动入队、相同幂等键只生成一个运行实例和 Agent 执行成功的实测。

Nginx 配置需有 `user locode locode;`，临时上传目录需由 `locode` 写入。否则 root 执行启动检查后，大 ZIP 上传可能因临时目录归属变化返回 500。目录位于 `/home/locode/data/nginx/{client,proxy,fastcgi,uwsgi,scgi}`。

前端必须使用原生 Agent 前缀 `/locode2/agents`，否则请求进入 Java 而返回 404。保留 SSE、WebSocket 代理升级及关闭缓冲的现有配置。

## 导入过程和会话恢复

云端冻结 ZIP 为当前开发、全部内容，修订 `3927`，原始摘要见[证据](../deliveries/swt-native-20261102/migration-evidence.json)。源包与云端均未修改。目标租户 `swtlab`，目标应用 `swt_native`；两个数据库映射见报告。

本次导入使用持久会话 `UIIBZhchTqWyBV0aHcx44w`。操作期间从“版本与发布 → 导入模块 → 继续已有导入会话”恢复原进度，最终状态为下文记录的 `COMPLETED`。

已完成：原生上传、数据库映射、29 表草稿与 1 个 ER 文件、目标方言适配、逐表发布和结构核验。该阶段核验状态为 `METADATA_VERIFIED`，29 表均保留“检查约束/触发器/运行行为未核验”的部分核验标记。19 张表记录了目标设计与冻结来源的显式差异。

用户已同意排除两个缺失字典绑定及缺角色定义的 41 条遗留授权。原会话继续完成内容导入，最终 `COMPLETED`，操作 `Aj9FrvKsTIqZAMuFA4iuhQ` 为 `SUCCEEDED`；保留来源摘要、原幂等标识和操作回执。76 页面、147 API、7 流程原生发布成功。

运行时另按实际 SQL 依赖只读补取来源定义，原生发布 49 张补充业务表和 1 个真实视图，ER 共 79 个成员；模块 JBRSH、SPRYSH 从真实来源配置补入。目标副本修改运行应用/租户/模块引用与海量 SQL 方言，所有原始来源保留。Windows 已从登记、文件、提交到五环节办结和查询完成实际验证，详见本轮报告。

恢复原会话或重试失败操作应先核对原状态、指纹及实际物理结构。未知 DDL 不重复执行；新导入在独立应用/数据库重演，不覆写本轮业务和来源证据。

## 隔离恢复与回退

早期四库备份 `/home/locode/backups/20261102T130242` 已恢复到 `/home/locode/restore/swtcheck_1102`，仅证明当时结构阶段。最终五库检查点 `/home/locode/backups/20261102T175812` 已恢复到 `/home/locode/restore/swtfinal1102`：完整业务库为 `locode_restore_swtfinal1102_d3`，schema 为 `jsswtsp`。九项代表性业务断言通过，副本已停止。不能使用早期四库恢复代替完整历史库恢复。

```bash
sudo bash /home/locode/tools/deploy/backup.sh
sudo bash /home/locode/tools/deploy/restore-isolated.sh /home/locode/backups/具体检查点 new_unique_suffix
sudo bash /home/locode/tools/deploy/start-isolated.sh /home/locode/restore/new_unique_suffix
sudo bash /home/locode/tools/deploy/stop-isolated.sh /home/locode/restore/new_unique_suffix
```

必须使用新的唯一后缀。恢复器先检查全部目标数据库与目录不存在，并检查原账号存在；按回执恢复所有库和所有权，再把平台内指向这些本机数据库的资源 URL 改为恢复库。恢复入口 HTTPS 18088、后台 18080、Agent 13100、Redis 16379，仅本机监听；不启动恢复版调度器。证书继续使用受信任实验 CA，不能用跳过 TLS 验证代替验收。

使用本轮交付的最新恢复/启动脚本；启动时显式设置 `--platform.timed-tasks.flow-enabled=false --spring.quartz.auto-startup=false`。Java 启动需要等待就绪，不能把 systemd 刚进入 active 或瞬间连接拒绝当成最终结论。

对于 `jsswtsp` 非 public schema，按清单恢复 schema、表、序列、视图及用户函数/过程所有权；JDBC 地址只替换本机备份库名，保留 `?currentSchema=jsswtsp`。`swt_vastbase_business` 的 `extProps.schema` 也必须是 `jsswtsp`。只改 JDBC 或只改元数据 schema 都不完整。资源更新后事务提交触发缓存失效，不再等待原缓存过期。

恢复后的旧示例、精度、流程、文件、原生脚本/SQLite、商务厅库映射、同一导入会话和 29 表核验凭证通过 12 项断言；Agent 健康和四项隔离监听另行确认。恢复副本已停止，目录和库保留作证据。停止脚本兼容 systemd 已回收的临时单元，可再次安全停止。

如需真正回退线上，先停止新写入，按同一协调检查点恢复平台、业务库、文件/Git、Agent、Redis、配置和程序，核对资源映射后再开放。不要把旧程序与新阶段的数据任意混搭，也不要把隔离恢复器当成覆盖线上库的工具。

## 主分支与实机产物边界

本轮代码和材料已归并 master。实机与离线归档保留固定基线和已验收适配，来源及六个程序摘要见运行产物清单。master 原有并行系统管理新算子也被保留；合并后另做 58 项 Java 和 9 项前端契约检查，不将这些额外源码能力计为已部署的国产功能。后续升级应重新冻结构建版本及实机验收范围。

## 2026-11-03 增量维护

清理两份空 ER 文档并更新后台、任务服务的表名大小写查询补丁，详见[维护记录](../process/swt-native-er-cleanup-20261103.md)。原 2026-11-02 归档和验收范围保留；当前程序摘要以增量清单为准。
