package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import com.centit.support.database.metadata.JdbcTableVerification;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;
import java.util.stream.Stream;

/** Real native JDBC evidence, compared with the same logical metadata projection used by normal publication. */
class ProjectImportPhysicalVerificationH2Test {
    @Test
    void normalH2PublicationWithBaseTableAliasesDefaultsPrecisionAndIdentityCanBeVerified() throws Exception {
        try (Fixture fixture = new Fixture()) {
            JSONObject nativeTable = fixture.read();
            Assertions.assertEquals("BASE TABLE", nativeTable.getString("tableType"));
            Assertions.assertEquals("CHARACTER VARYING", column(nativeTable, "EMPTY_TEXT").getString("columnType"));
            Assertions.assertEquals("YES", column(nativeTable, "ID").getString("autoIncrement"));
            Assertions.assertEquals("''", column(nativeTable, "EMPTY_TEXT").getJSONObject("defaultDefinition").getString("expression"));
            Assertions.assertFalse(column(nativeTable, "NO_DEFAULT_TEXT").getJSONObject("defaultDefinition").getBooleanValue("present"));
            Assertions.assertEquals(12, column(nativeTable, "AMOUNT").getIntValue("maxLength"));
            Assertions.assertEquals(3, column(nativeTable, "AMOUNT").getIntValue("scale"));
            Assertions.assertEquals("Business amount", fixture.metadata.getColumns().stream().filter(value -> "AMOUNT".equals(value.getColumnName())).findFirst().orElseThrow().getFieldLabelName());
            Assertions.assertEquals(JSONArray.of("check constraints, triggers and runtime behavior"),
                    ProjectImportSessionManagerImpl.verifyTable(fixture.draft, fixture.metadata, nativeTable, DBType.H2),
                    "The fixed verification scope exclusion is not a field conversion failure");
            try (Statement query = fixture.connection.createStatement(); var rows = query.executeQuery("select count(*) from SAMPLE")) {
                Assertions.assertTrue(rows.next()); Assertions.assertEquals(0, rows.getInt(1));
            }
        }
    }

