package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * DbCallApiLogDao 的 H2（MODE=MySQL）单测：同时实证 datetime(3)/tinyint(1)/longtext
 * 与 H2 分支的时间桶 SQL（FORMATDATETIME）在真实 DDL 上的行为。
 */
class DbCallApiLogDaoH2Test {

    SingleConnectionDataSource dataSource;
    DbCallApiLogDao dao;

    @BeforeEach
    void setup() {
        dataSource = new SingleConnectionDataSource(
            "jdbc:h2:mem:call_api_log_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("""
            CREATE TABLE `f_call_api_log` (
              `LOG_ID`            varchar(32)  NOT NULL COMMENT '日志ID',
              `OPT_API_ID`        varchar(32)  DEFAULT NULL,
              `MODULE_ID`         varchar(64)  DEFAULT NULL,
              `APPLICATION_ID`    varchar(64)  DEFAULT NULL,
              `TOP_UNIT`          varchar(32)  DEFAULT NULL,
              `REQUEST_IP`        varchar(64)  DEFAULT NULL,
              `REQUEST_PARAMS`    longtext,
              `RUN_BEGIN_TIME`    datetime(3)  DEFAULT NULL,
              `RUN_DURING_TIME`   int          DEFAULT NULL,
              `RUN_TYPE`          varchar(16)  DEFAULT NULL,
              `RUNNER`            varchar(64)  DEFAULT NULL,
              `OTHER_MESSAGE`     longtext,
              `ERROR_PIECES`      int          DEFAULT NULL,
              `SUCCESS_PIECES`    int          DEFAULT NULL,
              `API_TYPE`          int          DEFAULT NULL,
              `RUN_ID`            varchar(64)  DEFAULT NULL,
              `NODE_COUNT`        bigint       DEFAULT NULL,
              `NODE_OUTCOME_COUNT` bigint      DEFAULT NULL,
              `NODE_SUCCESS_PIECES` bigint     DEFAULT NULL,
              `NODE_ERROR_PIECES` bigint       DEFAULT NULL,
              `NODE_SUCCESS_COUNT` bigint      DEFAULT NULL,
              `NODE_ERROR_COUNT`  bigint       DEFAULT NULL,
              `NODE_WARNING_COUNT` bigint      DEFAULT NULL,
              `WARNING_PIECES`    bigint       DEFAULT NULL,
              `CANCELLED`         char(1)      DEFAULT 'F',
              `DEADLINE_EXCEEDED` char(1)      DEFAULT 'F',
              `LIMIT_EXCEEDED`    char(1)      DEFAULT 'F',
              `DETAIL_LOGS`       longtext,
              PRIMARY KEY (`LOG_ID`),
              KEY `idx_apilog_top_time` (`TOP_UNIT`,`RUN_BEGIN_TIME`),
              KEY `idx_apilog_app_time` (`APPLICATION_ID`,`RUN_BEGIN_TIME`),
              KEY `idx_apilog_api_time` (`OPT_API_ID`,`RUN_BEGIN_TIME`),
              KEY `idx_apilog_run_id`   (`RUN_ID`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci""");
        dao = new DbCallApiLogDao();
        dao.setDataSource(dataSource);
    }

    @AfterEach
    void close() {
        dataSource.destroy();
    }

    private CallApiLog newLog(String logId, String applicationId, Date runBeginTime) {
        CallApiLog log = new CallApiLog();
        log.setLogId(logId);
        log.setOptApiId("api-" + logId);
        log.setApplicationId(applicationId);
        log.setTopUnit("T001");
        log.setRequestIp("127.0.0.1");
        log.setRequestParams("{\"a\":1}");
        log.setRunBeginTime(runBeginTime);
        log.setRunDuringTime(120);
        log.setRunType("debug");
        log.setRunner("u01");
        log.setErrorPieces(1);
        log.setSuccessPieces(3);
        log.setApiType(1);
        log.setRunId("run-" + logId);
        log.setNodeCount(5L);
        log.setNodeWarningCount(2L);
        log.setCancelled(true);
        return log;
    }

    @Test
    void saveAndFetchKeepsMillisecondTimeAndFlagsAndTruncatesMessage() {
        CallApiLog log = newLog("log-1", "app-1",
            DatetimeOpt.convertStringToDate("2026-10-05 09:31:17.123", "yyyy-MM-dd HH:mm:ss.SSS"));
        log.setOtherMessage("x".repeat(11000));

        dao.saveLogs(List.of(log));

        Assertions.assertEquals(10240, log.getOtherMessage().length());
        CallApiLog saved = Assertions.assertDoesNotThrow(() -> dao.getLog("log-1"));
        Assertions.assertEquals(log.getRunBeginTime().getTime(), saved.getRunBeginTime().getTime());
        Assertions.assertTrue(saved.getCancelled());
        Assertions.assertEquals(5L, saved.getNodeCount());
        Assertions.assertEquals(1, saved.getErrorPieces());

        // longtext 列按实际长度读回
        Object stored = new JdbcTemplate(dataSource).queryForObject(
            "select char_length(OTHER_MESSAGE) from f_call_api_log where LOG_ID = ?", Integer.class, "log-1");
        Assertions.assertEquals(10240, stored);
    }

    @Test
    void detailLogsOverHundredAreTruncatedWithSeparateLine() {
        CallApiLog log = newLog("log-2", "app-1", new Date());
        List<CallApiLogDetail> details = new ArrayList<>();
        for (int i = 1; i <= 105; i++) {
            CallApiLogDetail detail = new CallApiLogDetail();
            detail.setStepNo(i);
            detail.setOptNodeId("node-" + i);
            detail.setLogInfo("step " + i);
            detail.setRunBeginTime(new Date());
            detail.setRunEndTime(new Date());
            details.add(detail);
        }
        log.setDetailLogs(details);

        dao.saveLogs(List.of(log));
        dao.saveLogDetails(List.of(log));

        List<CallApiLogDetail> stored = dao.listLogDetails("log-2");
        // ES 版忠实移植：前90 + 分隔行 + 后10 = 101 条（原实现 off-by-one，保留同构）
        Assertions.assertEquals(101, stored.size());
        Assertions.assertEquals(1, stored.get(0).getStepNo());
        Assertions.assertEquals("node-90", stored.get(89).getOptNodeId());
        Assertions.assertEquals("separate line", stored.get(90).getOptNodeId());
        Assertions.assertEquals(91, stored.get(90).getStepNo());
        Assertions.assertEquals("node-96", stored.get(91).getOptNodeId());
        Assertions.assertEquals(105, stored.get(100).getStepNo());
        // 主记录与明细一体读取；无明细日志返回 null 明细
        Assertions.assertEquals(101, dao.getLogWithDetail("log-2").getDetailLogs().size());
        Assertions.assertNull(dao.listLogDetails("missing"));
    }

    @Test
    void listFiltersByPropertiesWithRangeAndFullTextAndOrdering() {
        dao.saveLogs(List.of(
            newLog("log-a", "app-1", DatetimeOpt.castObjectToDate("2026-10-05 08:00:00")),
            newLog("log-b", "app-1", DatetimeOpt.castObjectToDate("2026-10-05 09:30:00")),
            newLog("log-c", "app-2", DatetimeOpt.castObjectToDate("2026-10-05 10:00:00"))));

        // eq + 字符串日期区间（等价 ES 版 convertLocalToUTC 入参形态）
        PageDesc pageDesc = new PageDesc(1, 10);
        List<Map<String, Object>> rows = dao.listLogsByProperties(new java.util.HashMap<>(Map.of(
            "applicationId", "app-1",
            "runBeginTime_ge", "2026-10-05 09:00:00",
            "runBeginTime_le", "2026-10-05 10:00:00")), pageDesc);
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals("log-b", rows.get(0).get("logId"));
        Assertions.assertEquals(1, pageDesc.getTotalRows());

        // query 全文词 → requestParams/otherMessage OR LIKE（ES 版 query=true 的两个 text 字段）
        rows = dao.listLogsByProperties(new java.util.HashMap<>(Map.of(
            "query", "a")), new PageDesc(1, 10));
        Assertions.assertEquals(3, rows.size());

        // orderBy 键（ESSearcher.SELF_ORDER_BY2 形态）归一为框架排序，缺省倒序
        rows = dao.listLogsByProperties(new java.util.HashMap<>(Map.of(
            "applicationId", "app-1",
            "orderBy", "runBeginTime desc")), new PageDesc(1, 10));
        Assertions.assertEquals("log-b", rows.get(0).get("logId"));

        // 数值区间字符串规整后按数值比较
        rows = dao.listLogsByProperties(new java.util.HashMap<>(Map.of(
            "runDuringTime_ge", "100")), new PageDesc(1, 10));
        Assertions.assertEquals(3, rows.size());

        // 控制键与未知属性键被忽略，不参与过滤
        rows = dao.listLogsByProperties(new java.util.HashMap<>(Map.of(
            "pageNo", 1, "pageSize", 10, "unknownField", "zzz")), new PageDesc(1, 10));
        Assertions.assertEquals(3, rows.size());

        Assertions.assertThrows(ObjectException.class,
            () -> dao.listLogsByProperties(new java.util.HashMap<>(), new PageDesc(0, 10)));
        Assertions.assertThrows(ObjectException.class,
            () -> dao.listLogsByProperties(new java.util.HashMap<>(), new PageDesc(1001, 10)));
    }

    @Test
    void deleteRemovesRowAndDetails() {
        CallApiLog log = newLog("log-del", "app-1", new Date());
        log.setDetailLogs(List.of(new CallApiLogDetail()));
        dao.saveLogs(List.of(log));
        dao.saveLogDetails(List.of(log));
        Assertions.assertNotNull(dao.getLog("log-del"));

        dao.deleteLogById("log-del");

        Assertions.assertNull(dao.getLog("log-del"));
        Assertions.assertNull(dao.listLogDetails("log-del"));
    }

    @Test
    void statQueriesAggregateBucketsAndRankings() {
        Date day1 = DatetimeOpt.castObjectToDate("2026-10-01 09:10:00");
        Date day2 = DatetimeOpt.castObjectToDate("2026-10-02 10:20:00");
        CallApiLog failed = newLog("log-f", "app-1", day1);
        failed.setOptApiId("api-failed");
        failed.setErrorPieces(3);
        failed.setSuccessPieces(1);
        failed.setRunDuringTime(null);
        CallApiLog ok = newLog("log-ok", "app-1", day2);
        ok.setOptApiId("api-ok");
        ok.setErrorPieces(0);
        ok.setSuccessPieces(4);
        dao.saveLogs(List.of(failed, ok));

        // ≥5 天按天聚合（桶键与 ES keyAsString 同串格式）
        JSONArray byDay = dao.statApiCallSum("optApi", "api-failed",
            DatetimeOpt.castObjectToDate("2026-09-28 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-08 00:00:00"));
        Assertions.assertEquals(1, byDay.size());
        Assertions.assertEquals("2026-10-01", byDay.getJSONObject(0).getString("runBeginTime"));
        Assertions.assertEquals(3.0, byDay.getJSONObject(0).getDoubleValue("errorPieces"));

        // <5 天按小时聚合
        JSONArray byHour = dao.statApiCallSum("application", "app-1",
            DatetimeOpt.castObjectToDate("2026-10-01 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-02 23:00:00"));
        Assertions.assertEquals(2, byHour.size());
        Assertions.assertEquals("2026-10-01 09:00:00", byHour.getJSONObject(0).getString("runBeginTime"));
        Assertions.assertEquals("2026-10-02 10:00:00", byHour.getJSONObject(1).getString("runBeginTime"));

        JSONArray daily = dao.statCallSumByOs("app-1",
            DatetimeOpt.castObjectToDate("2026-10-01 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-05 00:00:00"));
        Assertions.assertEquals(2, daily.size());
        Assertions.assertEquals(1, daily.getJSONObject(0).getIntValue("callSum"));

        // failed 只统计 errorPieces>0 的接口
        JSONArray topFailed = dao.statTopTask("app-1", "failed", 10,
            DatetimeOpt.castObjectToDate("2026-10-01 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-05 00:00:00"));
        Assertions.assertEquals(1, topFailed.size());
        Assertions.assertEquals("api-failed", topFailed.getJSONObject(0).getString("optApiId"));

        // runDuringTime 为 null 的记录不计入 totalCount，对齐 ES 语义
        var efficiency = dao.statApiEfficiency("api-failed",
            DatetimeOpt.castObjectToDate("2026-10-01 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-05 00:00:00"));
        Assertions.assertEquals(0, efficiency.getIntValue("totalCount"));
        Assertions.assertEquals(0.25, efficiency.getDoubleValue("successRate"));

        var efficiencyOk = dao.statApiEfficiency("api-ok",
            DatetimeOpt.castObjectToDate("2026-10-01 00:00:00"), DatetimeOpt.castObjectToDate("2026-10-05 00:00:00"));
        Assertions.assertEquals(1, efficiencyOk.getIntValue("totalCount"));
        Assertions.assertEquals(120.0, efficiencyOk.getDoubleValue("avgResponseTime"));
        Assertions.assertEquals(1.0, efficiencyOk.getDoubleValue("successRate"));
    }

    @Test
    void runBeginTimeRoundsThroughTimestampBinding() {
        // ORM 写入路径：Date 参数经 Timestamp 绑定，datetime(3) 保留毫秒
        CallApiLog log = newLog("log-ts", "app-1", new Timestamp(1791165077923L));
        dao.saveLogs(List.of(log));
        Assertions.assertEquals(1791165077923L, dao.getLog("log-ts").getRunBeginTime().getTime());
    }
}
