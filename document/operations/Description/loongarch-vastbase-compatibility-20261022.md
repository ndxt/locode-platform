# 龙芯麒麟与 Vastbase 兼容问题和修改记录

基线、环境和验收分母见 [部署手册](loongarch-vastbase-deployment.md) 与 [验证报告](loongarch-vastbase-validation-20261022.md)。源码在独立分支 `codex/loongarch-vastbase-20261022`，保留济拓精确交付补丁；不能把整份 Git diff 都算作本次新增修改。

| 类别 / 问题 | 复现与原因 | 修复归属 | 回归证据 |
| --- | --- | --- | --- |
| 海量首装缺失 | 原交付仅 MySQL 基线；本机为 PG 模式，类型/语法/大小写不同 | backend installation/BootstrapDatabase、OfflineInstaller、BootstrapSql；prepare-vastbase-baseline.py；新 SQL/manifest | 5 个真实 Vastbase 首装用例，3 SQL + 3 凭据用例；现有库保护、失败恢复、锁及不重置密码 |
| 海量 JDBC 元数据定位失败 | getCatalog 有库名，metadata TABLE_CAT 为空；未引用标识符折叠小写；旧逻辑误判建表状态 | JdbcTableVerification、TableBaselineReader、MetaDataManager | 实机订单从未知结果恢复，VastbaseMetadataTest、9 个索引发布和 12 个 JDBC 校验回归 |
| PG 默认值及注释反复出现差异 | PG 带类型转换字面量/时间函数的读回形式不同；新建表缺少独立 column COMMENT | TableDdlDefaults、TableBatchManagerImpl | 8 个默认值用例，明细一次发布及新增字段发布后 remainingSql=[] |
| 海量日志统计 SQL | MySQL 日期格式化和 double 类型转换不兼容 | DbCallApiLogDao | 6 个 H2 统计用例及实机 day/week/month |
| 海量任务去重方言 | MySQL ON DUPLICATE KEY 不可直接使用 | JobRunManagerImpl 按数据库类型选 ON CONFLICT | 同请求 runId 相同、独立消费者 SUCCESS、Quartz 连续触发按日期去重 |
| 原生任务进程缺运行资源 | 任务 JAR 未带 PG 驱动、默认资源引用公司环境、Redis session bean 不完整 | tasks pom、TaskSessionConfig、独立外置 profile | 实机任务服务启动、执行、整机自启 |
| 龙芯 PDF 默认实现缺兼容原生产物 | PDF 文本抽取链与原生依赖不匹配 | Agent attachmentExtractors 使用可配置 Poppler，execFile 无 shell，临时目录、30 秒和 16 MiB 限制 | 本机 5 页 PDF 两接口结果一致、坏文件后恢复；真实 AI 附件理解 |
| 龙芯 Graal JS 无 attach 平台资源 | Graal 25.0.1 无 loongarch64 预置 attach 库；仅指定解释执行仍会检查资源 | 原生编译官方 truffle_attach.c，显式 truffle.attach.library；UseFallbackRuntime | 独立 native probe 42，已发布 JS 接口，SQLite 链 |
| 龙芯 SQLite JDBC 无 bundled native | sqlite-jdbc 3.49.1.0 内不含本机旧 ABI 库 | 固定官方 SQLite/Xerial 源，本机编译 libsqlitejdbc.so；配置原生库目录及 dbs 可写目录 | 输出 SQLite 被独立 Python sqlite3 读取，内容与金额相同 |
| 原有产品：批量小数舍入 | WriteSqlOperation 将 NUMBER/decimal 转为浮点；18,2 合法上界被舍入为 10^16 | NUMBER 与 MONEY 用 BigDecimal；FLOAT/DOUBLE 保持原路径 | WriteSqlDecimalH2Test 2 用例及海量 9999999999999999.99、失败整批回滚 |
| 原有产品：property 赋值误删字段 | AssignmentOperation.property 调用与 delete 相同的 Map.remove 且未使用新值 | AssignmentOperation 对 Map.put，集合递归传递新值 | AssignmentPropertyTest 3 用例；原生扩展链复测 |
| 原有产品：审批结果不通知 | NotificationCenter 注册发送器但未指定默认类型，实际日志找不到发送器 | backend/tasks ServiceBeanPostProcessor 默认 IM | 真实审批完成后认证 WebSocket 收到系统通知 |
| 原生入口 WebSocket 失败 | 从原部署改为本机入口时 API location 没带 Upgrade 头 | native nginx.conf 保持 WebSocket、SSE 及认证路径 | 双实际用户 STOMP、聊天落库、已读、防冒充、审批通知 |
| 实验业务工件：自动节点传参 | 工作流 direct API 调用的数据是参数集合，工件却读取 HTTP request body | 新增专用审批业务 API，版本 4 流程 | 非办理人拒绝、审批人办理、业务 APPROVED、流程 C、待办转已办 |
| 实验生成模板：时间偏移 | ISO UTC 字符串去掉时区后当成本地时间，差 8 小时 | 示例表单交给数据库 CURRENT_TIMESTAMP 默认值 | 修改后浏览器新增/编辑/删除及日期定向验证 |
| 实验业务合同：浏览器 decimal 精度 | JSON number 被浏览器解析成 IEEE754，超出可安全表示范围会丢小数 | 仅该示例金额字段通过原生 map 转 decimal-string，表单 stringMode；分页返回结构不变 | decimal-contract-results.json 与浏览器字段/展示对照；不全局改变其他 API 的数值合同 |
| 运维：G100 dump/restore 差异 | custom dump 必须显式 -f；CREATE DATABASE DBCOMPATIBILITY 选项不被本版本支持；SET ROLE/local trust 有限制 | backup.sh 显式输出；恢复默认 PG 模板、管理员恢复后转用户对象 owner | 新目录/新库恢复及在线库写入隔离；失败回执保留 |
| 构建：旧 core 被复用 | Maven 普通 package 可能在可执行 JAR 内保留旧依赖 | forceCreation，core install 后再构建两个应用，逐字节校验内嵌 core | final-java-hashes.json、最终实际运行 JAR 摘要 |
| 原生运维：正常停止被标记失败 | JVM 收到停止信号后正常关闭，返回 143；默认 systemd 将编码后的退出码当失败 | Java unit 与独立恢复 unit 配置 SuccessExitStatus=143；隔离实例按 Web/Agent/Java/Redis 顺序停止 | 最终备份停止与隔离恢复停止后的 Result 检查 |
| 原交付静态路径：默认 Logo 404 | 默认项目资料仍引用 /locode/logo.png，交付只有带摘要的 locode2 资源 | 原生安装从唯一的交付 locode-logo 资源生成稳定文件，Nginx 保留旧路径映射 | 旧路径 HTTPS 200，浏览器复测 |

