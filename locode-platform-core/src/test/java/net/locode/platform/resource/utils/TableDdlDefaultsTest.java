package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.ddl.TableDdlDefaults;
import com.centit.support.database.ddl.TableFieldEquivalence;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class TableDdlDefaultsTest {
    @Test
    void postgresOracleUnboundedNumberPreservesFractionsAndConvergesWithJdbc() {
        MetaColumn source = new MetaColumn(); source.setColumnName("AMOUNT");
        source.setFieldType("decimal"); source.setColumnType("decimal"); source.setColumnLength(24); source.setScale(-127);
        MetaTable table = new MetaTable(); table.setTableName("UNBOUNDED_TEST"); table.addColumn(source);
        var ddl = TableDdlDefaults.wrap(GeneralDDLOperations.createDDLOperations(DBType.PostgreSql), DBType.PostgreSql);
        String create = ddl.makeCreateTableSql(TableStructureState.ddlProjection(table, DBType.PostgreSql), true);
        Assertions.assertTrue(create.matches("(?is).*AMOUNT numeric(?:[,\\s)]).*"), create);
        Assertions.assertFalse(create.toLowerCase().contains("decimal(24)"), create);
        MetaColumn physical = new MetaColumn(); physical.setColumnName("AMOUNT"); physical.setFieldType("decimal");
        physical.setColumnType("numeric"); physical.setColumnLength(131089); physical.setScale(0);
        Assertions.assertTrue(TableFieldEquivalence.sameDatabaseType(source, physical, DBType.PostgreSql));
        Assertions.assertTrue(ddl.makeModifyColumnSqls("UNBOUNDED_TEST", physical, source).isEmpty());
        physical.setColumnLength(24);
        Assertions.assertFalse(TableFieldEquivalence.sameDatabaseType(source, physical, DBType.PostgreSql));
        var alter = ddl.makeModifyColumnSqls("UNBOUNDED_TEST", physical, source);
        Assertions.assertFalse(alter.isEmpty());
        Assertions.assertTrue(alter.stream().allMatch(sql -> !sql.toLowerCase().contains("decimal(24)")), alter.toString());
        source.setScale(-2);
        Assertions.assertFalse(TableFieldEquivalence.sameDatabaseType(source, physical, DBType.PostgreSql));
        source.setScale(-127);
        Assertions.assertFalse(TableFieldEquivalence.sameDatabaseType(source, physical, DBType.MySql));
        Assertions.assertEquals(-127, source.getScale());
    }
    @Test
    void postgresReadbackCastsAndTransactionTimeDefaultsAreEquivalent() {
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("'DRAFT'", FieldType.STRING, DBType.PostgreSql, false),
                TableDdlDefaults.normalizeDefaultValue("'DRAFT'::character varying", FieldType.STRING, DBType.PostgreSql, true));
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("CURRENT_TIMESTAMP", FieldType.DATETIME, DBType.PostgreSql, false),
                TableDdlDefaults.normalizeDefaultValue("now()", FieldType.DATETIME, DBType.PostgreSql, true));
        Assertions.assertNotEquals(
                TableDdlDefaults.normalizeDefaultValue("' a '", FieldType.STRING, DBType.PostgreSql, false),
                TableDdlDefaults.normalizeDefaultValue("'a'::text", FieldType.STRING, DBType.PostgreSql, true));
        Assertions.assertNotEquals(
                TableDdlDefaults.normalizeDefaultValue("clock_timestamp()", FieldType.DATETIME, DBType.PostgreSql, false),
                TableDdlDefaults.normalizeDefaultValue("now()", FieldType.DATETIME, DBType.PostgreSql, true));
    }
    private String h2(String value) {
        return TableDdlDefaults.normalizeDefaultValue(value, FieldType.STRING, DBType.H2, true);
    }

    @Test
    void distinguishesAbsentEmptyLiteralAndExpressions() {
        Assertions.assertEquals("", h2(null));
        Assertions.assertNotEquals(h2(null), h2("''"));
        Assertions.assertNotEquals(h2("'CURRENT_TIMESTAMP'"), h2("CURRENT_TIMESTAMP"));
        Assertions.assertNotEquals(h2("'NULL'"), h2("NULL"));
        Assertions.assertNotEquals(h2("' '"), h2("''"));
        Assertions.assertNotEquals(h2("'A' || 'B'"), h2("'A'' || ''B'"));
    }

    @Test
    void standaloneNullKeywordConvergesWithoutRewritingLiteralsOrOtherExpressions() {
        for (DBType dialect : new DBType[]{DBType.H2, DBType.MySql, DBType.Oracle}) {
            Assertions.assertEquals("expression:NULL",
                    TableDdlDefaults.normalizeDefaultValue("null\n", FieldType.DATE, dialect, false));
            Assertions.assertEquals("expression:NULL",
                    TableDdlDefaults.normalizeDefaultValue(" NuLl ", FieldType.DATE, dialect, true));
        }
        Assertions.assertEquals(h2("NULL"), h2("null\n"));
        Assertions.assertNotEquals(h2(null), h2("NULL"));
        Assertions.assertEquals("literal:null", h2("'null'"));
        Assertions.assertEquals("literal:NULL", h2("'NULL'"));
        Assertions.assertNotEquals(h2("'null'"), h2("'NULL'"));
        Assertions.assertEquals("literal:null", TableDdlDefaults.normalizeDefaultValue("null", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("literal:NULL", TableDdlDefaults.normalizeDefaultValue("NULL", FieldType.TEXT, DBType.MySql, true));
        Assertions.assertEquals("expression:(null)", h2("(null)"));
        Assertions.assertEquals("expression:sysdate", h2("sysdate\n"));
        Assertions.assertNotEquals(h2("sysdate"), h2("SYSDATE"));
    }

    @Test
    void nullKeywordReadbackDoesNotRequestAnUnnecessaryDefaultAlteration() {
        MetaColumn physical = new MetaColumn(); physical.setColumnName("UPDATED_AT");
        physical.setFieldType(FieldType.DATE); physical.setColumnType("DATE");
        physical.setDefaultValue("NULL");
        MetaColumn requested = new MetaColumn(); requested.setColumnName("UPDATED_AT");
        requested.setFieldType(FieldType.DATE); requested.setColumnType("DATE");
        requested.setDefaultValue("null\n");
        var ddl = TableDdlDefaults.wrap(GeneralDDLOperations.createDDLOperations(DBType.H2), DBType.H2);
        Assertions.assertTrue(ddl.makeModifyColumnSqls("NULL_DEFAULT", physical, requested).isEmpty());
        Assertions.assertEquals("NULL", physical.getDefaultValue());
        Assertions.assertEquals("null\n", requested.getDefaultValue());
    }

    @Test
    void decodesH2UnicodeAndQuotedEscapesWithoutLosingLiteralKind() {
        Assertions.assertEquals(h2("'升'"), h2("U&'\\5347'"));
        Assertions.assertEquals(h2("'O''Brien'"), h2("U&'O''Brien'"));
        Assertions.assertEquals(h2("'C:\\files'"), h2("U&'C:\\\\files'"));
        Assertions.assertNotEquals(h2("'升'"), h2("升"));
    }

    @Test
    void equivalentDefaultSqlKeepsLabelChangesAndDoesNotMutateEitherDefinition() {
        MetaColumn oldColumn = new MetaColumn(); oldColumn.setColumnName("UNIT");
        oldColumn.setFieldType(FieldType.STRING); oldColumn.setColumnType("VARCHAR");
        oldColumn.setColumnLength(16); oldColumn.setScale(0);
        oldColumn.setFieldLabelName("旧名称"); oldColumn.setDefaultValue("U&'\\5347'");
        MetaColumn newColumn = new MetaColumn(); newColumn.setColumnName("UNIT");
        newColumn.setFieldType(FieldType.STRING); newColumn.setColumnType("VARCHAR");
        newColumn.setColumnLength(16); newColumn.setScale(0);
        newColumn.setFieldLabelName("新名称"); newColumn.setDefaultValue("'升'");
        var ddl = TableDdlDefaults.wrap(GeneralDDLOperations.createDDLOperations(DBType.H2), DBType.H2);
        Assertions.assertEquals(List.of("comment on column SAMPLE.UNIT is '新名称'"),
                ddl.makeModifyColumnSqls("SAMPLE", oldColumn, newColumn));
        Assertions.assertEquals("U&'\\5347'", oldColumn.getDefaultValue());
        Assertions.assertEquals("旧名称", oldColumn.getFieldLabelName());
        Assertions.assertEquals("'升'", newColumn.getDefaultValue());
        newColumn.setDefaultValue("'桶'");
        Assertions.assertEquals(List.of("alter table SAMPLE alter column UNIT set default '桶'",
                "comment on column SAMPLE.UNIT is '新名称'"),
                ddl.makeModifyColumnSqls("SAMPLE", oldColumn, newColumn));
    }

    @Test
    void mysqlBareCharacterDefaultsNeedBothPhysicalSourceAndDialect() {
        Assertions.assertEquals("literal:", TableDdlDefaults.normalizeDefaultValue("", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("literal: ", TableDdlDefaults.normalizeDefaultValue(" ", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("literal:升", TableDdlDefaults.normalizeDefaultValue("升", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("literal:'升'", TableDdlDefaults.normalizeDefaultValue("'升'", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("literal:U&'\\5347'", TableDdlDefaults.normalizeDefaultValue("U&'\\5347'", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("expression:升", TableDdlDefaults.normalizeDefaultValue("升", FieldType.STRING, DBType.MySql, false));
        Assertions.assertEquals("expression:升", TableDdlDefaults.normalizeDefaultValue("升", FieldType.STRING, null, true));
        Assertions.assertEquals("expression:(uuid())", TableDdlDefaults.normalizeDefaultValue("(uuid())", FieldType.STRING, DBType.MySql, true));
        MetaTable physical = new MetaTable(); physical.setTableName("SAMPLE");
        MetaColumn column = new MetaColumn(); column.setColumnName("MARK"); column.setFieldType(FieldType.STRING); column.setColumnType("VARCHAR");
        column.setDefaultValue(""); physical.addColumn(column);
        var emptyLiteral = TableStructureState.canonical(physical, null, DBType.MySql, true);
        column.setDefaultValue("''");
        Assertions.assertEquals(emptyLiteral, TableStructureState.canonical(physical, null, DBType.MySql, false));
        column.setDefaultValue(null);
        Assertions.assertNotEquals(emptyLiteral, TableStructureState.canonical(physical, null, DBType.MySql, true));
    }

    @Test
    void typedNumericConstantsConvergeButExpressionTextRemainsDistinct() {
        Assertions.assertEquals(h2("0"), h2("'0'"));
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("'0.0'", FieldType.LONG, DBType.H2, false),
                TableDdlDefaults.normalizeDefaultValue("0", FieldType.LONG, DBType.H2, true));
        for (String type : new String[]{FieldType.NUMBER, FieldType.MONEY}) {
            Assertions.assertEquals("number:12345678901234567890.1234",
                    TableDdlDefaults.normalizeDefaultValue("'12345678901234567890.123400'", type, DBType.H2, false));
            Assertions.assertEquals(
                    TableDdlDefaults.normalizeDefaultValue("'0.00'", type, DBType.H2, false),
                    TableDdlDefaults.normalizeDefaultValue("0", type, DBType.H2, true));
        }
        Assertions.assertNotEquals(h2("CURRENT_TIMESTAMP"), h2("current_timestamp"));
        Assertions.assertNotEquals(h2("(1 + 2)"), h2("(1+2)"));
    }

    @Test
    void mysqlBooleanConstantsConvergeWithNativeNumericDefaultsWithoutRewritingLiterals() {
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("1", FieldType.STRING, DBType.MySql, true),
                TableDdlDefaults.normalizeDefaultValue("true", FieldType.STRING, DBType.MySql, false));
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("0", FieldType.STRING, DBType.MySql, true),
                TableDdlDefaults.normalizeDefaultValue("FALSE", FieldType.STRING, DBType.MySql, false));
        Assertions.assertEquals(
                TableDdlDefaults.normalizeDefaultValue("1", FieldType.INTEGER, DBType.MySql, true),
                TableDdlDefaults.normalizeDefaultValue("TRUE", FieldType.INTEGER, DBType.MySql, false));
        Assertions.assertNotEquals(
                TableDdlDefaults.normalizeDefaultValue("1", FieldType.STRING, DBType.MySql, true),
                TableDdlDefaults.normalizeDefaultValue("'true'", FieldType.STRING, DBType.MySql, false));
        Assertions.assertEquals("literal:true", TableDdlDefaults.normalizeDefaultValue("true", FieldType.STRING, DBType.MySql, true));
        Assertions.assertEquals("expression:true", TableDdlDefaults.normalizeDefaultValue("true", FieldType.STRING, DBType.H2, false));
        Assertions.assertEquals("expression:(true)", TableDdlDefaults.normalizeDefaultValue("(true)", FieldType.STRING, DBType.MySql, false));

        MetaColumn physical = new MetaColumn(); physical.setColumnName("FLAG");
        physical.setFieldType(FieldType.STRING); physical.setColumnType("VARCHAR");
        physical.setColumnLength(1); physical.setScale(0); physical.setDefaultValue("1");
        MetaColumn requested = new MetaColumn(); requested.setColumnName("FLAG");
        requested.setFieldType(FieldType.STRING); requested.setColumnType("varchar");
        requested.setColumnLength(1); requested.setScale(0); requested.setDefaultValue("true");
        var ddl = TableDdlDefaults.wrap(GeneralDDLOperations.createDDLOperations(DBType.MySql), DBType.MySql);
        Assertions.assertEquals(List.of(), ddl.makeModifyColumnSqls("MYSQL_BOOLEAN_DEFAULT", physical, requested));
        requested.setDefaultValue("false");
        Assertions.assertTrue(ddl.makeModifyColumnSqls("MYSQL_BOOLEAN_DEFAULT", physical, requested).get(0).contains(" default false "));
        Assertions.assertEquals("1", physical.getDefaultValue());
        Assertions.assertEquals("false", requested.getDefaultValue());
    }

    @Test
    void mysqlProjectionUsesLargeBinaryAndSingleFixedPrecisionDefinitions() {
        TableStruct table = new TableStruct(); table.setTableName("GENERIC_TYPES"); table.setTableType("T");
        JSONArray columns = new JSONArray();
        String[] types = {FieldType.IDENTITY, FieldType.FILE_ID, FieldType.ENUM_NAME, FieldType.MONEY,
                FieldType.BYTE_ARRAY, FieldType.FILE, FieldType.JSON_OBJECT};
        for (int i = 0; i < types.length; i++) columns.add(JSONObject.of("columnName", "COL_" + i,
                "fieldType", types[i], "primaryKey", i == 0, "mandatory", i == 0));
        table.setMetadataJson(JSONObject.of("columns", columns));
        var projected = table.toTableInfo(DBType.MySql);
        String sql = GeneralDDLOperations.createDDLOperations(DBType.MySql).makeCreateTableSql(projected).toLowerCase();
        Assertions.assertTrue(sql.contains("bigint auto_increment"), sql);
        Assertions.assertTrue(sql.contains("col_1 varchar(64)"), sql);
        Assertions.assertTrue(sql.contains("col_2 varchar(64)"), sql);
        Assertions.assertTrue(sql.contains("decimal(24,4)"), sql);
        Assertions.assertTrue(sql.contains("col_4 blob") && sql.contains("col_5 blob"), sql);
        Assertions.assertTrue(sql.contains("longtext"), sql);
        Assertions.assertFalse(sql.contains("varbinary") || sql.contains("(64)("), sql);
        Assertions.assertTrue(projected.findFieldByColumn("COL_0").isAutoIncrement());
    }
}
