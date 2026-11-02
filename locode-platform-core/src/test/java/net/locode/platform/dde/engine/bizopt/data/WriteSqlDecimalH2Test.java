package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class WriteSqlDecimalH2Test {
    @AfterEach void closePools() { AbstractDBConnectPools.closeAllDataSources(); }

    @Test void decimalStringsAndBigDecimalsReachJdbcWithoutBinaryRounding() throws Exception {
        DataService source = resource();
        WriteSqlOperation operation = operation(source);
        List<Map<String, Object>> rows = List.of(row("max", "9999999999999999.99"),
                row("precise", new BigDecimal("12345678901234567890.123456789012")), row("small", "0.000000000001"));
        try (TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope()) {
            run(operation, rows); scope.commit();
        }
        try (Connection connection = DriverManager.getConnection(source.getServiceUrl(), "sa", "")) {
            for (Map<String, Object> row : rows) {
                try (var statement = connection.prepareStatement("select amount from decimal_rows where id=?")) {
                    statement.setString(1, (String) row.get("id"));
                    try (ResultSet result = statement.executeQuery()) {
                        assertTrue(result.next());
                        assertEquals(0, new BigDecimal(row.get("amount").toString()).compareTo(result.getBigDecimal(1)));
                    }
                }
            }
        }
    }

    @Test void duplicateInLaterBatchRollsBackEarlierBatch() throws Exception {
        DataService source = resource();
        WriteSqlOperation operation = operation(source);
        try (TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope()) {
            assertThrows(Exception.class, () -> run(operation, List.of(row("one", "0.01"), row("two", "2.22"), row("one", "3.33"))));
            scope.rollback(null);
        }
        try (Connection connection = DriverManager.getConnection(source.getServiceUrl(), "sa", "");
             ResultSet result = connection.createStatement().executeQuery("select count(*) from decimal_rows")) {
            assertTrue(result.next()); assertEquals(0, result.getInt(1));
        }
    }

    private static Map<String, Object> row(String id, Object amount) {
        Map<String, Object> result = new LinkedHashMap<>(); result.put("id", id); result.put("amount", amount); return result;
    }
    private static DataService resource() throws Exception {
        DataService source = new DataService(); source.setServiceId("decimal_" + UUID.randomUUID());
        source.setServiceType(DataService.TYPE_DATABASE);
        source.setServiceUrl("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        source.setUsername("sa"); source.setPassword("");
        source.setExtProps(JSONObject.of("driverClassName", "org.h2.Driver", "minIdle", 0, "maxActive", 2));
        try (Connection connection = DriverManager.getConnection(source.getServiceUrl(), "sa", "")) {
            connection.createStatement().execute("create table decimal_rows(id varchar(40) primary key,amount decimal(38,12))");
        }
        return source;
    }
    private static WriteSqlOperation operation(DataService source) {
        MetaTable table = new MetaTable(); table.setTableId("decimal_rows"); table.setTableName("decimal_rows"); table.setServiceId(source.getServiceId());
        MetaColumn id = new MetaColumn(); id.setColumnName("id"); id.setFieldType(FieldType.STRING); id.setPrimaryKey(true); table.addColumn(id);
        MetaColumn amount = new MetaColumn(); amount.setColumnName("amount"); amount.setFieldType(FieldType.NUMBER); amount.setScale(12); table.addColumn(amount);
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getTableInfoWithRelations("decimal_rows")).thenReturn(table); when(cache.getDataService(source.getServiceId())).thenReturn(source);
        WriteSqlOperation operation = new WriteSqlOperation(); ReflectionTestUtils.setField(operation, "metaDataCache", cache);
        ReflectionTestUtils.setField(operation, "messageSource", new StaticMessageSource()); return operation;
    }
    private static void run(WriteSqlOperation operation, List<Map<String, Object>> rows) throws Exception {
        BizModel model = new BizModel(); model.putDataSet("rows", rows);
        JSONObject params = JSONObject.of("tableId", "decimal_rows", "writeType", "insert", "saveAsWhole", true, "batchSize", 2,
                "transactionMode", "flow", "errorPolicy", "stop", "data", JSONObject.of("__type__", "variable", "value", "rows"),
                "fieldMap", JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "id", "value", "id"), JSONObject.of("key", "amount", "value", "amount"))));
        DataOptContext context = new DataOptContext(Locale.CHINA); context.setLogLevel(ConstantValue.LOGLEVEL_TYPE_ERROR);
        assertEquals(0, operation.runOpt(model, new OptNode(JSONObject.of("id", "write", "type", "sqlWrite", "callParams", params)), context).getCode());
    }
}
