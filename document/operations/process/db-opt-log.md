# 无 Elasticsearch 环境的轻量化日志存储替代方案

> 状态：**已实施**（2026-10-16，DDL 脚本 `locode-background-apis/deploy/sql/p13_create_log_tables.sql`，测试 11/11 全绿）
> 关联代码：`EsOptLogManagerImpl`/`DbOptLogManagerImpl`（操作日志）、`EsCallApiLogStore`/`DbCallApiLogDao`（DDE API 调用日志）、`HelpDocManagerImpl`（帮助文档全文检索）

## 1. 背景与目标

部分用户环境没有 Elasticsearch 服务，而平台三处功能依赖 ES：

| 依赖点 | 位置 | 现状 |
|---|---|---|
| 操作日志 | `foundation/service/impl/ElkOptLogManagerImpl` | 纯 ES 存储（索引 `operation_logs`），无数据库表 |
| DDE API 调用日志 | `dde/dao/CallApiLogDao` | 纯 ES 存储（索引 `call_api_logs` / `call_api_log_details`），无数据库表 |
| HelpDoc 全文检索 | `pm/service/impl/HelpDocManagerImpl` | 主数据在 MySQL（`F_HELP_DOC`），ES 仅作二级检索索引 |

目标：无 ES 的小型项目可正常使用两个日志功能（MySQL 表替代），HelpDoc 全文检索直接关闭。约束：

- **零新依赖**：不引入 Lucene / 新中间件，复用现有 MySQL（HikariCP 单数据源）
- **兼容 H2 本地 profile**：bootstrap SQL 被 `scripts/start-local-h2.ps1` 复用，因此全文检索降级用 `LIKE`，**不用** MySQL FULLTEXT ngram（小项目量级 LIKE 足够）
- **REST 契约零变化、前端零改动**（已核实：前端不调 `/pm/help/search`；不使用 `nextSearchAfter` 游标；`optTime` 返回毫秒数字前端 `formatLogTime` 已兼容）

## 2. 方案总览

单一开关 `framework.elastic-search.enabled`（默认 `true` 行为完全不变；`false` = 无 ES 轻量部署）。对齐项目先例 `framework.session-redis.enabled`（`JdbcMcpAccessTokenStore` / `RedisMcpAccessTokenStore` 互斥条件装配）与"部署不得隐式切换存储"的显式配置原则。

| 组件 | enabled=true（默认） | enabled=false |
|---|---|---|
| 操作日志 | `EsOptLogManagerImpl`（原 `ElkOptLogManagerImpl` 重命名，bean 名 `optLogManager` 不变，加条件注解） | `DbOptLogManagerImpl` → 新表 `F_OPERATION_LOG` |
| 调用日志 | `EsCallApiLogStore`（原 `CallApiLogDao` 重命名，实现 `CallApiLogStore` 接口，加条件注解） | `DbCallApiLogDao` → 新表 `F_CALL_API_LOG`（明细整包 JSON 单列） |
| HelpDoc 检索 | 现状 | 跳过索引维护；fullSearch 返回空（totalRows=0） |

**命名约定**：ES 实现与 DB 实现统一 `Es` / `Db` 前缀对称命名——`EsOptLogManagerImpl` / `DbOptLogManagerImpl`、`EsCallApiLogStore` / `DbCallApiLogDao`，中性接口 `CallApiLogStore` / `OperationLogWriter` 不带前缀。

### 已验证的关键设计依据

1. **centit `BaseDaoImpl.listObjectsByProperties(AsJson)` 原生支持过滤翻译**（已解压 `centit-persistence-jdbc`/`centit-database` JDK17-SNAPSHOT sources 核实，`GeneralJsonObjectDao.dealSuffixSql` / `buildFilterSqlPieces`）：
   - 后缀 `_gt/_ge/_lt/_le/_ne/_nv/_nn/_bk/_in/_ni/_lk/_nk`
   - `g{d}_` 前缀同组 OR、组间 AND
   - 无后缀时 Collection/数组 → `IN`，标量 → `=`
   - 未知属性键自动忽略；`orderBy/ORDER_BY` 排序翻译（`fetchSelfOrderSql`）；PageDesc 自动 count；结果键为 camelCase 属性名
   - → **DB 版只需预处理 filterMap，不手写 WHERE**
