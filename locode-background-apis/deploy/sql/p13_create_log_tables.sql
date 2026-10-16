-- p13: 无 Elasticsearch 环境的日志存储替代表
-- 用途：framework.elastic-search.enabled=false 时，操作日志与 DDE API 调用日志落本库；
--       中文全文检索降级为 LIKE，明细为整包 JSON 单列（与 ES call_api_log_details 存储形态等价）。
-- 方案：document/operations/process/db-opt-log.md；默认（enabled=true）不建表不影响现有部署。

-- 1. 操作日志表（OperationLog，原仅存 ES 索引 operation_logs）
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

-- 2. API 调用日志表（CallApiLog，原仅存 ES 索引 call_api_logs；明细整包 JSON 存 DETAIL_LOGS）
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
  `CANCELLED`         char(1)      DEFAULT 'F' COMMENT '是否取消（ORM 布尔惯例 T/F，tinyint 会写入失败）',
  `DEADLINE_EXCEEDED` char(1)      DEFAULT 'F' COMMENT '是否超过截止时间（T/F）',
  `LIMIT_EXCEEDED`    char(1)      DEFAULT 'F' COMMENT '是否超过执行限额（T/F）',
  `DETAIL_LOGS`       longtext     COMMENT '执行明细JSON数组（CallApiLogDetail列表，超100条保留前90+后10）',
  PRIMARY KEY (`LOG_ID`),
  KEY `idx_apilog_top_time` (`TOP_UNIT`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_app_time` (`APPLICATION_ID`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_api_time` (`OPT_API_ID`,`RUN_BEGIN_TIME`),
  KEY `idx_apilog_run_id`   (`RUN_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
