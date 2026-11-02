# 商务厅国产迁移兼容修改记录（2026-11-02）

本轮基线为 `cloud-v0.1.70` 对应源码 `720769aaaba83bfbfc92e6586f19ae20a1e98398`（云端 Java 后台 56），独立分支 `codex/swt-native-20261102`。沿用 137.12 的麒麟、龙芯、Vastbase、证书和持久目录。历史 2026-10-22 验收范围不变。

## 本轮发现

| 分类 | 复现与原因 | 修复位置或处置 | 已取得证据 |
| --- | --- | --- | --- |
| 原生部署 | Nginx 启动检查将大文件上传临时目录归给 `nobody`，服务账号不能写，4 MB 原生 ZIP 上传返回 500 | `deploy/loongarch/templates/nginx.conf` 显式指定 `locode`；恢复临时目录权限 | 同一原生上传入口成功接收 4,120,400 字节源 ZIP |
| 原生构建 | 默认前端 Agent 路径和实验机既有代理路径不同，模型配置请求进入 Java 返回 404 | `deploy/loongarch/build-web.ps1` 固定 `/locode2/agents`，文档固定 `/documents/` | 浏览器加载模型，真实对话及第二轮上下文均正常，各约 2 秒 |
| 海量升级 | 旧库缺少持久导入会话，版本追踪部分字段仍为 22 位且约束落后 | `20261102_vastbase_cloud_0170_upgrade.sql` 做增量迁移，不重新首装 | 协调备份的独立恢复库执行两遍成功，历史操作摘要不变；实机导入会话已建立 |
| 海量类型 | Oracle JDBC 无固定精度 NUMBER 的 `scale=-127` 被生成 `decimal(24)`，小数会受限，发布后还反复生成 ALTER | `TableStructureState`、`TableDdlDefaults` 将该哨兵映射为 PostgreSQL 无固定精度 `numeric`，不混同真实负标度 | 第一张表原失败回执已核对，真实表保留；重新预览仅生成类型调整，发布成功，后续预览为空 |
| 原有产品问题 | `MetaColumn.getJavaType()` 把反射类对象带入 JSON 转换，针对性测试触发 Fastjson 动态类错误 | 在该运行时派生属性上加 JSON 排除标记 | 原先失败的主键顺序 JSON 测试通过 |
| 海量元数据 | JDBC 表身份核验返回 `TABLE_CAT=null`，依赖的详情读取却以数据库名严格过滤，详情接口空指针，导入核验无法继续 | `MetaDataManagerImpl` 根据驱动的 catalog 支持能力设置读取上下文，并对详情缺失明确报错 | 已补自动化测试；最终实机复测结果见迁移报告 |
| 海量结构发布 | 源包 5 张表没有主键，底层通用校验拒绝发布，预览却能生成合法 SQL | PostgreSQL 物理发布仅允许“缺主键”这一校验结果继续；保留字段/类型/标识符检查及行定位 ORM 主键检查 | 已补主键缺失与非法定义回归；最终发布结果见迁移报告 |
| 海量类型 | 驱动回读 `int8`，设计为 `bigint`，登记号序列表发布后反复生成等价 ALTER | `TableStructureState` 对 PostgreSQL 的 INT2/4/8、FLOAT4/8、BOOL、BPCHAR 别名按物理类型归一，MySQL 路径不变 | 新增别名回归通过；29 表最终发布成功，核验无阻断差异 |
| 版本适配取舍 | 新版核心已提供 Redis 会话配置，重新加入旧任务服务配置后发生同名 Bean 冲突、任务服务反复重启 | 删除旧 `TaskSessionConfig`，使用核心 `RedisSessionPersistenceConfig`；清理并重新构建任务 JAR | 2 项共享配置测试通过，实机启动及调度注册正常；并发相同 requestKey 得到一个 SUCCESS 实例 |
| 首装清单 | 新版源 SQL 在视图后追加导入会话表，旧转换器把后续内容带入视图，导致重复建表 | `prepare-vastbase-baseline.py` 精确截取单条视图语句并支持新版 CREATE/KEY 格式 | 新基线生成 84 表；7 项首装相关测试通过。本轮未声称重新执行生产首装 |
| 文档构建 | VitePress 所带 Vite 类型不接受 `envDir:false` | 使用专用不存在的 `.no-env` 目录，继续避免加载私有环境文件 | 文档生产构建通过 |

