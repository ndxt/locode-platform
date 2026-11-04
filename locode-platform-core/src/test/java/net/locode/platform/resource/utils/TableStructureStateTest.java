package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.ddl.TableDdlDefaults;
import com.centit.support.database.ddl.TableFieldEquivalence;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.DDLUtils;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

class TableStructureStateTest {
    @Test void postgresNativeTypeAliasesHaveTheSamePhysicalMeaning() {
        for (String[] names : new String[][]{{"INT2", "SMALLINT"}, {"INT4", "INTEGER"}, {"INT8", "BIGINT"},
                {"FLOAT4", "REAL"}, {"FLOAT8", "DOUBLE PRECISION"}, {"BOOL", "BOOLEAN"}, {"BPCHAR", "CHAR"}})
            Assertions.assertEquals(FieldType.mapToFieldType(names[1], DBType.PostgreSql),
                    FieldType.mapToFieldType(names[0], DBType.PostgreSql));
        Assertions.assertNotEquals(FieldType.mapToFieldType("BIGINT", DBType.PostgreSql),
                FieldType.mapToFieldType("CUSTOM_INT8", DBType.PostgreSql));
        Assertions.assertNotEquals(FieldType.mapToFieldType("INT8", DBType.MySql),
                FieldType.mapToFieldType("BIGINT", DBType.MySql));
        MetaColumn intended = new MetaColumn(); intended.setColumnType("BIGINT"); intended.setFieldType("long");
        intended.setColumnLength(18); MetaColumn actual = new MetaColumn(); actual.setColumnType("int8");
        actual.setFieldType("long"); actual.setColumnLength(19);
        Assertions.assertTrue(TableFieldEquivalence.sameDatabaseType(intended, actual, DBType.PostgreSql));
    }
    private MetaTable decimal(int length, int scale) {
        MetaColumn column = new MetaColumn();
        column.setColumnName("AMOUNT"); column.setFieldType(FieldType.NUMBER);
        column.setColumnType("DECIMAL"); column.setColumnLength(length); column.setScale(scale);
        MetaTable table = new MetaTable(); table.setTableName("NUMERIC_TEST"); table.setTableType("T");
        table.setColumns(List.of(column));
        return table;
    }

    @Test void h2ComparisonUsesTheEmittedDecimalPrecisionWithoutChangingTheSource() {
        MetaTable source = decimal(0, -127), target = decimal(24, 0);
        MetaTable projection = TableStructureState.ddlProjection(source, DBType.H2);
        Assertions.assertEquals(24, projection.getColumns().get(0).getMaxLength());
        Assertions.assertEquals(0, projection.getColumns().get(0).getScale());
        Assertions.assertTrue(DDLUtils.makeAlterTableSqlList(projection, target, DBType.H2, null).isEmpty());
        Assertions.assertEquals(TableStructureState.canonical(source, null, DBType.H2, false),
                TableStructureState.canonical(target, null, DBType.H2, true));
        Assertions.assertEquals(TableStructureState.physical(source, DBType.H2), TableStructureState.physical(target, DBType.H2));
        Assertions.assertTrue(TableFieldEquivalence.sameDatabaseType(source.getColumns().get(0), target.getColumns().get(0), DBType.H2));
        Assertions.assertEquals(0, source.getColumns().get(0).getMaxLength());
        Assertions.assertEquals(-127, source.getColumns().get(0).getScale());
    }

    @Test void meaningfulNegativeAndPositiveScalesRemainDistinctOutsideH2() {
        MetaTable negative = decimal(12, -2), zero = decimal(12, 0), positive = decimal(12, 2);
        Assertions.assertEquals(-2, TableStructureState.ddlProjection(negative, DBType.Oracle).getColumns().get(0).getScale());
        Assertions.assertNotEquals(TableStructureState.canonical(negative, null, DBType.Oracle, false),
                TableStructureState.canonical(zero, null, DBType.Oracle, true));
        Assertions.assertFalse(TableFieldEquivalence.sameDatabaseType(negative.getColumns().get(0), zero.getColumns().get(0), DBType.Oracle));
        Assertions.assertNotEquals(TableStructureState.canonical(positive, null, DBType.H2, false),
                TableStructureState.canonical(zero, null, DBType.H2, true));
    }

    private MetaTable keys(String... names) {
        MetaTable table = new MetaTable(); table.setTableName("COMPOSITE_KEY"); table.setTableType("T");
        for (String name : names) {
            MetaColumn column = new MetaColumn(); column.setColumnName(name); column.setColumnType("VARCHAR");
            column.setFieldType(FieldType.STRING); column.setColumnLength(20); column.setPrimaryKey(true);
            column.setMandatory(true); table.addColumn(column);
        }
        return table;
    }

