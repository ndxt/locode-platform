package net.locode.platform.resource.service.impl;

import net.locode.platform.framework.dictionary.DictionaryMapColumn;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class MetaObjectServiceImplDictionaryColumnTest {

    @Test
    void simpleDictionaryUserAndUnitReferencesKeepDescDerivedFieldContract() {
        MetaTable table = new MetaTable();
        table.setTableId("table-1");
        table.setColumns(List.of(
                dictionaryColumn("status", "OrderStatus"),
                dictionaryColumn("creator", "userCode"),
                dictionaryColumn("own_unit", "unitCode")));
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getTableInfo("table-1")).thenReturn(table);
        MetaObjectServiceImpl service = new MetaObjectServiceImpl();
        ReflectionTestUtils.setField(service, "metaDataCache", cache);

        Map<String, DictionaryMapColumn> mappings = service.fetchDictionaryMapColumns("table-1")
                .stream().collect(Collectors.toMap(
                        DictionaryMapColumn::getFieldName, Function.identity()));

        assertEquals("statusDesc", mappings.get("status").getMapFieldName());
        assertEquals("OrderStatus", mappings.get("status").getDictCatalog());
        assertEquals("creatorDesc", mappings.get("creator").getMapFieldName());
        assertEquals("userCode", mappings.get("creator").getDictCatalog());
        assertEquals("ownUnitDesc", mappings.get("ownUnit").getMapFieldName());
        assertEquals("unitCode", mappings.get("ownUnit").getDictCatalog());
    }

    private static MetaColumn dictionaryColumn(String columnName, String catalogCode) {
        MetaColumn column = new MetaColumn("table-1", columnName);
        column.setReferenceType("1");
        column.setReferenceData(catalogCode);
        return column;
    }
}
