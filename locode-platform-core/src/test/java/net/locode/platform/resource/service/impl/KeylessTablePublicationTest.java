package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.DBType;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class KeylessTablePublicationTest {
    private MetaTable table() {
        MetaTable table = new MetaTable(); table.setTableName("SOURCE_KEYLESS"); table.setTableType("T");
        MetaColumn column = new MetaColumn(); column.setColumnName("ITEM_ID"); column.setColumnType("varchar");
        column.setFieldType("string"); column.setColumnLength(30); table.addColumn(column);
        return table;
    }
    @Test void postgresPublishesTheSourceDefinitionWithoutInventingAPrimaryKey() {
        MetaTable table = table();
        assertEquals(0, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.PostgreSql).getLeft());
        assertFalse(table.hasParmaryKey());
        assertEquals(-4, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.MySql).getLeft());
        assertEquals(-4, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.H2).getLeft());
    }
    @Test void invalidNamesAndMissingTypesStillFailBeforePhysicalPublication() {
        MetaTable table = table(); table.setTableName("BAD; DROP TABLE X");
        assertNotEquals(0, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.PostgreSql).getLeft());
        table.setTableName("GOOD"); table.getColumns().get(0).setColumnName("BAD COLUMN");
        assertNotEquals(0, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.PostgreSql).getLeft());
        table.getColumns().get(0).setColumnName("GOOD"); table.getColumns().get(0).setColumnType(null);
        assertNotEquals(0, TableStructManagerImpl.validatePhysicalDefinition(table, DBType.PostgreSql).getLeft());
    }
}