2. `OperationLog.optTime` 是 `Long`（毫秒）且 ORM 无 Long↔datetime 转换 → 列用 `OPT_TIME bigint`（与 ES 语义一致，零转换）
3. `CallApiLogDetails.detailLogs` 在 ES 本就是整包 JSON 字符串 → 单表 + `DETAIL_LOGS longtext` 完全等价，删除也简化为主表单删
4. PO 双注解先例：`HelpDoc` 同时 `@Table` + `@ESType`；`jakarta.persistence-api` 经 centit-database 传递可用
5. `BaseDaoImpl.setDataSource` 带 `@Resource`，主应用与 timed-task-agent 都有 `@Primary` DataSource，两侧自动装配
6. `listOptLog(topUnit, filterMap, startPos, maxRows)` 的 `startPos` 是**页码**（ES 版 `esSearch` 语义），而 `BaseDaoImpl` 的 startPos 是**行偏移** → DB 版需换算 `offset = max(pageNo-1,0)*maxRows`
7. `listOptLogsAsJson` 的 `fields` 参数 ES 版未使用 → DB 版同样忽略

## 3. 详细设计

### 3.1 条件装配（对齐 `JdbcMcpAccessTokenStore` 写法）

```java
// ES 实现（默认，保持现有行为完全不变）
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled",
        havingValue = "true", matchIfMissing = true)   // EsOptLogManagerImpl、EsCallApiLogStore

// DB 实现
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled",
        havingValue = "false")                          // DbOptLogManagerImpl、DbCallApiLogDao、OperationLogDao
```

**重命名**（Es/Db 对称命名）：
- `ElkOptLogManagerImpl` → `EsOptLogManagerImpl`：仅类名与文件名变更，`@Service("optLogManager")` bean 名保持 → `@Qualifier("optLogManager")` 注入方（两个 `ServiceBeanPostProcessor`、`TaskSchedulers` 等）零改动（已核实全仓库仅自身文件引用该类名）
- `CallApiLogDao` → `EsCallApiLogStore`：类名、文件名、bean 名（`callApiLogDao` → `esCallApiLogStore`）一并变更；唯一生产注入方 `CallApiLogManagerImpl` 按接口 `CallApiLogStore` 构造注入、无 `@Qualifier` 依赖，不受 bean 名变更影响；既有 3 个测试类同步更新（见 §4/§5）
- `enabled` 配错值 → 两个 bean 都不装配 → 启动失败（fail-fast，符合项目原则）
- `ElasticConfig` 是外部类（centit-es-client）不可加字段；`@ConditionalOnProperty` 直接读配置树，不受 `@ConfigurationProperties` 忽略未知字段影响

### 3.2 新表 DDL（deploy/sql 增量脚本 + bootstrap/createTables.sql 追加，`CREATE TABLE IF NOT EXISTS` 即幂等）

