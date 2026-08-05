package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.PoolEntry;
import net.locode.platform.resource.transaction.TransactionScope;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 阶段 9 验收 A-13：在 MySQL 测试库上重复 20 次成功/异常 DDE 运行，
 * 验证动态数据库池实例不累计、每次引用归零、活动 scope 不泄漏，测试表统一清理。
 *
 * <p>对照 remediation-plan 阶段 9 验收矩阵：池实例不累计，测试表全部清理。
 */
class RdbmsConnectionPoolRepeatTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_fix_repeat";
    private static final String TABLE_ID = "t_dde_fix_repeat";
    private static final int ITERATIONS = 20;

    private WriteSqlOperation operation;
    private MetaTable table;

    @BeforeEach
    void setUpTable() {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) UNIQUE, age INT)");
        table = metaTable(TABLE_ID, TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("name", FieldType.STRING, false, null),
            column("age", FieldType.INTEGER, false, null));
        operation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(table, dataService()));
        inject(operation, "messageSource", messageSource());
    }

    @AfterEach
    void dropTable() {
        dropTableIfExists(TABLE);
    }

    @Test
    void repeatedSuccessAndExceptionRunsDoNotAccumulatePoolInstances() throws Exception {
        TransactionScopeMetrics.Snapshot metricsBefore = TransactionScopeMetrics.snapshot();
        String poolKey = dataService().getDatabaseCode();
        // 首次借用已由 @BeforeEach 的 DDL 建立 current 池条目；记录初始版本。
        long initialVersion = AbstractDBConnectPools.snapshotPoolStatus().get(poolKey).version();

        for (int i = 0; i < ITERATIONS; i++) {
            if (i % 2 == 0) {
                runSuccessWrite("iter_" + i);
            } else {
                runExceptionScope();
            }

            AbstractDBConnectPools.PoolStatus status =
                AbstractDBConnectPools.snapshotPoolStatus().get(poolKey);
            assertNotNull(status, "第 " + i + " 次：当前池条目应存在");
            assertEquals(PoolEntry.State.ACTIVE, status.state(),
                "第 " + i + " 次：池应保持 ACTIVE");
            assertEquals(initialVersion, status.version(),
                "第 " + i + " 次：无刷新时池版本不应变化");
            assertEquals(0, status.references(),
                "第 " + i + " 次：池引用应归零");
            assertEquals(0, status.activeConnections(),
                "第 " + i + " 次：Hikari 活动连接应归零");
            assertEquals(0, status.threadsAwaitingConnection(),
                "第 " + i + " 次：不应有线程等待连接");
        }

        int totalEntries = AbstractDBConnectPools.snapshotPoolStatus().size();
        assertEquals(1, totalEntries, "20 次运行后不应累积池实例，仅 1 个当前版本");

        TransactionScopeMetrics.Snapshot metricsAfter = TransactionScopeMetrics.snapshot();
        assertEquals(metricsBefore.active(), metricsAfter.active(),
            "活动 scope 不应累积");

        // 异常路径不持久化；成功路径每个偶数迭代写 1 行 → ITERATIONS/2 行
        assertEquals(ITERATIONS / 2, countRows(TABLE),
            "仅成功写入应持久化，异常路径已回滚");
    }

    private void runSuccessWrite(String name) throws Exception {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", List.of(row("name", name, "age", 1)));
        ResponseData response = runInScope(operation, bizModel, sqlWriteInsertNode(), context());
        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "成功写入应通过: " + response.getMessage());
    }

    /** 借出动态连接后抛异常，验证 rollback + release 不泄漏连接和 scope（异常入口的连接边界）。 */
    private void runExceptionScope() {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            AbstractSourceConnectThreadHolder.fetchConnect(dataService());
            throw new RuntimeException("injected iteration failure");
        } catch (Exception e) {
            scope.rollback(e);
        } finally {
            scope.close();
        }
    }

    private OptNode sqlWriteInsertNode() {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", TABLE_ID);
        callParams.put("writeType", "insert");
        callParams.put("saveAsWhole", true);
        callParams.put("data", dataVariable("rows"));
        callParams.put("fieldMap", listAsMap(
            new String[]{"name", "name"},
            new String[]{"age", "age"}));
        return node("w1", "sqlWrite", callParams);
    }

    private static Map<String, Object> row(Object... keyValuePairs) {
        Map<String, Object> r = new HashMap<>();
        for (int i = 0; i < keyValuePairs.length; i += 2) {
            r.put((String) keyValuePairs[i], keyValuePairs[i + 1]);
        }
        return r;
    }
}
