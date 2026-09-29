package net.locode.platform.resource.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 乐观锁版本字段期望值解析测试：
 * checkVersionField 兼容属性名与列名（忽略大小写）两种写法，统一规范化为属性名；
 * 字段不存在、数据未携带旧值时 fail-fast 报错，避免版本条件被静默丢弃。
 */
class MetaObjectServiceImplCheckVersionTest {

    @Test
    void notConfiguredThrowsConfigError() {
        MetaTable table = tableWithVersionField(" ");
        ObjectException ex = assertThrows(ObjectException.class,
            () -> MetaObjectServiceImpl.buildExpectedVersionValues(table, Map.of("orderId", "o1")));
        assertTrue(ex.getMessage().contains("version_field_missing"));
    }

    @Test
    void unknownFieldThrowsConfigError() {
        MetaTable table = tableWithVersionField("NOT_EXIST_FIELD");
        ObjectException ex = assertThrows(ObjectException.class,
            () -> MetaObjectServiceImpl.buildExpectedVersionValues(table, Map.of("dataVersion", 3)));
        assertTrue(ex.getMessage().contains("version_field_not_exist"));
    }

    @Test
    void missingOldValueThrowsValidateError() {
        MetaTable table = tableWithVersionField("dataVersion");
        ObjectException ex = assertThrows(ObjectException.class,
            () -> MetaObjectServiceImpl.buildExpectedVersionValues(table, Map.of("orderId", "o1")));
        assertTrue(ex.getMessage().contains("version_value_missing"));
    }

    @Test
    void propertyNameInputBuildsExpectedValues() {
        MetaTable table = tableWithVersionField("dataVersion, lastUpdateDate");
        Map<String, Object> expected = MetaObjectServiceImpl.buildExpectedVersionValues(table,
            Map.of("dataVersion", 3, "lastUpdateDate", "2026-09-28 10:00:00"));
        assertEquals(Map.of("dataVersion", 3, "lastUpdateDate", "2026-09-28 10:00:00"), expected);
    }

    @Test
    void columnNameInputNormalizesToPropertyName() {
        // 列名写法（忽略大小写）与属性名写法等价，输出统一为属性名
        MetaTable table = tableWithVersionField("DATA_VERSION,LAST_UPDATE_DATE");
        Map<String, Object> expected = MetaObjectServiceImpl.buildExpectedVersionValues(table,
            Map.of("dataVersion", 3, "lastUpdateDate", "2026-09-28 10:00:00"));
        assertEquals(Map.of("dataVersion", 3, "lastUpdateDate", "2026-09-28 10:00:00"), expected);
    }

    private static MetaTable tableWithVersionField(String checkVersionField) {
        MetaTable table = new MetaTable();
        table.setTableId("table-1");
        table.setCheckVersionField(checkVersionField);
        table.setColumns(List.of(
            new MetaColumn("table-1", "ORDER_ID"),
            new MetaColumn("table-1", "DATA_VERSION"),
            new MetaColumn("table-1", "LAST_UPDATE_DATE")));
        return table;
    }
}
