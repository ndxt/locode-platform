package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptExecutionLimits;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import javax.sql.rowset.RowSetMetaDataImpl;
import javax.sql.rowset.RowSetProvider;
import java.lang.reflect.InvocationTargetException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Locale;

/** Isolated JDBC tests; no configured platform/business database is opened. */
public class QuerySqlOperationOracleLockTest {
    private static final String SQL = "select id from lock_test where id=:id for update";

    private static ResultSet rows(int count) throws Exception {
        var rows = RowSetProvider.newFactory().createCachedRowSet();
        var metadata = new RowSetMetaDataImpl();
        metadata.setColumnCount(1); metadata.setColumnName(1, "ID");
        metadata.setColumnLabel(1, "ID"); metadata.setColumnType(1, Types.INTEGER);
        rows.setMetaData(metadata);
        for (int i = 1; i <= count; i++) { rows.moveToInsertRow(); rows.updateInt(1, i); rows.insertRow(); }
        rows.moveToCurrentRow(); rows.beforeFirst();
        return rows;
    }

    private static DataOptContext context(long outputRows) {
        var context = new DataOptContext(Locale.CHINA);
        var limits = DataOptExecutionLimits.defaults(); limits.setMaxOutputRows(outputRows);
        context.setExecutionLimits(limits); return context;
    }

    private static final class Fixture {
        final Connection connection;
        final PreparedStatement statement;
        final DataService database = Mockito.mock(DataService.class);
        final QuerySqlOperation operation = new QuerySqlOperation();
        final BizModel model = new BizModel();
        final OptNode node;
        final JSONObject config = JSONObject.of("databaseId", "memory-only", "querySql", SQL,
            "queryParams", JSONObject.of("id", 7));

        Fixture(DBType type, int count) throws Exception {
            connection = Mockito.mock(Connection.class); statement = Mockito.mock(PreparedStatement.class);
            Mockito.when(connection.prepareStatement(Mockito.anyString())).thenReturn(statement);
            Mockito.when(statement.executeQuery()).thenReturn(rows(count));
            Mockito.when(database.getDBType()).thenReturn(type);
            var metadata = Mockito.mock(MetaDataCache.class);
            Mockito.when(metadata.getDataService("memory-only")).thenReturn(database);
            ReflectionTestUtils.setField(operation, "metaDataCache", metadata);
            ReflectionTestUtils.setField(operation, "messageSource", new StaticMessageSource());
            node = new OptNode(JSONObject.of("id", "query", "type", "sqlQuery", "callParams", config));
        }