    @ParameterizedTest(name = "{2} drift on {1} remains a blocker")
    @MethodSource("nativeDrifts")
    void actualPhysicalDriftStillBlocksWithALocalizableDifference(String sql, String columnName, String field) throws Exception {
        try (Fixture fixture = new Fixture()) {
            fixture.execute(sql);
            JSONObject physical = fixture.read();
            ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> fixture.verify(physical));
            JSONObject difference = difference(failure, "physical", columnName, field);
            Assertions.assertTrue(difference.containsKey("expected")); Assertions.assertTrue(difference.containsKey("actual"));
            Assertions.assertNotEquals(difference.get("expected"), difference.get("actual"));
        }
    }

    static Stream<Arguments> nativeDrifts() {
        return Stream.of(
                Arguments.of("alter table SAMPLE alter column AMOUNT bigint", "AMOUNT", "type"),
                Arguments.of("alter table SAMPLE alter column EMPTY_TEXT varchar(48)", "EMPTY_TEXT", "length"),
                Arguments.of("alter table SAMPLE alter column AMOUNT decimal(15,3)", "AMOUNT", "length"),
                Arguments.of("alter table SAMPLE alter column AMOUNT decimal(12,4)", "AMOUNT", "scale"),
                Arguments.of("alter table SAMPLE alter column AMOUNT set default 7", "AMOUNT", "default"),
                Arguments.of("alter table SAMPLE alter column EMPTY_TEXT drop default", "EMPTY_TEXT", "default"),
                Arguments.of("alter table SAMPLE alter column NO_DEFAULT_TEXT set default ''", "NO_DEFAULT_TEXT", "default"),
                Arguments.of("alter table SAMPLE alter column LITERAL_EXPRESSION set default CURRENT_TIMESTAMP", "LITERAL_EXPRESSION", "default"),
                Arguments.of("alter table SAMPLE drop column LITERAL_EXPRESSION", "LITERAL_EXPRESSION", "presence"),
                Arguments.of("alter table SAMPLE alter column EMPTY_TEXT set not null", "EMPTY_TEXT", "mandatory"),
                Arguments.of("alter table SAMPLE drop primary key", "ID", "primaryKey"),
                Arguments.of("alter table SAMPLE alter column ID drop identity", "ID", "type"),
                Arguments.of("drop index UQ_SAMPLE_EMPTY", null, "indexes"));
    }

    @Test
    void emptyLiteralAndQuotedExpressionKeepTheirDistinctDefaultEvidence() throws Exception {
        try (Fixture empty = new Fixture(); Fixture expression = new Fixture()) {
            empty.execute("alter table SAMPLE alter column EMPTY_TEXT drop default");
            JSONObject emptyPhysical = empty.read();
            JSONObject absent = difference(Assertions.assertThrows(ObjectException.class, () -> empty.verify(emptyPhysical)), "physical", "EMPTY_TEXT", "default");
            Assertions.assertEquals("literal:", absent.getString("expected")); Assertions.assertEquals("", absent.getString("actual"));
            expression.execute("alter table SAMPLE alter column LITERAL_EXPRESSION set default CURRENT_TIMESTAMP");
            JSONObject expressionPhysical = expression.read();
            JSONObject changed = difference(Assertions.assertThrows(ObjectException.class, () -> expression.verify(expressionPhysical)), "physical", "LITERAL_EXPRESSION", "default");
            Assertions.assertEquals("literal:CURRENT_TIMESTAMP", changed.getString("expected"));
            Assertions.assertEquals("expression:CURRENT_TIMESTAMP", changed.getString("actual"));
        }
    }

    @Test
    void logicalMetadataDriftRemainsSeparateFromTheVerifiedPhysicalTable() throws Exception {
        try (Fixture fixture = new Fixture()) {
            fixture.metadata.getColumns().stream().filter(value -> "AMOUNT".equals(value.getColumnName())).findFirst().orElseThrow().setFieldLabelName("Changed business label");
            JSONObject physical = fixture.read();
            JSONObject changed = difference(Assertions.assertThrows(ObjectException.class, () -> fixture.verify(physical)), "metadata", "AMOUNT", "fieldLabelName");
            Assertions.assertEquals("Business amount", changed.getString("expected")); Assertions.assertEquals("Changed business label", changed.getString("actual"));
        }
    }

    @Test
    void unknownNativeTableTypeIsReportedAsUnverifiedWithoutInventingAClassification() throws Exception {
        try (Fixture fixture = new Fixture()) {
            JSONObject physical = fixture.read(); physical.put("tableType", "UNSUPPORTED NATIVE OBJECT");
            JSONArray unverified = ProjectImportSessionManagerImpl.verifyTable(fixture.draft, fixture.metadata, physical, DBType.H2);
            Assertions.assertTrue(unverified.contains("physical-table-type")); Assertions.assertEquals("UNSUPPORTED NATIVE OBJECT", physical.getString("tableType"));
        }
    }

    private static JSONObject difference(ObjectException failure, String layer, String columnName, String field) {
        JSONObject details = Assertions.assertInstanceOf(JSONObject.class, failure.getObjectData());
        Assertions.assertEquals(layer, details.getString("layer"));
        JSONArray differences = details.getJSONArray("differences"); Assertions.assertNotNull(differences); Assertions.assertFalse(differences.isEmpty());
        Assertions.assertTrue(details.getIntValue("differenceCount") >= differences.size());
        return differences.stream().map(value -> (JSONObject) value)
                .filter(value -> field.equals(value.getString("field")) && java.util.Objects.equals(columnName, value.getString("columnName")))
                .findFirst().orElseThrow(() -> new AssertionError("Expected " + layer + " difference " + columnName + "." + field + ": " + details));
    }

    private static JSONObject column(JSONObject table, String name) {
        return table.getJSONArray("columns").stream().map(value -> (JSONObject) value).filter(value -> name.equals(value.getString("columnName"))).findFirst().orElseThrow();
    }

    private static final class Fixture implements AutoCloseable {
        final Connection connection;
        final TableStruct draft;
        final MetaTable metadata;
        Fixture() throws Exception {
            connection = DriverManager.getConnection("jdbc:h2:mem:import_physical_" + UUID.randomUUID());
            JSONObject id = definition("ID", FieldType.IDENTITY, 0, null); id.put("primaryKey", true); id.put("mandatory", true);
            JSONObject empty = definition("EMPTY_TEXT", FieldType.STRING, 32, "''");
            JSONObject absent = definition("NO_DEFAULT_TEXT", FieldType.STRING, 32, null);
            JSONObject literal = definition("LITERAL_EXPRESSION", FieldType.STRING, 64, "'CURRENT_TIMESTAMP'");
            JSONObject amount = definition("AMOUNT", FieldType.NUMBER, 12, "'0.000'"); amount.put("scale", 3); amount.put("mandatory", true); amount.put("fieldLabelName", "Business amount");
            JSONObject created = definition("CREATED_AT", FieldType.DATETIME, 0, "CURRENT_TIMESTAMP");
            JSONObject body = JSONObject.of("tableId", "source-metadata", "serviceId", "source-db", "tableName", "SAMPLE", "tableType", "T",
                    "tableLabelName", "Business table", "tableComment", "Logical publication properties", "accessType", "N",
                    "columns", JSONArray.of(id, empty, absent, literal, amount, created));
            draft = ProjectMetadataDraftProjection.draft(body, "target-db", "actual-draft", "source-metadata");
            draft.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName", "UQ_SAMPLE_EMPTY", "indexType", "UNIQUE", "indexFields", JSONArray.of("EMPTY_TEXT"))));
            // Normal publication preserves the semantic/ORM metadata rather than replacing it with JDBC-only column labels.
            metadata = draft.toTableInfo(DBType.H2); metadata.setTableId("actual-metadata");
            execute("create table SAMPLE (ID bigint generated by default as identity primary key, EMPTY_TEXT varchar(32) default '', NO_DEFAULT_TEXT varchar(32), "
                    + "LITERAL_EXPRESSION varchar(64) default 'CURRENT_TIMESTAMP', AMOUNT decimal(12,3) default 0.000 not null, CREATED_AT timestamp default CURRENT_TIMESTAMP)");
            execute("create unique index UQ_SAMPLE_EMPTY on SAMPLE(EMPTY_TEXT)");
        }
        void execute(String sql) throws Exception { try (Statement statement = connection.createStatement()) { statement.execute(sql); } }
        JSONObject read() throws Exception { return JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE"); }
        void verify(JSONObject physical) { ProjectImportSessionManagerImpl.verifyTable(draft, metadata, physical, DBType.H2); }
        @Override public void close() throws Exception { connection.close(); }
    }

    private static JSONObject definition(String name, String type, int length, String defaultValue) {
        JSONObject column = JSONObject.of("tableId", "source-metadata", "columnName", name, "fieldType", type,
                "columnType", type, "columnLength", length, "scale", 0, "primaryKey", false, "mandatory", false,
                "fieldLabelName", name, "accessType", "N", "lazyFetch", false);
        if (defaultValue != null) column.put("defaultValue", defaultValue);
        return column;
    }
}
