package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** 提交异常时，sqlWrite 必须停止继续写入并把连接标为 in-doubt。 */
class WriteSqlOperationCommitFailureTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_fix_write_commit";
    private static final String TABLE_ID = "t_dde_fix_write_commit";
    private static final String RESULT_TAG = "__rmdb_writer_result";

    private WriteSqlOperation operation;
    private MetaTable table;

    @BeforeEach
    void setUpTable() {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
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
    void commitFailureStopsAtTheFailingRowAndDoesNotReuseConnection() throws Exception {
        BizModel model = new BizModel();
        List<Map<String, Object>> rows = List.of(
            row("name", "first", "age", 1), row("name", "second", "age", 2));
        model.putDataSet("rows", rows);
        OptNode node = sqlWriteNode();

        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        Connection delegate = AbstractSourceConnectThreadHolder.fetchConnect(dataService());
        AtomicInteger commits = new AtomicInteger();
        Connection failingConnection = (Connection) Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class[]{Connection.class}, (proxy, method, args) -> {
                if ("commit".equals(method.getName())) {
                    commits.incrementAndGet();
                    throw new SQLException("injected commit failure");
                }
                try {
                    return method.invoke(delegate, args);
                } catch (InvocationTargetException exception) {
                    throw exception.getCause();
                }
            });
        replaceCurrentConnection(failingConnection, dataService().getDatabaseCode());
        try {
            TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
                () -> operation.runOpt(model, node, context()));
            assertEquals("IN_DOUBT", exception.getOutcome().getStatus());
            assertFalse(exception.getOutcome().getInDoubtResources().isEmpty());
            assertEquals(1, commits.get(), "提交异常后不得继续提交下一行");
            assertNull(rows.get(1).get(RESULT_TAG), "失败提交后不得继续处理下一行");
        } finally {
            scope.rollback(null);
            scope.close();
        }
        assertEquals(0, countRows(TABLE), "提交结果未知的连接关闭后未确认写入不能复用");
    }

    @SuppressWarnings("unchecked")
    private static void replaceCurrentConnection(Connection connection, String serviceId) throws Exception {
        Field holderField = AbstractSourceConnectThreadHolder.class.getDeclaredField("threadLocal");
        holderField.setAccessible(true);
        Object threadLocal = holderField.get(null);
        java.lang.reflect.Method peek = threadLocal.getClass().getDeclaredMethod("peek");
        peek.setAccessible(true);
        Object wrapper = peek.invoke(threadLocal);
        Field poolField = wrapper.getClass().getDeclaredField("connectPools");
        poolField.setAccessible(true);
        Map<String, Object> resources = (Map<String, Object>) poolField.get(wrapper);
        resources.put("D:" + serviceId, connection);
    }

    private OptNode sqlWriteNode() {
        JSONObject params = new JSONObject();
        params.put("tableId", TABLE_ID);
        params.put("writeType", "insert");
        params.put("saveAsWhole", false);
        params.put("data", dataVariable("rows"));
        params.put("fieldMap", listAsMap(
            new String[]{"name", "name"}, new String[]{"age", "age"}));
        return node("w1", "sqlWrite", params);
    }

    private static Map<String, Object> row(Object... values) {
        Map<String, Object> result = new HashMap<>();
        for (int i = 0; i < values.length; i += 2) {
            result.put((String) values[i], values[i + 1]);
        }
        return result;
    }
}