    private JSONArray evidence() {
        return JSONArray.of(JSONObject.of("columnName", "B", "sequence", 1),
                JSONObject.of("columnName", "A", "sequence", 2));
    }

    @Test void primaryKeySequenceSurvivesDdlProjectionAndJsonDespiteUnorderedColumns() {
        MetaTable stored = keys("A", "B"), pending = keys("B", "A");
        stored.getColumns().get(0).setColumnOrder(1); stored.getColumns().get(1).setColumnOrder(2);
        TableStructureState.applyPrimaryKeyOrder(stored, evidence(), false);
        TableStructureState.applyPrimaryKeyOrder(pending, evidence(), true);
        MetaTable projected = TableStructureState.ddlProjection(stored, DBType.H2);
        Assertions.assertEquals(List.of("B", "A"), projected.getPkFields().stream().map(c -> c.getColumnName()).toList());
        Assertions.assertTrue(DDLUtils.makeAlterTableSqlList(pending, projected, DBType.H2, null).isEmpty());
        Assertions.assertEquals(2, JSONObject.from(stored.getColumns().get(0)).getIntValue("primaryKeyOrder"));
        Assertions.assertEquals(1, stored.getColumns().get(0).getColumnOrder());
    }

    @Test void explicitKeyReorderingAndMembershipChangesAreStillRejected() {
        MetaTable existing = keys("A", "B"); TableStructureState.applyPrimaryKeyOrder(existing, evidence(), false);
        MetaTable reordered = keys("A", "B");
        reordered.getColumns().get(0).setPrimaryKeyOrder(1); reordered.getColumns().get(1).setPrimaryKeyOrder(2);
        TableStructureState.applyPrimaryKeyOrder(reordered, evidence(), true);
        Assertions.assertThrows(UnsupportedOperationException.class,
                () -> DDLUtils.makeAlterTableSqlList(reordered, existing, DBType.H2, null));
        MetaTable removed = keys("B"); TableStructureState.applyPrimaryKeyOrder(removed, evidence(), true);
        Assertions.assertThrows(UnsupportedOperationException.class,
                () -> DDLUtils.makeAlterTableSqlList(removed, existing, DBType.H2, null));
    }

    @Test void incompleteKeySequenceIsNotGuessedFromDisplayOrAlphabeticalOrder() {
        Assertions.assertThrows(ObjectException.class, () -> TableStructureState.applyPrimaryKeyOrder(keys("A", "B"), null, false));
        Assertions.assertThrows(ObjectException.class, () -> TableStructureState.applyPrimaryKeyOrder(keys("A", "B"),
                JSONArray.of(JSONObject.of("columnName", "A", "sequence", 2), JSONObject.of("columnName", "B", "sequence", 3)), false));
        MetaTable partial = keys("A", "B"); partial.getColumns().get(0).setPrimaryKeyOrder(1);
        Assertions.assertThrows(ObjectException.class, () -> TableStructureState.applyPrimaryKeyOrder(partial, evidence(), true));
    }

    @Test void addingAMissingPrimaryKeyUsesExplicitSequenceInsteadOfDisplayOrder() {
        MetaTable pending = keys("A", "B"), existing = keys("A", "B");
        pending.getColumns().get(0).setPrimaryKeyOrder(2); pending.getColumns().get(1).setPrimaryKeyOrder(1);
        existing.getColumns().forEach(column -> column.setPrimaryKey(false));
        List<String> sql = new ArrayList<>();
        TableDdlDefaults.appendChangeSqls(sql, pending, existing,
                GeneralDDLOperations.createDDLOperations(DBType.H2), DBType.H2);
        Assertions.assertEquals(List.of("alter table COMPOSITE_KEY add primary key (B, A)"), sql);
    }

    @Test void restoringDraftRetainsThePhysicalKeySequenceInExistingJsonStorage() {
        MetaTable existing = keys("A", "B");
        TableStruct restored = TableStructureState.restore(existing,
                JSONObject.of("primaryKeys", evidence(), "indexes", new JSONArray()), null);
        Assertions.assertEquals(List.of("B", "A"), restored.toTableInfo(DBType.H2).getPkFields().stream().map(c -> c.getColumnName()).toList());
        Assertions.assertEquals(0, existing.getColumns().get(0).getPrimaryKeyOrder());
    }
}