```sql
-- pN: 无 Elasticsearch 环境的日志存储替代表
-- 开关 framework.elastic-search.enabled=false 时，操作日志与 DDE API 调用日志落本库；
-- 中文全文检索降级为 LIKE，明细为整包 JSON 单列（与 ES call_api_log_details 存储形态等价）。

CREATE TABLE IF NOT EXISTS `f_operation_log` (
  `LOG_ID`         varchar(32)  NOT NULL COMMENT '日志ID',
  `LOG_LEVEL`      varchar(2)   DEFAULT NULL COMMENT '日志级别：0操作 1错误 2警告 3调试 4本机构 5本人',
  `USER_CODE`      varchar(32)  DEFAULT NULL COMMENT '操作用户',
  `UNIT_CODE`      varchar(32)  DEFAULT NULL COMMENT '操作用户所属机构',
  `TOP_UNIT`       varchar(32)  DEFAULT NULL COMMENT '所属租户',
  `CORRELATION_ID` varchar(64)  DEFAULT NULL COMMENT '请求协作号（调试跟踪）',
  `OPT_TIME`       bigint       NOT NULL COMMENT '操作时间（epoch 毫秒，与 OperationLog.optTime 一致）',
  `APPLICATION_ID` varchar(64)  DEFAULT NULL COMMENT '业务系统编号',
  `MODULE_ID`      varchar(64)  DEFAULT NULL COMMENT '业务模块编号',
  `OPT_METHOD`     varchar(32)  DEFAULT NULL COMMENT '业务操作方法 create/update/delete',
  `OPT_TAG`        varchar(500) DEFAULT NULL COMMENT '业务对象组件，复合主键用&连接',
  `LOGIN_IP`       varchar(64)  DEFAULT NULL COMMENT '登录IP',
  `OPT_CONTENT`    longtext     COMMENT '日志内容描述，可以是json',
  `NEW_VALUE`      longtext     COMMENT '更新后新值，json格式',
  `OLD_VALUE`      longtext     COMMENT '更新前旧值，json格式',
  PRIMARY KEY (`LOG_ID`),
  KEY `idx_oplog_top_time` (`TOP_UNIT`,`OPT_TIME`),
  KEY `idx_oplog_time` (`OPT_TIME`),
  KEY `idx_oplog_user` (`USER_CODE`),
  KEY `idx_oplog_correlation` (`CORRELATION_ID`),
  KEY `idx_oplog_module` (`MODULE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `f_call_api_log` (
  `LOG_ID`            varchar(32)  NOT NULL COMMENT '日志ID',
  `OPT_API_ID`        varchar(32)  DEFAULT NULL COMMENT 'API接口ID',
  `MODULE_ID`         varchar(64)  DEFAULT NULL COMMENT '模块ID',
  `APPLICATION_ID`    varchar(64)  DEFAULT NULL COMMENT '应用ID',
  `TOP_UNIT`          varchar(32)  DEFAULT NULL COMMENT '所属租户',
  `REQUEST_IP`        varchar(64)  DEFAULT NULL COMMENT '请求方地址',
  `REQUEST_PARAMS`    longtext     COMMENT '请求参数',
  `RUN_BEGIN_TIME`    datetime(3)  DEFAULT NULL COMMENT '执行开始时间（本地时间，不做UTC转换）',
  `RUN_DURING_TIME`   int          DEFAULT NULL COMMENT '执行时长（毫秒）',
  `RUN_TYPE`          varchar(16)  DEFAULT NULL COMMENT '执行方式',
  `RUNNER`            varchar(64)  DEFAULT NULL COMMENT '执行人员',
  `OTHER_MESSAGE`     longtext     COMMENT '其他提示信息（写入前截断10240）',
  `ERROR_PIECES`      int          DEFAULT NULL COMMENT '失败条数',
  `SUCCESS_PIECES`    int          DEFAULT NULL COMMENT '成功条数',
  `API_TYPE`          int          DEFAULT NULL COMMENT 'API类别：0草稿 1正式',
  `RUN_ID`            varchar(64)  DEFAULT NULL COMMENT '执行关联ID（=工作流correlationId/作业jobRunId）',
  `NODE_COUNT`        bigint       DEFAULT NULL COMMENT '引擎访问节点次数',
  `NODE_OUTCOME_COUNT` bigint      DEFAULT NULL COMMENT '产生结构化结果的节点次数',
  `NODE_SUCCESS_PIECES` bigint     DEFAULT NULL COMMENT '节点报告的成功数据条数',
  `NODE_ERROR_PIECES` bigint       DEFAULT NULL COMMENT '节点报告的失败数据条数',
  `NODE_SUCCESS_COUNT` bigint      DEFAULT NULL COMMENT '节点成功执行次数',
  `NODE_ERROR_COUNT`  bigint       DEFAULT NULL COMMENT '节点失败执行次数',
  `NODE_WARNING_COUNT` bigint      DEFAULT NULL COMMENT '节点警告次数',
  `WARNING_PIECES`    bigint       DEFAULT NULL COMMENT '节点报告的警告数据条数',
  `CANCELLED`         char(1)      DEFAULT 'F' COMMENT '是否取消（ORM 布尔惯例 T/F）',
  `DEADLINE_EXCEEDED` char(1)      DEFAULT 'F' COMMENT '是否超过截止时间（T/F）',
  `LIMIT_EXCEEDED`    char(1)      DEFAULT 'F' COMMENT '是否超过执行限额（T/F）',
  `DETAIL_LOGS`       longtext     COMMENT '执行明细JSON数组（CallApiLogDetail列表，超100条保留前90+后10）',
  PRIMARY KEY (`LOG_ID`),
  KEY `idx_apilog_top_time` (`TOP_UNIT`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_app_time` (`APPLICATION_ID`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_api_time` (`OPT_API_ID`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_run_id`   (`RUN_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

> H2 实证结论（2026-10-16，H2 2.3.232 MODE=MySQL）：`datetime(3)`/`longtext`/`bigint`/`ENGINE=InnoDB` 尾部/反引号均支持；三点偏差已在实现中处理——
> ① `DATE_FORMAT` 不支持 → 统计 SQL 按 `getDBtype()` 分支，H2 走 `FORMATDATETIME`（桶键串与 ES keyAsString 同格式）；
> ② PreparedStatement 字符串参数不做列类型隐式转换（`TS >= '2026-10-05 09:00:00'` 静默失配）→ 过滤值统一规整为 Date/Number；
> ③ centit ORM 把 Boolean 序列化为 `'T'/'F'` 字符串，写 `tinyint(1)` 列 H2 报 Data conversion error（MySQL 静默转 0 丢真更糟）→ 布尔列用 `char(1) DEFAULT 'F'`（平台 ORM 惯例）。

### 3.3 调用日志：接口化 + DbCallApiLogDao

**接口 `CallApiLogStore`**（`dde/dao`，签名 = 现 `CallApiLogDao` 的 11 个公有方法）：

```java
public interface CallApiLogStore {
    void saveLogs(List<CallApiLog> callApiLogs);
    void saveLogDetails(List<CallApiLog> callApiLogs);
    CallApiLog getLog(String logId);
    List<CallApiLogDetail> listLogDetails(String logId);
    CallApiLog getLogWithDetail(String logId);
    void deleteLogById(String logId);
    List<Map<String, Object>> listLogsByProperties(Map<String, Object> param, PageDesc pageDesc);
    JSONArray statApiCallSum(String statType, String typeId, Date startDate, Date endDate);
    JSONArray statCallSumByOs(String applicationId, Date startDate, Date endDate);
    JSONArray statTopTask(String applicationId, String countType, int topSize, Date startDate, Date endDate);
    JSONObject statApiEfficiency(String optApiId, Date startDate, Date endDate);
}
```

- 现 `CallApiLogDao` **重命名为 `EsCallApiLogStore`**（git mv 保留历史），`implements CallApiLogStore` + true 条件注解，bean 名改为 `esCallApiLogStore`
- `CallApiLogManagerImpl` 的字段/构造器/静态字段 `backgroundTaskLogDao` 类型改为 `CallApiLogStore`

**`DbCallApiLogDao`**（`extends BaseDaoImpl<CallApiLog,String>`，false 条件）：

| 方法 | 实现 |
|---|---|
| `saveLogs` | 移植 otherMessage>10240 截断 → 逐条 `saveNewObject`（写入本就每 5s ≤30 条批量） |
| `saveLogDetails` | 移植 createLogDetails 的截断逻辑 → `doExecuteSql("update f_call_api_log set DETAIL_LOGS=? where LOG_ID=?")`。注意 ES 版实际保留 90+分隔行+10=**101 条**（注释写 100，off-by-one），DB 版原样保留同构 |
| `getLog/getLogWithDetail/listLogDetails` | `getObjectById` + `DETAIL_LOGS` 反查 `JSONArray.parseArray(text, CallApiLogDetail.class)` |
| `deleteLogById` | `deleteObjectById`（单表，主表明细一并删，比 ES 双索引更简单） |
| `listLogsByProperties` | 预处理（见下）→ `listObjectsByPropertiesAsJson(processed, pageDesc)` |

`listLogsByProperties` 预处理五步：

1. `pageNo<1` 抛 `dde.611.page_no_positive`（同 ES 版）；深分页窗口校验保留（`framework.elastic-search.max-result-window` 同键）
2. 剥离保留键 `pageNo/pageSize/orderBy/ORDER_BY/sort/order`（orderBy 暂存）与 `query`（全文词暂存）；**不做 convertLocalToUTC**（直接存本地时间）。
   排序键归一为框架的 `ORDER_BY`：centit 排序翻译（`fetchSelfOrderSql`）只认 `ORDER_BY` 键，ES 版惯用的 `orderBy` 键在 `listObjectsByProperties` 链路不生效（框架取值未赋值的缺陷），且未知排序字段会抛 `ObjectException` 而非忽略
3. 值规整（H2 参数绑定严格）：`runBeginTime*` → Date、数值键 → Integer/Long
4. `query` 非空 → `g0_requestParams_lk + g0_otherMessage_lk` 同值 OR（`%`+转义 LIKE：`'`→`''`，转义 `%`/`_`）
5. 缺省排序 `runBeginTime desc, logId desc`

**统计 4 方法**（原生 SQL，`DatabaseOptUtils.listObjectsBySqlAsJson`）：

```sql
-- statApiCallSum（≥5天按天，否则按小时；桶键串与 ES keyAsString 同格式）
-- 时间桶函数按方言分支：MySQL=DATE_FORMAT(RUN_BEGIN_TIME,'%Y-%m-%d')；H2=FORMATDATETIME(RUN_BEGIN_TIME,'yyyy-MM-dd')
SELECT {bucket} AS runBeginTime,
       CAST(SUM(error_pieces) AS DOUBLE) AS errorPieces,
       CAST(SUM(success_pieces) AS DOUBLE) AS successPieces
  FROM f_call_api_log
 WHERE {typeCol} = ? AND run_begin_time >= ? AND run_begin_time <= ?
 GROUP BY {bucket} ORDER BY MIN(run_begin_time);
 -- typeCol 按 statType 映射：topUnit→top_unit / application→application_id / module→module_id / 其它→opt_api_id

-- statCallSumByOs（按天计数）
SELECT DATE_FORMAT(run_begin_time, '%Y-%m-%d') AS runBeginTime, COUNT(*) AS callSum ... GROUP BY 1 ORDER BY MIN(run_begin_time);

-- statTopTask（failed 加 AND error_pieces > 0）
SELECT opt_api_id AS optApiId, COUNT(*) AS callSum FROM f_call_api_log
 WHERE application_id=? AND run_begin_time BETWEEN ? AND ? [AND error_pieces>0]
 GROUP BY opt_api_id ORDER BY COUNT(*) DESC LIMIT {topSize};

-- statApiEfficiency（totalCount 只统计 run_during_time 非空，对齐 ES 语义）
SELECT COUNT(run_during_time) AS totalCount, AVG(run_during_time) AS avgResponseTime,
       SUM(success_pieces) AS successPieces, SUM(error_pieces) AS errorPieces ...
-- successRate = successPieces/(successPieces+errorPieces)，结果统一 put 成 double
```

> **两个实现坑**：① centit `JdbcTemplateUtils` 对原生 SQL 结果集的列标签统一**小写化**（`as runBeginTime` 读出来是 `runbegintime`，加引号别名也无效）→ DAO 层 `withCamelKeys` 按 ES 契约键重映射（ORM 路径 `listObjectsByPropertiesAsJson` 不受影响，键为 camelCase 属性名）；② `DatetimeOpt.convertStringToDate(String)` 单参版会**丢弃时间部分**（"2026-10-05 09:30:00" 解析成零点）→ 时间值解析一律用 `castObjectToDate`。

### 3.4 操作日志：DbOptLogManagerImpl

**filterMap→SQL 翻译规则**（预处理后走 `OperationLogDao`（`extends BaseDaoImpl<OperationLog,String>`））：

| filterMap 键 | ES 行为 | DB 翻译 |
|---|---|---|
| `field` / `field_gt/_ge/_lt/_le`（12 白名单字段：optTime/topUnit/optTag/userCode/unitCode/optMethod/applicationId/moduleId/logLevel/loginIp/correlationId/logId） | term / range | 框架原生（= / > / >= / < / <=） |
| `field_lk` | wildcard 自动加 `*`（包含匹配） | `LIKE '%v%'` |
| `optTime*` | `DatetimeOpt.castObjectToDate(v).getTime()` 毫秒比较 | 同样转 Long 毫秒，bigint 数值比较 |
| `keyWord` / `optContent` / `newValue` / `oldValue` | multiMatch 三字段 OR | `g0_optContent_lk + g0_newValue_lk + g0_oldValue_lk` 同值 OR；多个文本键并存用独立组号 g0_/g1_/g2_ |
| `searchAfter` / `nextSearchAfter` / `pageNo` / `pageSize` | search_after 游标 | 剔除、忽略；不写回游标（controller 兼容空值） |
| 多值（数组/Collection） | ES 版 `_in` 实为缺陷 | 框架默认分支 → `IN (...)`（比 ES 版更正确） |
| 排序 | mapSortBuilder | 缺省 `optTime desc, logId asc`；有 orderBy 则追加 `, logId asc` 稳定排序 |

方法实现：

- `listOptLog`：`startPos` 是页码 → 换算 `offset = max(pageNo-1,0)*maxRows` 后调 DAO
- `save` / `save(List)`：logId 补 UUID32（对齐 ES）→ `saveNewObject`；批量逐条（单条失败 catch 记日志继续，优于整批丢弃；ES 版整批抛出由 `OperationLogCenter` 定时器 catch，行为等价隔离）
- `listOptLogsAsJson`：`listObjectsByPropertiesAsJson` + 逐条 `CodeRepositoryUtil.getValue` 补 userName/unitName（照抄 ES 版）；`fields` 忽略
- `countOptLog`：`PageDesc(1,1)` 取 totalRows（try/catch 返 0，对齐 ES）
- `deleteOptLogById` / `deleteMany`：`deleteObjectById`，0 行不抛异常（幂等删除；ES 版抛错因网络失败不可区分，DB 版无需）
- `deleteByTime`：`DELETE WHERE top_unit=? AND opt_time<=DatetimeOpt.smartPraseDate(beginDate).getTime()`

### 3.5 HelpDoc 关闭全文检索

`HelpDocManagerImpl` 加：

```java
@Value("${framework.elastic-search.enabled:true}")
private boolean elasticEnabled;
```

- 5 处写路径（create/update/updateContent/delete/move）：`if (elasticEnabled)` 才调 `fetchIndexer()`
- `fullSearch`：关闭时 `pageDesc.setTotalRows(0); return List.of();`
- `fullSearchHelp4Ai`：返回空列表（无生产调用方，AI 预留接口）
- `/pm/help/search` 匿名端点保留、返回空页（前端已核实不调用）

### 3.6 配置变更

| 文件 | 变更 |
|---|---|
| `locode-background-apis/.../application.yaml` | `framework.elastic-search` 块加 `enabled: true` + 注释（false=日志落库+检索关闭，需先执行 p13 脚本） |
| `locode-background-apis/.../application-local-h2.yaml` | 加 `framework.elastic-search.enabled: false`（本地 H2 无 ES，配 PS 脚本自动建表即得可用日志） |
| `locode-timed-task-agent/.../application.yaml` | 同主应用加开关+注释（**agent 独立 JVM，必须同步设置**，否则主库/ES 双写混乱） |

## 4. 实施文件清单

### 新增

| 文件 | 职责 |
|---|---|
| `locode-platform-core/.../dde/dao/CallApiLogStore.java` | 调用日志存储接口 |
| `locode-platform-core/.../dde/dao/DbCallApiLogDao.java` | MySQL 实现 |
| `locode-platform-core/.../foundation/dao/OperationLogDao.java` | `BaseDaoImpl<OperationLog,String>` |
| `locode-platform-core/.../foundation/service/impl/DbOptLogManagerImpl.java` | 操作日志 DB 版 `OperationLogWriter` |
| `locode-background-apis/deploy/sql/p13_create_log_tables.sql` | 幂等增量 DDL |
| `locode-platform-core/src/test/.../foundation/dao/DbOperationLogDaoH2Test.java` | H2 单测 |
| `locode-platform-core/src/test/.../dde/dao/DbCallApiLogDaoH2Test.java` | H2 单测（含统计） |

### 修改

| 文件 | 修改 |
|---|---|
| `locode-platform-adaptor/.../framework/logbook/OperationLog.java` | 加 `@Table(name="f_operation_log")`、`logId @Id`、各字段 `@Column` |
| `locode-platform-adaptor/.../dde/po/CallApiLog.java` | 加 `@Table(name="f_call_api_log")`、`logId @Id`、`@Column`；`detailLogs`/`stepNo` **仅加 `@Transient`**（不动 `@JSONField`/`@ESField`，避免影响 ES 序列化） |
| `locode-platform-core/.../dde/dao/CallApiLogDao.java` | **重命名为 `EsCallApiLogStore.java`**（git mv 保留历史）：`implements CallApiLogStore` + true 条件注解，bean 名 → `esCallApiLogStore` |
| `locode-platform-core/.../dde/service/impl/CallApiLogManagerImpl.java` | 注入类型改 `CallApiLogStore`（含静态字段） |
| `locode-platform-core/.../foundation/service/impl/ElkOptLogManagerImpl.java` | **重命名为 `EsOptLogManagerImpl.java`**（git mv 保留历史）：bean 名 `optLogManager` 不变，加 true 条件注解 |
| `locode-platform-core/.../pm/service/impl/HelpDocManagerImpl.java` | 加开关 + 写路径/检索跳过 |
| `locode-background-apis/.../db/bootstrap/createTables.sql` | 追加两张表 |
| 三个 `application.yaml` | 见 §3.6 |
| `locode-platform-core/src/test/.../dde/dao/CallApiLogEfficiencyTest.java` | `new CallApiLogDao(...)` → `new EsCallApiLogStore(...)`（ES 版回归测试） |
| `locode-platform-core/src/test/.../dde/dao/CallApiLogDateDecodingTest.java` | 同上 |
| `locode-platform-core/src/test/.../dde/service/CallApiLogDropBoundaryContractTest.java` | `mock(CallApiLogDao.class)` → `mock(CallApiLogStore.class)` |

**不改**：`OperationLogWriter` 接口、`OptLogController`、`CallApiLogController`、`CallApiLogManager` 接口、`OperationLogCenter`、两个 `ServiceBeanPostProcessor`、`TaskSchedulers`（均按接口/`@Qualifier` 注入，实现互换透明）。

## 5. 测试与验证

1. **单测**（H2 mem `MODE=MySQL` + 执行真实 DDL + `new Dao(); setDataSource()`，参照 `MetadataLayersH2Test` 模式）：**已实施，11/11 全绿**
   - `DbOperationLogDaoH2Test`（5 测试）：save 单/批（重复主键隔离）、eq/optTime 毫秒区间/_lk 包含匹配/数组 IN/白名单外键忽略/租户隔离/页码语义、keyWord 三列 OR、listAsJson 分页 totalRows+userName 补齐+游标不写回+窗口校验、deleteByIdsAndByTime
   - `DbCallApiLogDaoH2Test`（6 测试）：saveAndFetch（毫秒/布尔/10240 截断）、明细>100 截断（101 条 off-by-one 同构）、listFilters（eq/区间/query LIKE/orderBy 归一/数值规整/控制键忽略/分页校验）、deleteRemoves、statQueries（天/小时桶、failed、efficiency null 不计）、runBeginTime 毫秒经 Timestamp 绑定
   - 既有测试：`CallApiLogEfficiencyTest`/`CallApiLogDateDecodingTest`（ES 版）改 `new EsCallApiLogStore(...)`；`CallApiLogDropBoundaryContractTest` 改 `mock(CallApiLogStore.class)`
2. **编译**：`mvn clean compile`（JDK17）；`mvn test -pl locode-platform-core -DskipTests=false`
3. **冒烟**：`application-local-h2.yaml` 设 enabled:false + `start-local-h2.ps1`（自动建新表）→ `/sys/log` 列表、`/dde/log` 列表/明细/统计端点、HelpDoc CRUD 与 `/pm/help/search` 返回空
4. **ES 路径回归**：默认配置（不设 enabled）编译 + 既有测试全绿即行为不变

## 6. 风险与注意事项

- **agent 双写**：timed-task-agent 独立 JVM 经 `@ComponentScan("net.locode.platform")` 装配同一条链路，其 yaml 必须同步 `enabled:false`；两 JVM 共写同表，logId 均为 UUID 无冲突
- **H2 兼容**：`datetime(3)`/`tinyint(1)`/`DATE_FORMAT` 在 H2 MODE=MySQL 实证（测试首断言）；H2 LIKE 大小写敏感 vs MySQL ci 排序规则——中文检索无影响，英文关键词行为略有差异，可接受
- **时区**：`run_begin_time` 存本地时间（JDBC serverTimezone 与 JVM 一致，与现有业务表同前提）；统计 `DATE_FORMAT` 作用在本地时间列，与 ES `timeZone(ZoneId.systemDefault())` 聚合口径一致；`opt_time` bigint 天然无时区问题
- **容量与运维**：小项目量级 LIKE 足够；无分区/归档；操作日志有 `deleteByTime` 清理端点（`DELETE /sys/log/delete/{beginDate}`），调用日志暂无清理端点（与 ES 版一致，可后续补）
- **不迁移**：ES 历史数据不迁移，DB 版从零开始
- **i18n**：错误消息复用现有键（`dde.611.page_no_positive`、`error.500.query_log_failed` 等），不新增硬编码文案
- **ES 版与 DB 版行为差异**（有意为之，均小且已核对前端兼容）：DB 版结果无 `_score/_id/highlight` 键；`optTime` 为毫秒数字而非 ISO 串；`runBeginTime` 为 Timestamp→fastjson2 序列化 `"yyyy-MM-dd HH:mm:ss"`；无 `nextSearchAfter`；多值过滤真正走 IN