## 目标副本的显式适配

- `BLANK_CERT_APPLICATION.COLLAR_DATE` 的 Oracle `sysdate` 改为目标 `CURRENT_TIMESTAMP`；同时保存表草稿和 ER 文件，经过原生验证后发布。
- Oracle `DATE` 保留时分秒，目标副本使用 `timestamp`；不能直接缩成 PostgreSQL `date`。
- 目标显式 `DEFAULT NULL` 转为未设置默认值，保留可空字段的 SQL 语义，避免驱动回读“无默认值”导致发布永不收敛。
- 以上均在原生草稿和 ER 文档中保存；云端定义及冻结 ZIP 保持原样，导入核验保留来源与目标差异。
- 源包没有 `powerDepartment`、`terminalType` 字典定义。用户明确同意暂不使用它们，仅排除对应两个孤立资源绑定；不编造内容或代换为其他字典。
- 16 个来源角色分别映射到目标应用内的新角色。两个来源系统角色映射为受限的应用角色，不扩大目标全局匿名或公共角色权限，不迁移云端成员关系。

## 继承且重新合入的国产适配

逐文件合入既有海量元数据大小写与注释、统计 SQL、定时任务去重、数值精度、任务服务 PostgreSQL 驱动及会话、默认 IM 发送器、赋值算子和可配置 Poppler 提取器。保留新版严格结构核验与版本追踪，不使用旧版整份补丁覆盖新版。

PDF 两条接口契约不变；Poppler 子进程仍限制时间、输入输出和临时文件。SQLite JNI、Graal 原生库、龙芯 Node/Redis 使用原安装产物。实际运行结果和未完成范围统一由本轮迁移报告与 operations backlog 说明。

实机 PG 模式下 NVL、DUAL、SYSDATE、DECODE、TO_CHAR 只读探针通过，ROWNUM 不可用；不把函数名扫描结果等同于不兼容。目标默认值改为标准表达式是显式迁移选择，不据此宣称海量不支持 SYSDATE。

结构导入阶段有 84 项自动化测试通过；后续新增修复的去重总数见最终 tests-summary.json，不重复累加重跑。早期恢复工具补充四库清单、所有权及资源地址映射；隔离 Web 仅监听本机，停止操作可处理已被 systemd 回收的临时单元。该阶段四库实际恢复及 12 项断言通过，Agent 另行健康验证并停止隔离副本；不替代最终完整历史库恢复。


## 审批运行阶段补充（2026-11-02 15:43）

- 页面运行时 Gateway 文件节点与 API 身份不一致：应用端执行器改为带应用范围的 node 引用，76 项 App 测试通过。
- 普通业务会话查询所属租户字典被开发者权限误拦：OptionsController 保留 PAT/目录约束，允许真实业务会话；20 项针对性测试通过，并实际验证另一租户仍被拒绝。
- 海量 PG 文本列不支持 `setClob(Reader,long)`，同驱动的 `setCharacterStream(Reader,long)` 也未实现。sqlRun 的显式 CLOB 在 PostgreSQL 连接改用 `setCharacterStream(Reader,int)`，null 使用 VARCHAR；其他数据库保留 CLOB 绑定。20 项回归通过，海量真实 JDBC 临时表验证 12 万字符中文/表情、小数精度、null 和回滚共 4 项通过。失败审批请求独立读回没有草稿；修复后原请求成功保存版本 1，浏览器关闭重开恢复正确，随后实际流转至窗口收件。
- 运行补丁只修改目标应用副本：租户、应用、公共模块引用、附件目录、ROWNUM 分页、SYS_GUID 文件关系 ID、二进制长度及 Oracle 空字符串条件。保留原图形镜像、来源记录与原生发布回执，不修改云端定义。
- 源 ZIP 缺少运行 SQL 依赖表：只读取得真实来源结构，49 张补充表与真实视图经原生设计、预览、发布及读回；ER 共 79 成员。视图 JDBC 推导的可空与 SUBSTR 长度按目标真实结构协调，未盲目重复建视图。
- 第一阶段新办件查询只覆盖 `source=locode`，当时未迁移历史 Oracle 工作流表和真实记录；该阶段历史查询不算通过。最终完整库只读查询见后节。

