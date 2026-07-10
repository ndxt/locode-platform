package net.locode.platform.resource.po;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class MetaColumnTest {

    @Test
    void decimalColumnsExposeLengthAndZeroScale() {
        MetaColumn column = new MetaColumn("table-1", "area_size");
        column.setFieldType("decimal");
        column.setColumnType("DECIMAL");
        column.setColumnLength(24);
        column.setScale(0);

        assertEquals(24, column.getColumnLength());
        assertEquals(24, column.getMaxLength());
        assertEquals(0, column.getScale());
    }

    @Test
    void decimalColumnTypeExposesLengthWhenFieldTypeIsMissing() {
        MetaColumn column = new MetaColumn("table-1", "amount");
        column.setColumnType("NUMERIC");
        column.setColumnLength(18);
        column.setScale(2);

        assertEquals(18, column.getColumnLength());
        assertEquals(2, column.getScale());
    }

    @Test
    void dateColumnsKeepLengthHidden() {
        MetaColumn column = new MetaColumn("table-1", "create_time");
        column.setFieldType("date");
        column.setColumnType("DATETIME");
        column.setColumnLength(19);
        column.setScale(0);

        assertEquals(19, column.getColumnLength());
        assertEquals(0, column.getScale());
    }
}