## 原生源码与版本来源

Redis 7.4.11 与交付版本一致，固定 [Redis tag 源归档](https://codeload.github.com/redis/redis/tar.gz/refs/tags/7.4.11)，源 SHA256 `e973da69febfea096ab94690b44bf976482788a1b5e070df373b4f27697d57d4`。本机使用 libc 分配器和非 LTO 构建，旧 ABI 实测可运行。

Truffle 依 [官方 25.0.1 的 attach 源文件](https://raw.githubusercontent.com/oracle/graal/vm-25.0.1/truffle/src/com.oracle.truffle.attach/src/truffle_attach.c) 编译，SHA256 `72243a44b7eb3f2f3ef54ec77a53b5520a1b1ad870f3a1582b491b6ebfb189b9`；显式库路径依据同 tag 的 [JDKSupport](https://raw.githubusercontent.com/oracle/graal/vm-25.0.1/truffle/src/com.oracle.truffle.polyglot/src/com/oracle/truffle/polyglot/JDKSupport.java)。JDK17 缺少的 JVMTI21 版本常量在构建时给出，JDK17 不调用该虚拟线程 hook。解释执行的性能只以本机实测为准。

SQLite 原生库使用 [Xerial 3.49.1.0 源](https://codeload.github.com/xerial/sqlite-jdbc/tar.gz/refs/tags/3.49.1.0)，SHA256 `97b53f39ed68a30ca5a005af8dc515f21762c4aab80bb349b3a206301d56b612`，以及 [SQLite 3.49.1 amalgamation](https://www.sqlite.org/2025/sqlite-amalgamation-3490100.zip)，SHA256 `6cebd1d8403fc58c30e93939b246f3e6e58d0765a5cd50546f16c00fd805d2c3`。按 [官方构建入口](https://github.com/xerial/sqlite-jdbc/blob/master/CONTRIBUTING.md) 在实际麒麟 ABI 编译。随包提供源码和上游许可材料，不能用新 ABI 的同架构库替换后直接宣称兼容。

## MySQL 回归

MySQL 方言路径保留。首装曾在独立原生测试实例验证完整建表及重复安装，86 个安装相关对象、双账号初始化可用；没有更改原有 3306 应用库。用户指出看到 MySQL 后，临时回归服务已停止，最终平台的所有系统/业务连接均使用海量。此次 decimal 和 assignment 是数据库无关修复，补充 H2 行为回归，不把未重跑的所有历史 MySQL 集成测试算作通过。

## 未覆盖与遗留

未覆盖的组合、外部服务和生产条件统一记录在 [OPS-06](../backlog.md)。脚本和文档须随源码补丁一起交付；不能只复制 JAR 而遗漏本机原生库、外置配置和目录。

公共产物扫描未发现本次数据库/登录/模型密钥、会话和私钥。原交付的神通 JDBC 4.0 依赖自带 10 个历史 TLS 测试密钥样本，位于 com/claymoresystems 的 cert/test 资源；它们不是本次凭据，也不用于 Vastbase。本次保持该依赖原字节及 MySQL/其他数据库路径，另在 OPS-06 跟踪第三方依赖测试资源清理。扫描记录固定该 JAR SHA256 为 `16a642e5bfb4b8e0c5207a583de54eb5ee8ec97f187a01e423a4d394d138b23a` 并逐个记录样本摘要，未以目录通配忽略其他私钥。


## 验收后追加：租户偏好 R9 修复（2026-10-22）

用户在新建的“交通厅租户”切换时出现“租户偏好保存失败：Application not found: locode”。真实 API 在平台/租户管理员下均复现 code=601。前端 `/sys/person/appSet/locode` 用保留标识保存当前用户的工作台偏好，服务端误将该标识当作必须存在的业务应用；属于原有产品问题，与 Vastbase 方言无关。切换已生效，偏好未保存。

`PersonalSettingManagerImpl.saveUserAppSetUp` 对已有常量 `LOCODE_APPLICATION_ID` 按平台偏好处理，不要求创建虚假的业务应用；普通应用继续校验存在性。入口仍从登录会话取当前用户，未放宽匿名访问或改写他人偏好。

新增 3 项定向回归通过。实验机后台更新 R9 后，真实 Windows Chromium 完成“交通厅租户→乐扣平台→交通厅租户”、每次独立 API 读回及刷新保留；两管理员偏好分离、普通缺失应用拒绝、匿名写入拒绝均通过。证据：tenant-preference-before.json、tenant-preference-after.json、tenant-preference-tests.log、tenant-switch-fixed.png。

本次只替换后台，任务、Web、Agent、Redis 和两库数据保留。后台 SHA-256：`8d23a35e357811790a6aaae3246c41cab64ac032433b2bdb5297eac198075ea9`；旧后台保留 `/home/locode/hotfix-backups/tenant-preference-r9/backend-r8.jar`。原 R8 的 77 项回归、30 分钟负载、重启及隔离恢复证据仍为原窗口结果；没有将其改称 R9 重测。交付包新增 R9 后台覆盖包，安装 R8 基础程序后须应用 R9。