上述 CLOB 驱动行为对照 [pgJDBC 42.6.0 实现](https://github.com/pgjdbc/pgjdbc/blob/REL42.6.0/pgjdbc/src/main/java/org/postgresql/jdbc/PgPreparedStatement.java)，以本机实测为验收证据。


## 完整历史库接入与最终运行阶段

- 资源修改后缓存可能保留旧 schema 15 分钟：DataServiceManager 的新增/更新/删除在事务提交后失效对应缓存，回滚不失效；7 项回归通过。实际从旧合成库切到 jsswtsp_oracle_mig/currentSchema=jsswtsp，元数据与业务写入都命中新库。
- Gateway 同时存在两种当前合法身份：导入页引用工作区节点，原生生成页引用 API 资源。应用端调用/下载携带应用范围并采用已有 legacy 双身份解析；保留类型、歧义与实际所属应用检查。前述只用 node 的中间修复已由最终实现替代；76 项 App 测试及 4 项 ResourceIdentityManager 测试通过，正式 AI 页面和导入页分别实际运行。
- 完整库历史查询恢复源 legacy/native 条件，Oracle KEEP dense_rank first 采用 DENSE_RANK 分组后取首位最小值，ROWNUM 采用 ROW_NUMBER；YEAR 保留目标真实小写标识符。旧 WF 表只在业务 schema 内只读使用，不混入平台控制库。
- 历史材料下载只在已确认 BYTEA 列使用 octet_length；一份真实 XLSX 的接口下载摘要与独立 JDBC BLOB 一致。未把材料正文放入 Git。
- 55 个其他 API 的精确租户/应用/公共模块运行引用已逐项保存、读回和原生发布，328 叶变更；来源标识、映射和嵌入编号前缀保留。并入精确转换清单，不以字符串出现 P5 就全局替换。
- 三个只读历史视图的 14 个占位列从空字符串改成 NULL，解决 Oracle 空串语义差异；执行前验证视图定义 MD5，事务提交后核对行数与占位列。修正外部迁移仓库的三个覆盖源文件及三个生成文件，7 项 Python 回归通过。
- 备份扩展五库和 schema 所有权清单；恢复保留 JDBC currentSchema 参数并只改写备份内本机数据库，副本保持独立路径、库和回环监听；默认压缩等级 1，回执记录实际等级。最终实测恢复结果另列，不用语法检查替代。

本轮实际限制包括源存储程序/触发器/外部作业、拍卖编号保护、部分目录权限与字段标签映射，以及未取得的麒麟 GUI/AI 本地上传权限，均在 operations backlog 跟踪。

新库独立临时表又验证批量、精确数值、中文/表情、日期、NULL/空串、唯一约束失败后整批回滚与连接恢复共 11 项。当前 pgJDBC/Vastbase 组合将 numeric(20,4) 的 12345.6700 读作 BigDecimal 12345.67（scale 2）：数值一致，固定尾零格式不一致。保留为格式差异，未把测试断言改成“固定四位已通过”，未改写全平台数字类型。
