package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.JdbcTableVerification;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;
import org.mockito.Mockito;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.util.List;
import java.util.UUID;

/** Isolated JDBC evidence only. No MySQL connection, application fixture or service configuration. */
class TableIndexPlannerTest {
    private static TableStruct desired(String tableName, String indexName, String... fields) {
        TableStruct table = new TableStruct();
        table.setTableName(tableName);
        table.setTableType("T");
        table.setMetadataJson(JSONObject.of("columns", JSONArray.of(
                JSONObject.of("columnName", "ID", "fieldType", FieldType.STRING, "maxLength", 32),
                JSONObject.of("columnName", "REQUEST_NO", "fieldType", FieldType.STRING, "maxLength", 64)),
                "indexes", JSONArray.of(JSONObject.of("indexName", indexName, "indexType", "UNIQUE",
                        "indexFields", JSONArray.of((Object[]) fields)))));
        return table;
    }

    private static JSONObject index(String name, String column, int sequence) {
        return JSONObject.of("name", name, "columnName", column, "sequence", sequence, "unique", true,
                "direction", "A", "type", (int) DatabaseMetaData.tableIndexOther);
    }

    private static JSONObject physical(String tableName, String rule, JSONObject... indexes) {
        return JSONObject.of("source", "jdbc-verification", "tableName", tableName,
                "unquotedIdentifierCase", rule, "columns", JSONArray.of(
                        JSONObject.of("columnName", "ID"), JSONObject.of("columnName", "REQUEST_NO")),
                "indexes", JSONArray.of((Object[]) indexes));
    }

    @Test
    void lowerTableRuleDoesNotFoldExactNativeIndexAndColumnNames() throws Exception {
        // Reproduce a table-only lowercase JDBC rule with real uppercase index/column rows.
        // The database is private H2; only the JDBC case declarations are mocked.
        try (Connection actual = DriverManager.getConnection("jdbc:h2:mem:index_case_" + UUID.randomUUID());
             var statement = actual.createStatement()) {
            statement.execute("create table \"sample\" (ID varchar(32), REQUEST_NO varchar(64))");
            statement.execute("create unique index UQ_REQUEST_NO on \"sample\" (REQUEST_NO)");
            DatabaseMetaData metadata = Mockito.mock(DatabaseMetaData.class,
                    AdditionalAnswers.delegatesTo(actual.getMetaData()));
            Mockito.when(metadata.storesLowerCaseIdentifiers()).thenReturn(true);
            Mockito.when(metadata.storesUpperCaseIdentifiers()).thenReturn(false);
            Connection connection = Mockito.mock(Connection.class, AdditionalAnswers.delegatesTo(actual));
            Mockito.when(connection.getMetaData()).thenReturn(metadata);
            JSONObject evidence = JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE");
            Assertions.assertEquals("sample", evidence.getString("tableName"));
            Assertions.assertEquals("lower", evidence.getString("unquotedIdentifierCase"));
            Assertions.assertEquals("UQ_REQUEST_NO", evidence.getJSONArray("indexes").getJSONObject(0).getString("name"));
            Assertions.assertEquals("REQUEST_NO", evidence.getJSONArray("indexes").getJSONObject(0).getString("columnName"));
            Assertions.assertEquals(List.of(), TableIndexPlanner.plan(
                    desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql, evidence, true));
        }
    }

