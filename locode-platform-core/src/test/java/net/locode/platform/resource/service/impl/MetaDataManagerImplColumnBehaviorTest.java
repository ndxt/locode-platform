package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.Statement;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class MetaDataManagerImplColumnBehaviorTest {

    @Test
    void acceptsUuidOnThirtyTwoCharacterFieldForBothGenerationConditions() {
        MetaColumn persisted = column("type", "string", 32, false);
        MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
        MetaDataManagerImpl manager = manager(persisted, table(persisted), metaColumnDao);

        for (String condition : List.of("N", "A")) {
            MetaColumn submitted = column("type", "string", 32, false);
            submitted.setAutoCreateRule("U");
            submitted.setAutoCreateCondition(condition);
            submitted.setReferenceType("0");

            manager.updateMetaColumnWithNullField(submitted);
        }

        verify(metaColumnDao, times(2)).updateObjectWithNullField(any(MetaColumn.class));
    }

    @Test
    void rejectsUuidOnShortStringColumn() {
        MetaColumn persisted = column("type", "string", 16, false);
        MetaDataManagerImpl manager = manager(persisted, table(persisted));
        MetaColumn submitted = column("type", "string", 16, false);
        submitted.setAutoCreateRule("U");
        submitted.setAutoCreateCondition("N");
        submitted.setReferenceType("0");

        assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void rejectsUuidWhenRequestForgesPersistedNumericFieldAsString() {
        MetaColumn persisted = column("type", "long", 32, false);
        MetaDataManagerImpl manager = manager(persisted, table(persisted));
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("U");
        submitted.setAutoCreateCondition("N");
        submitted.setReferenceType("0");

        assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void rejectsChildOrderWhenRequestForgesPersistedNonPrimaryColumnAsPrimaryKey() {
        MetaColumn persisted = column("line_no", "long", 18, false);
        MetaColumn otherPrimaryKey = column("parent_id", "long", 18, true);
        MetaDataManagerImpl manager = manager(persisted, table(persisted, otherPrimaryKey));
        MetaColumn submitted = column("line_no", "long", 18, true);
        submitted.setAutoCreateRule("O");
        submitted.setAutoCreateCondition("N");
        submitted.setReferenceType("0");

        assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void rejectsUnsupportedGenerationCondition() {
        MetaColumn persisted = column("type", "string", 32, false);
        MetaDataManagerImpl manager = manager(persisted, table(persisted));
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("U");
        submitted.setAutoCreateCondition("X");
        submitted.setReferenceType("0");

        assertThrows(ObjectException.class,
            () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void rejectsMissingParametersForConstantFormulaAndSequenceRules() {
        MetaColumn persisted = column("type", "string", 32, false);
        MetaDataManagerImpl manager = manager(persisted, table(persisted));

        for (String rule : List.of("C", "F", "S")) {
            MetaColumn submitted = column("type", "string", 32, false);
            submitted.setAutoCreateRule(rule);
            submitted.setAutoCreateCondition("N");
            submitted.setAutoCreateParam("  ");
            submitted.setReferenceType("0");

            assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted), rule);
        }
    }

    @Test
    void acceptsParametersForConstantFormulaAndSequenceRules() {
        MetaColumn persisted = column("type", "string", 32, false);
        MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
        MetaDataManagerImpl manager = manager(persisted, table(persisted), metaColumnDao);
        List<String[]> rules = List.of(
            new String[]{"C", "DEFAULT"},
            new String[]{"F", "status + '-suffix'"},
            new String[]{"S", "SEQ_SAMPLE"});

        for (String[] rule : rules) {
            MetaColumn submitted = column("type", "string", 32, false);
            submitted.setAutoCreateRule(rule[0]);
            submitted.setAutoCreateCondition("A");
            submitted.setAutoCreateParam(rule[1]);
            submitted.setReferenceType("0");

            manager.updateMetaColumnWithNullField(submitted);
        }

        verify(metaColumnDao, times(3)).updateObjectWithNullField(any(MetaColumn.class));
    }

    @Test
    void rejectsDefaultDescFieldThatCollidesWithPhysicalColumn() {
        MetaColumn type = column("type", "string", 32, false);
        MetaColumn typeDesc = column("type_desc", "string", 100, false);
        MetaDataManagerImpl manager = manager(type, table(type, typeDesc));
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("N");
        submitted.setReferenceType("1");
        submitted.setReferenceData("userCode");

        assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void acceptsSimpleCatalogCodeForCompoundDictionaryReference() {
        MetaColumn type = column("type", "string", 32, false);
        MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
        MetaDataManagerImpl manager = manager(type, table(type), metaColumnDao);
        DictionaryManager dictionaryManager = dictionaryManager(manager);
        DataCatalog catalog = new DataCatalog();
        catalog.setCatalogCode("orderType");
        catalog.setTopUnit("tenant-1");
        when(dictionaryManager.getDataCatalog("orderType")).thenReturn(catalog);
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("N");
        submitted.setReferenceType("4");
        submitted.setReferenceData("orderType");

        manager.updateMetaColumnWithNullField(submitted);

        verify(dictionaryManager).getDataCatalog("orderType");
        verify(metaColumnDao).updateObjectWithNullField(submitted);
    }

    @Test
    void acceptsJsonMappingsForCompoundDictionaryReference() {
        MetaColumn type = column("type", "string", 32, false);
        MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
        MetaDataManagerImpl manager = manager(type, table(type), metaColumnDao);
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("N");
        submitted.setReferenceType("4");
        submitted.setReferenceData("{\"userName\":\"userCode\"}");

        manager.updateMetaColumnWithNullField(submitted);

        verify(metaColumnDao).updateObjectWithNullField(submitted);
    }

    @Test
    void rejectsSimpleCompoundDictionaryDescFieldThatCollidesWithPhysicalColumn() {
        MetaColumn type = column("type", "string", 32, false);
        MetaColumn typeDesc = column("type_desc", "string", 100, false);
        MetaDataManagerImpl manager = manager(type, table(type, typeDesc));
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("N");
        submitted.setReferenceType("4");
        submitted.setReferenceData("userCode");

        assertThrows(ObjectException.class,
                () -> manager.updateMetaColumnWithNullField(submitted));
    }

    @Test
    void fullUpdateCanClearReferenceDataAndGeneratorParameter() {
        MetaColumn persisted = column("type", "string", 32, false);
        persisted.setAutoCreateRule("C");
        persisted.setAutoCreateParam("OLD");
        persisted.setReferenceType("1");
        persisted.setReferenceData("userCode");
        MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
        MetaDataManagerImpl manager = manager(persisted, table(persisted), metaColumnDao);
        MetaColumn submitted = column("type", "string", 32, false);
        submitted.setAutoCreateRule("N");
        submitted.setAutoCreateParam("SHOULD_BE_CLEARED");
        submitted.setReferenceType("0");
        submitted.setReferenceData("SHOULD_BE_CLEARED");

        manager.updateMetaColumnWithNullField(submitted);

        assertNull(submitted.getAutoCreateParam());
        assertNull(submitted.getReferenceData());
        verify(metaColumnDao).updateObjectWithNullField(submitted);
    }

    @Test
    void acceptsDatabaseGeneratedRuleForRealPhysicalIdentityPrimaryKey() throws Exception {
        DataService dataService = h2DataService();
        try {
            try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
                 Statement statement = connection.createStatement()) {
                statement.execute("DROP TABLE IF EXISTS T_SAMPLE");
                statement.execute("CREATE TABLE T_SAMPLE "
                        + "(ID BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY)");
                connection.commit();
            }
            MetaColumn persisted = column("ID", "long", 18, true);
            persisted.setColumnType("BIGINT");
            MetaColumnDao metaColumnDao = mock(MetaColumnDao.class);
            MetaDataManagerImpl manager = manager(
                    persisted, table(persisted), metaColumnDao, dataService);
            MetaColumn submitted = column("ID", "long", 18, true);
            submitted.setColumnType("BIGINT");
            submitted.setAutoCreateRule("A");
            submitted.setReferenceType("0");

            manager.updateMetaColumnWithNullField(submitted);

            verify(metaColumnDao).updateObjectWithNullField(submitted);
        } finally {
            AbstractDBConnectPools.delDataSource(dataService);
        }
    }

    private static MetaDataManagerImpl manager(MetaColumn persisted, MetaTable table) {
        return manager(persisted, table, mock(MetaColumnDao.class));
    }

    private static MetaDataManagerImpl manager(MetaColumn persisted, MetaTable table,
                                               MetaColumnDao metaColumnDao) {
        DataService dataService = new DataService();
        dataService.setServiceId("service-1");
        dataService.setTopUnit("tenant-1");
        dataService.setServiceUrl("jdbc:h2:mem:unused");
        return manager(persisted, table, metaColumnDao, dataService);
    }

    private static MetaDataManagerImpl manager(MetaColumn persisted, MetaTable table,
                                               MetaColumnDao metaColumnDao,
                                               DataService dataService) {
        when(metaColumnDao.getObjectById(any())).thenReturn(persisted);
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getTableInfo("table-1")).thenReturn(table);
        when(cache.getDataService("service-1")).thenReturn(dataService);

        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaColumnDao", metaColumnDao);
        ReflectionTestUtils.setField(manager, "metaTableDao", mock(MetaTableDao.class));
        ReflectionTestUtils.setField(manager, "tableStructDao", mock(TableStructDao.class));
        ReflectionTestUtils.setField(manager, "metaDataCache", cache);
        ReflectionTestUtils.setField(manager, "dictionaryManager", mock(DictionaryManager.class));
        ReflectionTestUtils.setField(manager, "tableBatchManager", mock(net.locode.platform.resource.service.TableBatchManager.class));
        return manager;
    }

    private static DataService h2DataService() {
        DataService dataService = new DataService();
        dataService.setServiceId("column-behavior-identity-test");
        dataService.setServiceName("column behavior identity test");
        dataService.setServiceType(DataService.TYPE_DATABASE);
        dataService.setServiceUrl("jdbc:h2:mem:column_behavior_identity;DB_CLOSE_DELAY=-1");
        dataService.setUsername("sa");
        dataService.setPassword("");
        dataService.setTopUnit("tenant-1");
        dataService.setExtProps(JSONObject.of("maxActive", 2, "minIdle", 0));
        return dataService;
    }

    private static DictionaryManager dictionaryManager(MetaDataManagerImpl manager) {
        return (DictionaryManager) ReflectionTestUtils.getField(manager, "dictionaryManager");
    }

    private static MetaTable table(MetaColumn... columns) {
        MetaTable table = new MetaTable();
        table.setTableId("table-1");
        table.setTableName("T_SAMPLE");
        table.setServiceId("service-1");
        table.setColumns(List.of(columns));
        return table;
    }

    private static MetaColumn column(String name, String fieldType, int length, boolean primaryKey) {
        MetaColumn column = new MetaColumn("table-1", name);
        column.setFieldType(fieldType);
        column.setColumnType("VARCHAR");
        column.setColumnLength(length);
        column.setPrimaryKey(primaryKey);
        return column;
    }
}
