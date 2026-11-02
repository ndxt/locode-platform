package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryAndParams;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptExecutionLimits;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.io.Reader;
import java.lang.reflect.InvocationTargetException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;

/** Mock JDBC and private H2 memory only. Never opens a configured data source. */
public class RunSqlOperationClobTest {
    private static final String SQL = "update sample set form_json=:formJson,opinion=:opinion where id=:id and :formJson=:formJson and :opinion=:opinion";

    static StaticMessageSource messages() {
        var messages = new StaticMessageSource();
        for (String key : List.of("types_config", "clob_value", "clob_unused", "clob_compilation")) {
            messages.addMessage("dde.701.sql_run_" + key, Locale.CHINA, key + " {0}");
        }
        return messages;
    }

    static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    static SqlRunParameterBinding binding(String sql, Map<String, Object> values, Set<String> names) {
        return SqlRunParameterBinding.prepare(new QueryAndNamedParams(sql, values), names, messages(), Locale.CHINA);
    }

    static String read(Reader reader) throws IOException {
        StringBuilder result = new StringBuilder();
        char[] buffer = new char[257];
        for (int count; (count = reader.read(buffer)) != -1;) result.append(buffer, 0, count);
        return result.toString();
    }

    static final class Fixture {
        final Connection connection = Mockito.mock(Connection.class);
        final PreparedStatement statement = Mockito.mock(PreparedStatement.class);
        final DataService database = Mockito.mock(DataService.class);
        final RunSqlOperation operation = new RunSqlOperation();
        final BizModel model = new BizModel();
        final JSONObject config = JSONObject.of("databaseId", "memory-only", "runSql", SQL,
                "runParams", JSONObject.of("id", 7, "formJson", "中文材料", "opinion", "测试意见"),
                "runParamTypes", JSONObject.of("formJson", "CLOB", "opinion", "CLOB"));
        final OptNode node = new OptNode(JSONObject.of("id", "save", "type", "sqlRun", "callParams", config));
        final List<Reader> readers = new ArrayList<>();
        final List<Integer> positions = new ArrayList<>();
        final List<Long> lengths = new ArrayList<>();

        Fixture() throws Exception {
            Mockito.when(database.getDatabaseUrl()).thenReturn("jdbc:oracle:thin:@localhost:1521:test");
            Mockito.when(connection.prepareStatement(Mockito.anyString())).thenReturn(statement);
            Mockito.when(statement.executeUpdate()).thenReturn(1);
            Mockito.doAnswer(call -> {
                positions.add(call.getArgument(0)); readers.add(call.getArgument(1)); lengths.add(call.getArgument(2)); return null;
            }).when(statement).setClob(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyLong());
            var cache = Mockito.mock(MetaDataCache.class);
            Mockito.when(cache.getDataService("memory-only")).thenReturn(database);
            ReflectionTestUtils.setField(operation, "metaDataCache", cache);
            ReflectionTestUtils.setField(operation, "messageSource", messages());
        }