        Object run(DataOptContext context) throws Exception {
            try (var connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class)) {
                connections.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(database)).thenReturn(connection);
                operation.runOpt(model, node, context); return model.getDataSet("query");
            }
        }

        String actualSql() throws Exception {
            var sql = ArgumentCaptor.forClass(String.class);
            Mockito.verify(connection).prepareStatement(sql.capture()); return sql.getValue();
        }
    }

    @Test
    void detectsRealOracleLockKeywordsAndPreservesModifiers() {
        for (String suffix : new String[]{"for update", "FOR UPDATE OF t.id NOWAIT", "for\nupdate wait 5",
            "for /* comment ' */ update skip locked", "for-- comment\rupdate", "for-- comment\nupdate"}) {
            Assertions.assertTrue(QuerySqlOperation.isOracleLockQuery("select * from t " + suffix, DBType.Oracle), suffix);
        }
        for (String literal : new String[]{"'for update'", "'it''s for update'", "\"for update\"",
            "q'[text ' for update]'", "q'{text ' for update}'", "q'(text ' for update)'", "q'<text ' for update>'",
            "q'!text ' for update!'", "nq'[text ' for update]'", "NQ'!text ' for update!'"}) {
            Assertions.assertFalse(QuerySqlOperation.isOracleLockQuery("select " + literal + " from t", DBType.Oracle), literal);
            Assertions.assertTrue(QuerySqlOperation.isOracleLockQuery("select " + literal + " from t for update", DBType.Oracle), literal);
        }
        for (String sql : new String[]{"select 1 from t -- for update", "select /* for update */ 1 from t",
            "select '/*' as x from t /* for update */", "select 'for' as x, 'update' as y from t",
            "select before_update from t", "select for_update from t", "select * from t for_update"}) {
            Assertions.assertFalse(QuerySqlOperation.isOracleLockQuery(sql, DBType.Oracle), sql);
        }
        Assertions.assertFalse(QuerySqlOperation.isOracleLockQuery(SQL, DBType.MySql));
        Assertions.assertFalse(QuerySqlOperation.isOracleLockQuery(SQL, DBType.PostgreSql));
        Assertions.assertFalse(QuerySqlOperation.isOracleLockQuery(null, DBType.Oracle));
    }

    @Test
    void lockQueryUsesOriginalSqlAndPreservesBindingTimeoutFetchSizeAndTransaction() throws Exception {
        var f = new Fixture(DBType.Oracle, 1);
        f.config.put("fetchSize", 9); f.config.put("timeoutSeconds", 11);
        Assertions.assertEquals(1, ((JSONArray) f.run(context(-1))).size());
        Assertions.assertEquals(SQL.replace(":id", "?"), f.actualSql());
        Mockito.verify(f.statement).setMaxRows(Integer.MAX_VALUE);
        Mockito.verify(f.statement).setFetchSize(9); Mockito.verify(f.statement).setQueryTimeout(11);
        Mockito.verify(f.statement).setObject(1, 7);
        Mockito.verify(f.statement).close(); Mockito.verify(f.connection, Mockito.never()).commit();
        Mockito.verify(f.connection, Mockito.never()).rollback(); Mockito.verify(f.connection, Mockito.never()).close();
    }

    @Test
    void configuredLimitStillReadsSentinelAndMarksTruncation() throws Exception {
        var f = new Fixture(DBType.Oracle, 3); f.config.put("limit", 2);
        var c = context(20);
        Assertions.assertEquals(2, ((JSONArray) f.run(c)).size());
        Mockito.verify(f.statement).setMaxRows(3);
        Assertions.assertTrue(c.isCurrentTruncated());
    }

    @Test
    void executorBudgetExcessStillFailsPublication() throws Exception {
        var f = new Fixture(DBType.Oracle, 3);
        Assertions.assertThrows(RuntimeException.class, () -> f.run(context(2)));
        Mockito.verify(f.statement).setMaxRows(3);
        Assertions.assertNull(f.model.getDataSet("query"));
    }

    @Test
    void zeroBudgetReadsOneSentinelThenRejects() throws Exception {
        var f = new Fixture(DBType.Oracle, 1);
        Assertions.assertThrows(RuntimeException.class, () -> f.run(context(0)));
        Mockito.verify(f.statement).setMaxRows(1);
    }

    @Test
    void deadlineRemainsStricterThanConfiguredTimeout() throws Exception {
        var f = new Fixture(DBType.Oracle, 1); f.config.put("timeoutSeconds", 30);
        var c = context(-1); c.setDeadlineEpochMillis(System.currentTimeMillis() + 1300);
        f.run(c);
        Mockito.verify(f.statement).setQueryTimeout(Mockito.intThat(x -> x >= 1 && x <= 2));
    }

    @Test
    void expiredDeadlineDoesNotExecuteStatement() throws Exception {
        var f = new Fixture(DBType.Oracle, 1); var c = context(-1);
        c.setDeadlineEpochMillis(System.currentTimeMillis() - 1);
        Assertions.assertThrows(RuntimeException.class, () -> f.run(c));
        Mockito.verify(f.statement, Mockito.never()).executeQuery();
        Mockito.verify(f.statement).close();
    }

    @Test
    void firstRowAsObjectKeepsShapeWithoutRemovingRowLock() throws Exception {
        var f = new Fixture(DBType.Oracle, 1); f.config.put("firstRowAsObject", true);
        Assertions.assertInstanceOf(JSONObject.class, f.run(context(-1)));
        Assertions.assertEquals(SQL.replace(":id", "?"), f.actualSql());
    }

    @Test
    void ordinaryOracleQueryKeepsExistingRownumWrapper() throws Exception {
        var f = new Fixture(DBType.Oracle, 1); f.config.put("querySql", "select id from lock_test where id=:id");
        f.run(context(4));
        Assertions.assertEquals(QueryUtils.buildLimitQuerySQL("select id from lock_test where id=?", 0, 5, false, DBType.Oracle), f.actualSql());
        Mockito.verify(f.statement, Mockito.never()).setMaxRows(Mockito.anyInt());
    }

    @Test
    void postgresQueryAndOraclePagingKeepExistingPaths() throws Exception {
        var f = new Fixture(DBType.PostgreSql, 1); f.run(context(4));
        Assertions.assertEquals(QueryUtils.buildLimitQuerySQL(SQL.replace(":id", "?"), 0, 5, false, DBType.PostgreSql), f.actualSql());
        Mockito.verify(f.statement, Mockito.never()).setMaxRows(Mockito.anyInt());
        var p = new Fixture(DBType.Oracle, 1); p.config.put("querySql", "select id from lock_test where id=:id");
        p.config.put("isPaging", true); p.config.put("pageNo", 2); p.config.put("pageSize", 4);
        p.run(context(10));
        Assertions.assertEquals(QueryUtils.buildLimitQuerySQL("select id from lock_test where id=?", 4, 4, false, DBType.Oracle), p.actualSql());
        Mockito.verify(p.statement, Mockito.never()).setMaxRows(Mockito.anyInt());
    }

    @Test
    void maxRowsFailureIsNotSilentlyDowngradedToUnlimitedRead() throws Exception {
        var f = new Fixture(DBType.Oracle, 1);
        Mockito.doThrow(new SQLException("driver rejected cap")).when(f.statement).setMaxRows(Mockito.anyInt());
        Assertions.assertThrows(SQLException.class, () -> f.run(context(5)));
        Mockito.verify(f.statement, Mockito.never()).executeQuery();
        Mockito.verify(f.statement).close();
    }

    @Test
    void actualMemoryDatabaseRetainsRowLockUntilCallerRollsBack() throws Exception {
        String url = "jdbc:h2:mem:oracle_lock_regression;MODE=Oracle;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=100";
        try (Connection owner = DriverManager.getConnection(url); Connection other = DriverManager.getConnection(url)) {
            try (var statement = owner.createStatement()) {
                statement.execute("create table lock_test(id integer primary key)");
                statement.execute("insert into lock_test values(7)");
            }
            owner.setAutoCommit(false); other.setAutoCommit(false);
            var f = new Fixture(DBType.Oracle, 1);
            try (var connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class)) {
                connections.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(f.database)).thenReturn(owner);
                f.operation.runOpt(f.model, f.node, context(5));
            }
            Assertions.assertEquals(1, ((JSONArray) f.model.getDataSet("query")).size());
            try (var statement = other.prepareStatement("select id from lock_test where id=7 for update nowait")) {
                Assertions.assertThrows(SQLException.class, statement::executeQuery);
            }
            other.rollback(); owner.rollback();
            try (var statement = other.prepareStatement("select id from lock_test where id=7 for update nowait"); var result = statement.executeQuery()) {
                Assertions.assertTrue(result.next());
            }
            other.rollback();
        }
    }

    public static void main(String[] args) throws Exception {
        var passed = new ArrayList<String>();
        for (var method : QuerySqlOperationOracleLockTest.class.getDeclaredMethods()) {
            if (method.getAnnotation(Test.class) == null) continue;
            try { method.invoke(new QuerySqlOperationOracleLockTest()); passed.add(method.getName()); }
            catch (InvocationTargetException failed) { throw new AssertionError(method.getName(), failed.getCause()); }
        }
        var result = JSONObject.of("passed", passed.size(), "tests", passed, "liveDatabaseConnections", 0,
            "memoryDatabaseOnly", true, "repositoryModified", false);
        Files.writeString(Path.of(args[0]), result.toJSONString());
        System.out.println(result);
    }
}
