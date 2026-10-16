package net.locode.platform.foundation.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.service.impl.DbOptLogManagerImpl;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.system.service.CachedDataSupplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * DbOptLogManagerImpl + OperationLogDao 的 H2（MODE=MySQL）单测：
 * 验证 filterMap→参数驱动 SQL 的翻译（白名单/后缀/optTime 毫秒/文本三字段 OR）与 ES 版语义对齐。
 */
class DbOperationLogDaoH2Test {

    SingleConnectionDataSource dataSource;
    OperationLogDao dao;
    DbOptLogManagerImpl manager;
    private CachedDataSupplier originalSupplier;

    @BeforeEach
    void setup() {
        // listOptLogsAsJson 逐行补 userName/unitName 走数据字典缓存，空 supplier 会让 loader NPE；
        // 注入返回空集合的 supplier，结束后恢复原值避免污染同 JVM 的其它测试。
        originalSupplier = CodeRepositoryCache.cachedDataSupplier;
        CodeRepositoryCache.setCachedDataSupplier(Mockito.mock(CachedDataSupplier.class,
            Mockito.withSettings().defaultAnswer(invocation -> new ArrayList<>())));
        dataSource = new SingleConnectionDataSource(
            "jdbc:h2:mem:operation_log_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
        new org.springframework.jdbc.core.JdbcTemplate(dataSource).execute("""
            CREATE TABLE `f_operation_log` (
              `LOG_ID`         varchar(32)  NOT NULL COMMENT '日志ID',
              `LOG_LEVEL`      varchar(2)   DEFAULT NULL,
              `USER_CODE`      varchar(32)  DEFAULT NULL,
              `UNIT_CODE`      varchar(32)  DEFAULT NULL,
              `TOP_UNIT`       varchar(32)  DEFAULT NULL,
              `CORRELATION_ID` varchar(64)  DEFAULT NULL,
              `OPT_TIME`       bigint       NOT NULL COMMENT '操作时间（epoch 毫秒）',
              `APPLICATION_ID` varchar(64)  DEFAULT NULL,
              `MODULE_ID`      varchar(64)  DEFAULT NULL,
              `OPT_METHOD`     varchar(32)  DEFAULT NULL,
              `OPT_TAG`        varchar(500) DEFAULT NULL,
              `LOGIN_IP`       varchar(64)  DEFAULT NULL,
              `OPT_CONTENT`    longtext,
              `NEW_VALUE`      longtext,
              `OLD_VALUE`      longtext,
              PRIMARY KEY (`LOG_ID`),
              KEY `idx_oplog_top_time` (`TOP_UNIT`,`OPT_TIME`),
              KEY `idx_oplog_time` (`OPT_TIME`),
              KEY `idx_oplog_user` (`USER_CODE`),
              KEY `idx_oplog_correlation` (`CORRELATION_ID`),
              KEY `idx_oplog_module` (`MODULE_ID`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci""");
        dao = new OperationLogDao();
        dao.setDataSource(dataSource);
        manager = new DbOptLogManagerImpl();
        ReflectionTestUtils.setField(manager, "operationLogDao", dao);
    }

    @AfterEach
    void close() {
        CodeRepositoryCache.setCachedDataSupplier(originalSupplier);
        dataSource.destroy();
    }

    private OperationLog newLog(String userCode, String optContent, String oldValue, long optTime) {
        return OperationLog.create()
            .user(userCode)
            .unit("U001")
            .topUnit("T001")
            .time(new Date(optTime))
            .method("create")
            .module("workflow")
            .content(optContent)
            .tag("obj-1")
            .loginIp("192.168.1.1");
    }

    @Test
    void saveAssignsIdAndReadsBackThroughManager() {
        OperationLog log = newLog("u01", "创建流程", null, 1791165077000L);
        manager.save(log);
        Assertions.assertEquals(32, log.getLogId().length());

        OperationLog saved = manager.getOptLogById(log.getLogId());
        Assertions.assertEquals("u01", saved.getUserCode());
        Assertions.assertEquals(1791165077000L, saved.getOptTime());
        Assertions.assertEquals("workflow", saved.getModuleId());

        // 批量保存逐条隔离：第一条已有重复主键也不影响第二条落库
        OperationLog dup = newLog("u01", "dup", null, 1791165077000L);
        dup.setLogId(log.getLogId());
        OperationLog fresh = newLog("u02", "ok", null, 1791165078000L);
        manager.save(List.of(dup, fresh));
        Assertions.assertNotNull(manager.getOptLogById(fresh.getLogId()));
    }

    @Test
    void listTranslatesFilterKeysLikeEsBuildQueryPiece() {
        manager.save(List.of(
            newLog("u01", "创建流程实例", null, 1791000000000L),
            newLog("u02", "审批通过", "{\"state\":\"R\"}", 1792000000000L),
            newLog("u03", "驳回", null, 1793000000000L)));

        // eq
        List<OperationLog> rows = manager.listOptLog("T001", mapOf("userCode", "u02"), 1, 10);
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals("审批通过", rows.get(0).getOptContent());

        // optTime 字符串区间 → 毫秒比较
        rows = manager.listOptLog("T001", mapOf(
            "optTime_ge", "2026-01-01 00:00:00",
            "optTime_le", "2026-01-01 00:00:00".replace("2026", "2027")), 1, 10);
        Assertions.assertTrue(rows.size() >= 3);

        // _lk 通配
        rows = manager.listOptLog("T001", mapOf("optContent_lk", "审批"), 1, 10);
        // optContent_lk 不在白名单（白名单是字段名 optContent），整键被忽略 —— 与 ES 版一致
        Assertions.assertEquals(3, rows.size());

        // _lk 白名单字段（userCode）
        rows = manager.listOptLog("T001", mapOf("userCode_lk", "0"), 1, 10);
        Assertions.assertEquals(3, rows.size());

        // 多值数组 → IN
        rows = manager.listOptLog("T001", mapOf("userCode", List.of("u01", "u03")), 1, 10);
        Assertions.assertEquals(2, rows.size());

        // 白名单外键忽略；其它租户隔离
        rows = manager.listOptLog("T001", mapOf("unknownKey", "x"), 1, 10);
        Assertions.assertEquals(3, rows.size());
        Assertions.assertEquals(0, manager.listOptLog("OTHER", null, 1, 10).size());

        // 页码语义：startPos 是页码而非行偏移
        Assertions.assertEquals(2, manager.listOptLog("T001", null, 1, 2).size());
        Assertions.assertEquals(1, manager.listOptLog("T001", null, 2, 2).size());
    }

    @Test
    void keyWordSearchesThreeTextColumnsWithOr() {
        OperationLog inContent = newLog("u01", "包含timeout关键字", null, 1791000000000L);
        OperationLog inOldValue = newLog("u02", "普通操作", null, 1792000000000L);
        inOldValue.oldObject(Map.of("msg", "timeout happened"));
        OperationLog other = newLog("u03", "其它", null, 1793000000000L);
        manager.save(List.of(inContent, inOldValue, other));

        for (String textKey : List.of("keyWord", "optContent", "newValue", "oldValue")) {
            List<OperationLog> rows = manager.listOptLog("T001", mapOf(textKey, "timeout"), 1, 10);
            Assertions.assertEquals(2, rows.size(), textKey);
        }
    }

    @Test
    void listAsJsonPaginatesAndEnrichesUserNames() {
        manager.save(List.of(
            newLog("u01", "a", null, 1791000000000L),
            newLog("u02", "b", null, 1792000000000L),
            newLog("u03", "c", null, 1793000000000L)));

        Map<String, Object> filter = mapOf("topUnit", "T001", "searchAfter", "deadbeef");
        PageDesc pageDesc = new PageDesc(1, 2);
        JSONArray rows = manager.listOptLogsAsJson(null, filter, pageDesc);

        Assertions.assertEquals(2, rows.size());
        Assertions.assertEquals(3, pageDesc.getTotalRows());
        // 缺省排序 optTime desc：第一页是最新的两条
        Assertions.assertEquals("u03", rows.getJSONObject(0).getString("userCode"));
        Assertions.assertTrue(rows.getJSONObject(0).containsKey("userName"));
        // 游标键剔除后不写回 nextSearchAfter（controller 兼容空值）
        Assertions.assertFalse(filter.containsKey("nextSearchAfter"));

        Assertions.assertThrows(ObjectException.class,
            () -> manager.listOptLogsAsJson(null, mapOf("topUnit", "T001"), new PageDesc(0, 10)));
        Assertions.assertThrows(ObjectException.class,
            () -> manager.listOptLogsAsJson(null, mapOf("topUnit", "T001"), new PageDesc(1, 20000)));

        Assertions.assertEquals(3, manager.countOptLog("T001", null));
    }

    @Test
    void deleteByIdsAndByTime() {
        OperationLog keep = newLog("u01", "keep", null, 1791000000000L);
        OperationLog old = newLog("u02", "old", null, 1000000000000L);
        OperationLog oldToo = newLog("u03", "old2", null, 1000000000001L);
        manager.save(List.of(keep, old, oldToo));

        manager.deleteMany(new String[]{keep.getLogId()});
        Assertions.assertNull(manager.getOptLogById(keep.getLogId()));

        // 删除不存在的 id 幂等（ES 版会抛错，DB 版无需）
        Assertions.assertDoesNotThrow(() -> manager.deleteOptLogById("missing"));

        int deleted = manager.deleteByTime("T001", "2002-01-01 00:00:00");
        Assertions.assertEquals(2, deleted);
        Assertions.assertEquals(0, manager.countOptLog("T001", null));

        Assertions.assertThrows(ObjectException.class, () -> manager.deleteByTime("T001", ""));
    }

    private static Map<String, Object> mapOf(Object... pairs) {
        Map<String, Object> map = new HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return map;
    }
}