        JSONObject run(DataOptContext context) throws Exception {
            try (var connectionLookup = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class)) {
                connectionLookup.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(database)).thenReturn(connection);
                operation.runOpt(model, node, context);
                return (JSONObject) model.getDataSet("save");
            }
        }
    }

    @Test
    void postgresTextStreamsPreserveUnicodeThroughExecutionAndCloseAfterwards() throws Exception {
        var f = new Fixture();
        Mockito.when(f.database.getDatabaseUrl()).thenReturn("jdbc:postgresql://localhost:5432/test");
        String text = "中文审批😀".repeat(20000);
        f.config.getJSONObject("runParams").put("formJson", text);
        Mockito.doAnswer(call -> {
            f.positions.add(call.getArgument(0)); f.readers.add(call.getArgument(1));
            f.lengths.add(((Integer) call.getArgument(2)).longValue()); return null;
        }).when(f.statement).setCharacterStream(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyInt());
        Mockito.when(f.statement.executeUpdate()).thenAnswer(call -> {
            Assertions.assertEquals(6, f.readers.size());
            for (int i = 0; i < f.readers.size(); i++) {
                String expected = f.positions.get(i) == 2 || f.positions.get(i) >= 6 ? "测试意见" : text;
                Assertions.assertEquals(expected, read(f.readers.get(i)));
                Assertions.assertEquals((long) expected.length(), f.lengths.get(i));
            }
            return 1;
        });
        Assertions.assertEquals(1, f.run(context()).getIntValue("affectedRows"));
        Mockito.verify(f.statement, Mockito.never()).setClob(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyLong());
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
    }

    @Test
    void postgresNullAndEmptyClobsUseTextNullWithoutUnsupportedClobCalls() throws Exception {
        var f = new Fixture();
        Mockito.when(f.database.getDatabaseUrl()).thenReturn("jdbc:postgresql://localhost:5432/test");
        f.config.getJSONObject("runParams").put("formJson", null);
        f.config.getJSONObject("runParams").put("opinion", "");
        Assertions.assertEquals(1, f.run(context()).getIntValue("affectedRows"));
        for (int i : new int[]{1, 2, 4, 5, 6, 7}) Mockito.verify(f.statement).setNull(i, Types.VARCHAR);
        Mockito.verify(f.statement, Mockito.never()).setNull(Mockito.anyInt(), Mockito.eq(Types.CLOB));
    }

    @Test
    void postgresStreamBindingFailureClosesReadersAndPreservesFailure() throws Exception {
        var f = new Fixture();
        Mockito.when(f.database.getDatabaseUrl()).thenReturn("jdbc:postgresql://localhost:5432/test");
        SQLException exact = new SQLException("text bind failed", "08006");
        Mockito.doAnswer(call -> { f.readers.add(call.getArgument(1)); throw exact; })
                .when(f.statement).setCharacterStream(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyInt());
        Assertions.assertSame(exact, Assertions.assertThrows(SQLException.class, () -> f.run(context())));
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement, Mockito.never()).executeUpdate();
    }

    @Test
    void staticTypesRejectExpressionsUnknownTypesAndMalformedConfiguration() {
        Assertions.assertEquals(Set.of(), SqlRunParameterBinding.readClobParameters(Map.of(), messages(), Locale.CHINA));
        Assertions.assertEquals(Set.of("formJson"), SqlRunParameterBinding.readClobParameters(Map.of("runParamTypes", Map.of("formJson", "CLOB")), messages(), Locale.CHINA));
        for (Object bad : List.of("CLOB", List.of("CLOB"), Map.of("f", "clob"), Map.of("f", "BLOB"),
                Map.of("f", Map.of("__type__", "variable", "value", "__request_body.type")),
                Map.of("__type__", "variable", "value", "types"), Map.of("1", "CLOB"), Map.of("bad name", "CLOB"))) {
            Assertions.assertThrows(ObjectException.class, () -> SqlRunParameterBinding.readClobParameters(Map.of("runParamTypes", bad), messages(), Locale.CHINA));
        }
        var nullConfig = new LinkedHashMap<String, Object>(); nullConfig.put("runParamTypes", null);
        Assertions.assertThrows(ObjectException.class, () -> SqlRunParameterBinding.readClobParameters(nullConfig, messages(), Locale.CHINA));
    }

    @Test
    void missingUnusedAndNonStringValuesFailBeforeBinding() {
        for (Object bad : List.of(2, true, List.of("text"), Map.of("text", "value"), new java.io.StringReader("text"))) {
            Assertions.assertThrows(ObjectException.class, () -> binding("update t set f=:f", Map.of("f", bad), Set.of("f")));
        }
        Assertions.assertThrows(ObjectException.class, () -> binding("update t set f=:f", Map.of(), Set.of("f")));
        Assertions.assertThrows(ObjectException.class, () -> binding("update t set id=:id", Map.of("id", 1, "f", "text"), Set.of("f")));
    }

    @Test
    void nativeCompilerMapsRepeatedNamesAndExpandedListsNotMapOrder() throws Exception {
        var values = new LinkedHashMap<String, Object>(); values.put("ids", List.of(5, 6)); values.put("opinion", "意"); values.put("formJson", "表");
        String sql = "update t set f=:formJson,o=:opinion where id in (:ids) and f=:formJson and o=:opinion";
        var planned = binding(sql, values, Set.of("formJson", "opinion"));
        var original = QueryAndParams.createFromQueryAndNamedParams(sql, values);
        Assertions.assertEquals(original.getQuery(), planned.query().getQuery());
        Assertions.assertArrayEquals(original.getParams(), planned.query().getParams());
        var statement = Mockito.mock(PreparedStatement.class);
        try (var readers = planned.bind(statement, DBType.Oracle)) {
            for (int position : new int[]{1, 2, 5, 6}) Mockito.verify(statement).setClob(Mockito.eq(position), Mockito.any(Reader.class), Mockito.eq(1L));
            Mockito.verify(statement).setObject(3, 5); Mockito.verify(statement).setObject(4, 6);
        }
    }

    @Test
    void identicalClobValuesDoNotConfuseNamesAndQuotedNamesDoNotCountAsBindings() throws Exception {
        var values = Map.<String, Object>of("f", "same", "o", "same");
        var statement = Mockito.mock(PreparedStatement.class);
        try (var readers = binding("update t set f=:f,o=:o where f=:f and o=:o", values, Set.of("f", "o")).bind(statement, DBType.Oracle)) {
            for (int i = 1; i <= 4; i++) Mockito.verify(statement).setClob(Mockito.eq(i), Mockito.any(Reader.class), Mockito.eq(4L));
        }
        Assertions.assertThrows(ObjectException.class, () -> binding("update t set f=':f' where id=:id", Map.of("f", "text", "id", 1), Set.of("f")));
    }

    @Test
    void ordinaryNullBooleanObjectAndDateKeepDatabaseAccessSemantics() throws Exception {
        var values = new LinkedHashMap<String, Object>(); values.put("f", "text"); values.put("flag", true); values.put("obj", Map.of("a", 1)); values.put("nil", null); values.put("date", new java.util.Date(1000));
        var statement = Mockito.mock(PreparedStatement.class);
        try (var readers = binding("update t set f=:f,b=:flag,o=:obj,n=:nil,d=:date", values, Set.of("f")).bind(statement, DBType.Oracle)) {
            Mockito.verify(statement).setObject(2, "T"); Mockito.verify(statement).setObject(3, "{\"a\":1}");
            Mockito.verify(statement).setNull(4, Types.NULL); Mockito.verify(statement).setObject(5, new java.sql.Timestamp(1000));
            Mockito.verify(statement, Mockito.never()).setObject(Mockito.eq(1), Mockito.any());
        }
    }

    @Test
    void nullAndEmptyClobsBindExplicitNullWithNoReaders() throws Exception {
        var values = new LinkedHashMap<String, Object>(); values.put("f", null); values.put("o", "");
        var statement = Mockito.mock(PreparedStatement.class);
        try (var readers = binding("update t set f=:f,o=:o where f=:f and o=:o", values, Set.of("f", "o")).bind(statement, DBType.Oracle)) {
            for (int i = 1; i <= 4; i++) Mockito.verify(statement).setNull(i, Types.CLOB);
            Mockito.verify(statement, Mockito.never()).setClob(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyLong());
        }
    }

    @Test
    void actualOperationPreservesExplicitNullAndEmptyInResult() throws Exception {
        var f = new Fixture(); f.config.getJSONObject("runParams").put("formJson", null); f.config.getJSONObject("runParams").put("opinion", "");
        var result = f.run(context());
        Assertions.assertArrayEquals(new Object[]{null,"",7,null,null,"",""}, (Object[]) result.get("parameters"));
        for (int i : new int[]{1,2,4,5,6,7}) Mockito.verify(f.statement).setNull(i, Types.CLOB);
        Assertions.assertEquals(0, f.readers.size());
    }

    @Test
    void fullOperationKeepsSqlOriginalOutputTimeoutAndReaderLifetime() throws Exception {
        var f = new Fixture(); String longText = "中文材料".repeat(12000);
        f.config.getJSONObject("runParams").put("formJson", longText);
        Mockito.when(f.statement.executeUpdate()).thenAnswer(call -> {
            Assertions.assertEquals(6, f.readers.size());
            Assertions.assertEquals(6, new java.util.HashSet<>(f.readers).size());
            for (int i = 0; i < f.readers.size(); i++) {
                String expected = f.positions.get(i) == 2 || f.positions.get(i) >= 6 ? "测试意见" : longText;
                Assertions.assertEquals(expected, read(f.readers.get(i)));
                Assertions.assertEquals((long) expected.length(), f.lengths.get(i));
            }
            return 1;
        });
        var context = context(); context.setDeadlineEpochMillis(System.currentTimeMillis() + 20000);
        JSONObject output = f.run(context);
        Assertions.assertEquals(1, output.getIntValue("affectedRows"));
        Assertions.assertArrayEquals(new Object[]{longText,"测试意见",7,longText,longText,"测试意见","测试意见"}, (Object[]) output.get("parameters"));
        Assertions.assertEquals(SQL.replaceAll(":(formJson|opinion|id)", "?"), output.getString("sql"));
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement).setQueryTimeout(Mockito.intThat(n -> n > 0 && n <= 20));
        Mockito.verify(f.statement).close(); Mockito.verify(f.connection, Mockito.never()).commit(); Mockito.verify(f.connection, Mockito.never()).rollback();
    }

    @Test
    void bindingFailurePreservesSQLExceptionAndClosesCreatedReaders() throws Exception {
        var f = new Fixture(); SQLException exact = new SQLException("bind failed", "99998", 123);
        Mockito.doAnswer(call -> { f.readers.add(call.getArgument(1)); throw exact; }).when(f.statement).setClob(Mockito.anyInt(), Mockito.any(Reader.class), Mockito.anyLong());
        Assertions.assertSame(exact, Assertions.assertThrows(SQLException.class, () -> f.run(context())));
        Assertions.assertEquals("99998", exact.getSQLState());
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement, Mockito.never()).executeUpdate(); Mockito.verify(f.statement).close();
    }

    @Test
    void ordinarySetterReflectionExceptionIsUnwrappedWithoutUndeclaredThrowable() throws Exception {
        var f = new Fixture(); SQLException exact = new SQLException("ordinary bind", "22000", 999);
        Mockito.doThrow(exact).when(f.statement).setObject(3, 7);
        Assertions.assertSame(exact, Assertions.assertThrows(SQLException.class, () -> f.run(context())));
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement, Mockito.never()).executeUpdate();
    }

    @Test
    void executeFailureClosesReadersAndDoesNotOwnTransaction() throws Exception {
        var f = new Fixture(); SQLException exact = new SQLException("socket", "08006", 17410);
        Mockito.when(f.statement.executeUpdate()).thenThrow(exact);
        Assertions.assertSame(exact, Assertions.assertThrows(SQLException.class, () -> f.run(context())));
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Assertions.assertNull(f.model.getDataSet("save"));
        Mockito.verify(f.connection, Mockito.never()).commit(); Mockito.verify(f.connection, Mockito.never()).rollback();
    }

    @Test
    void batchReusesStatementButNotReadersAndClosesEachRowAfterExecution() throws Exception {
        var f = new Fixture(); f.config.put("isBatch", true);
        f.config.put("runParams", JSONArray.of(JSONObject.of("id", 1, "formJson", "一", "opinion", "甲"), JSONObject.of("id", 2, "formJson", "二", "opinion", "乙")));
        int[] executions = {0};
        Mockito.when(f.statement.executeUpdate()).thenAnswer(call -> {
            int row = executions[0]++;
            for (int i = 0; i < row * 6; i++) Assertions.assertThrows(IOException.class, f.readers.get(i)::read);
            for (int i = row * 6; i < (row + 1) * 6; i++) Assertions.assertEquals(1, read(f.readers.get(i)).length());
            return 1;
        });
        Assertions.assertEquals(2, f.run(context()).getIntValue("affectedRows"));
        Assertions.assertEquals(12, new java.util.HashSet<>(f.readers).size());
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.connection).prepareStatement(Mockito.anyString());
    }

    @Test
    void batchMidwayFailureClosesEveryReaderAndPropagatesExactFailure() throws Exception {
        var f = new Fixture(); f.config.put("isBatch", true);
        f.config.put("runParams", JSONArray.of(JSONObject.of("id", 1, "formJson", "一", "opinion", "甲"), JSONObject.of("id", 2, "formJson", "二", "opinion", "乙")));
        SQLException exact = new SQLException("second row failed", "08006", 17410);
        Mockito.when(f.statement.executeUpdate()).thenReturn(1).thenThrow(exact);
        Assertions.assertSame(exact, Assertions.assertThrows(SQLException.class, () -> f.run(context())));
        Assertions.assertEquals(12, f.readers.size());
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement).close(); Mockito.verify(f.connection, Mockito.never()).commit();
    }

    @Test
    void expiredDeadlineAndOutputBudgetPreventAnyDml() throws Exception {
        var expired = new Fixture(); var deadline = context(); deadline.setDeadlineEpochMillis(System.currentTimeMillis() - 1);
        Assertions.assertThrows(RuntimeException.class, () -> expired.run(deadline));
        Mockito.verify(expired.statement, Mockito.never()).executeUpdate();
        var budget = new Fixture(); var bounded = context(); var limits = DataOptExecutionLimits.defaults(); limits.setMaxOutputRows(0); bounded.setExecutionLimits(limits);
        Assertions.assertThrows(RuntimeException.class, () -> budget.run(bounded));
        Mockito.verify(budget.statement, Mockito.never()).executeUpdate();
        var input = new Fixture(); var inputContext = context(); var inputLimits = DataOptExecutionLimits.defaults(); inputLimits.setMaxInputRows(0); inputContext.setExecutionLimits(inputLimits);
        Assertions.assertThrows(RuntimeException.class, () -> input.run(inputContext));
        Mockito.verify(input.statement, Mockito.never()).executeUpdate();
    }

    @Test
    void batchByteBudgetFailureAfterBindingClosesReadersBeforeAnyExecute() throws Exception {
        var f = new Fixture(); f.config.put("isBatch", true);
        f.config.put("runParams", JSONArray.of(JSONObject.of("id", 1, "formJson", "材料".repeat(400), "opinion", "意见")));
        var context = context(); var limits = DataOptExecutionLimits.defaults(); limits.setMaxBytes(500); context.setExecutionLimits(limits);
        Assertions.assertThrows(RuntimeException.class, () -> f.run(context));
        Assertions.assertEquals(6, f.readers.size());
        for (Reader reader : f.readers) Assertions.assertThrows(IOException.class, reader::read);
        Mockito.verify(f.statement, Mockito.never()).executeUpdate(); Mockito.verify(f.statement).close();
    }

    @Test
    void absentTypesRemainOrdinaryAndRequestCannotInjectTypes() throws Exception {
        var f = new Fixture(); f.config.remove("runParamTypes"); f.config.put("isAppendRequestParams", true);
        f.model.putDataSet(ConstantValue.REQUEST_PARAMS_TAG, JSONObject.of("runParamTypes", JSONObject.of("formJson", "CLOB")));
        f.run(context());
        Mockito.verify(f.statement).setObject(1, "中文材料"); Assertions.assertEquals(0, f.readers.size());
    }

    @Test
    void actualMemoryClobsRoundTripRepeatedParametersWithoutCommit() throws Exception {
        String url = "jdbc:h2:mem:explicit_clob_only;MODE=Oracle;DB_CLOSE_DELAY=-1";
        try (Connection connection = DriverManager.getConnection(url)) {
            try (var statement = connection.createStatement()) { statement.execute("create table clob_sample(id int primary key, form_json clob, opinion clob)"); }
            connection.setAutoCommit(false);
            var f = new Fixture(); String text = "材料中文".repeat(13000);
            f.config.put("runSql", "merge into clob_sample t using (select cast(:id as integer) id from dual) s on(t.id=s.id) when matched then update set form_json=:formJson,opinion=:opinion when not matched then insert(id,form_json,opinion) values(:id,:formJson,:opinion)");
            f.config.getJSONObject("runParams").put("formJson", text);
            try (var connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class)) {
                connections.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(f.database)).thenReturn(connection);
                f.operation.runOpt(f.model, f.node, context());
                try (var statement = connection.prepareStatement("select form_json,opinion from clob_sample where id=7"); var result = statement.executeQuery()) {
                    Assertions.assertTrue(result.next()); Assertions.assertEquals(text, result.getString(1)); Assertions.assertEquals("测试意见", result.getString(2)); Assertions.assertFalse(result.next());
                }
            }
            connection.rollback();
            try (var statement = connection.createStatement(); var result = statement.executeQuery("select count(*) from clob_sample")) { result.next(); Assertions.assertEquals(0, result.getInt(1)); }
        }
    }

    public static void main(String[] args) throws Exception {
        List<String> tests = new ArrayList<>();
        for (var method : RunSqlOperationClobTest.class.getDeclaredMethods()) {
            if (method.getAnnotation(Test.class) == null) continue;
            try { method.invoke(new RunSqlOperationClobTest()); tests.add(method.getName()); }
            catch (InvocationTargetException failure) { throw new AssertionError(method.getName(), failure.getCause()); }
        }
        var result = JSONObject.of("passed", tests.size(), "tests", tests, "liveDatabaseConnections", 0, "memoryDatabaseOnly", true, "repositoryModified", false);
        Files.writeString(Path.of(args[0]), result.toJSONString()); System.out.println(result);
    }
}