    @Test
    void mysqlCaseInsensitiveIdentityUsesTheUniqueNativeSpelling() {
        JSONObject evidence = physical("sample", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1));
        String before = evidence.toJSONString();
        Assertions.assertEquals(List.of(), TableIndexPlanner.plan(
                desired("SAMPLE", "uq_request_no", "request_no"), DBType.MySql, evidence, true));
        Assertions.assertEquals(before, evidence.toJSONString(), "Planning does not rewrite native evidence");
    }

    @Test
    void otherDialectUsesItsDeclaredUnquotedRuleRatherThanBlindCaseInsensitivity() {
        TableStruct table = desired("SAMPLE", "uq_request_no", "request_no");
        Assertions.assertEquals(List.of(), TableIndexPlanner.plan(table, DBType.H2,
                physical("SAMPLE", "upper", index("UQ_REQUEST_NO", "REQUEST_NO", 1)), true));
        Assertions.assertEquals(1, TableIndexPlanner.plan(table, DBType.H2,
                physical("SAMPLE", "preserved", index("UQ_REQUEST_NO", "REQUEST_NO", 1)), true).size());
    }

    @Test
    void preservedNativeExactIdentityDoesNotRequireCaseConversion() {
        Assertions.assertEquals(List.of(), TableIndexPlanner.plan(
                desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.H2,
                physical("SAMPLE", "preserved", index("UQ_REQUEST_NO", "REQUEST_NO", 1)), true));
    }

    @Test
    void twoNativeIndexIdentitiesCannotBeMergedEvenWithAnExactMatch() {
        for (DBType dialect : List.of(DBType.MySql, DBType.H2)) {
            Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                    desired("SAMPLE", "uq_request_no", "REQUEST_NO"), dialect,
                    physical("SAMPLE", "upper", index("UQ_REQUEST_NO", "REQUEST_NO", 1),
                            index("uq_request_no", "REQUEST_NO", 1)), true));
        }
    }

    @Test
    void twoNativeColumnIdentitiesCannotBeMergedEvenWithAnExactMatch() {
        JSONObject evidence = physical("sample", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1));
        evidence.getJSONArray("columns").add(JSONObject.of("columnName", "request_no"));
        Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql, evidence, true));
    }

    @Test
    void conflictingUniquenessAndCompositeOrderRemainRejected() {
        TableStruct table = desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO", "ID");
        JSONObject wrongOrder = physical("sample", "lower", index("UQ_REQUEST_NO", "ID", 1),
                index("UQ_REQUEST_NO", "REQUEST_NO", 2));
        Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(table, DBType.MySql, wrongOrder, true));
        JSONObject nonUnique = physical("sample", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1));
        nonUnique.getJSONArray("indexes").getJSONObject(0).put("unique", false);
        Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql, nonUnique, true));
    }

    @Test
    void incompleteSequenceDirectionFilterAndUnsupportedTypeRemainRejected() {
        for (JSONObject override : List.of(JSONObject.of("sequence", 2), JSONObject.of("direction", "D"),
                JSONObject.of("filter", "REQUEST_NO is not null"), JSONObject.of("type", (int) DatabaseMetaData.tableIndexHashed))) {
            JSONObject evidence = physical("sample", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1));
            evidence.getJSONArray("indexes").getJSONObject(0).putAll(override);
            Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                    desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql, evidence, true));
        }
    }

    @Test
    void missingColumnEvidenceAndForeignTableAreRejected() {
        JSONObject missing = physical("sample", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1));
        missing.remove("columns");
        Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql, missing, true));
        Assertions.assertThrows(ObjectException.class, () -> TableIndexPlanner.plan(
                desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"), DBType.MySql,
                physical("foreign_table", "lower", index("UQ_REQUEST_NO", "REQUEST_NO", 1)), true));
    }

    @Test
    void absentIndexAddsOnlyRequestedDdlAndDoesNotRemoveExistingIndexes() {
        JSONObject evidence = physical("sample", "lower", index("KEEP_ME", "ID", 1));
        // A publish plan may add REQUEST_NO before its index; the physical column need not exist yet.
        evidence.put("columns", JSONArray.of(JSONObject.of("columnName", "ID")));
        String before = evidence.toJSONString();
        List<String> plan = TableIndexPlanner.plan(desired("SAMPLE", "UQ_REQUEST_NO", "REQUEST_NO"),
                DBType.MySql, evidence, true);
        Assertions.assertEquals(List.of("create unique index UQ_REQUEST_NO on SAMPLE (REQUEST_NO)"), plan);
        Assertions.assertEquals(before, evidence.toJSONString());
    }
}
