package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.resource.dao.MetaRelationDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.TableBatchManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class TableMetadataPropertiesTest {
    @Test
    void newDraftCanMoveAndRenameWithTheSameIdAndBusinessConfiguration() {
        TableStruct original = draft("N");
        TableStruct submitted = draft("N");
        submitted.setServiceId("target-db");
        submitted.setTableName("new_name");
        submitted.getMetadataJson().put("orm", JSONObject.of("deleteTagField", "IS_VALID=0", "checkVersionField", "VERSION"));
        TableStructDao dao = Mockito.mock(TableStructDao.class);
        Mockito.when(dao.lockById("draft-id")).thenReturn(original);
        MetaTableDao metaDao = Mockito.mock(MetaTableDao.class);
        TableBatchManager batch = Mockito.mock(TableBatchManager.class);
        Mockito.when(batch.status(submitted)).thenReturn("N");
        TableStructManagerImpl manager = new TableStructManagerImpl();
        ReflectionTestUtils.setField(manager, "tableStructDao", dao);
        ReflectionTestUtils.setField(manager, "metaTableDao", metaDao);
        ReflectionTestUtils.setField(manager, "tableBatchManager", batch);
        manager.updateTableStruct(submitted, original.getDraftFingerprint());
        Mockito.verify(dao).updateObject(submitted);
        Assertions.assertEquals("draft-id", submitted.getTableId());
        Assertions.assertEquals("NEW_NAME", submitted.getTableName());
        Assertions.assertEquals("IS_VALID=0", submitted.toTableInfo(com.centit.support.database.utils.DBType.MySql).getDeleteTagField());
        Assertions.assertEquals("VERSION", submitted.toTableInfo(com.centit.support.database.utils.DBType.MySql).getCheckVersionField());
    }

    @Test
    void publishedAndMissingPhysicalDraftsCannotChangeEitherIdentityField() {
        for (String state : new String[]{"W", "S"}) {
            for (boolean moveDatabase : new boolean[]{true, false}) {
                TableStruct original = draft(state);
                TableStruct submitted = draft("N");
                if (moveDatabase) submitted.setServiceId("target-db");
                else submitted.setTableName("RENAMED");
                TableStructDao dao = Mockito.mock(TableStructDao.class);
                Mockito.when(dao.lockById("draft-id")).thenReturn(original);
                TableStructManagerImpl manager = new TableStructManagerImpl();
                ReflectionTestUtils.setField(manager, "tableStructDao", dao);
                Assertions.assertThrows(ObjectException.class, () -> manager.updateTableStruct(submitted, original.getDraftFingerprint()));
                Mockito.verify(dao, Mockito.never()).updateObject(Mockito.any(TableStruct.class));
            }
        }
    }

    @Test
    void anExistingMetadataIdentityCannotBeChangedEvenIfTheDraftClaimsNew() {
        TableStruct original = draft("N");
        TableStruct submitted = draft("N");
        submitted.setServiceId("target-db");
        TableStructDao dao = Mockito.mock(TableStructDao.class);
        Mockito.when(dao.lockById("draft-id")).thenReturn(original);
        MetaTableDao metaDao = Mockito.mock(MetaTableDao.class);
        Mockito.when(metaDao.getMetaTableByName("source-db", "OLD")).thenReturn(meta("official", "source-db"));
        TableStructManagerImpl manager = new TableStructManagerImpl();
        ReflectionTestUtils.setField(manager, "tableStructDao", dao);
        ReflectionTestUtils.setField(manager, "metaTableDao", metaDao);
        Assertions.assertThrows(ObjectException.class, () -> manager.updateTableStruct(submitted, original.getDraftFingerprint()));
    }

    @Test
    void editingPublishedBusinessPropertiesAlsoUpdatesTheExistingDraftOrmWithoutReplacingColumns() {
        MetaTable table = meta("official", "source-db");
        TableStruct draft = draft("S");
        JSONArray columns = JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", "long"));
        draft.getMetadataJson().put("columns", columns);
        draft.getMetadataJson().put("orm", JSONObject.of("objectTitle", "TITLE"));
        MetaTableDao metaDao = Mockito.mock(MetaTableDao.class);
        Mockito.when(metaDao.getObjectById("official")).thenReturn(table);
        Mockito.when(metaDao.getObjectWithReferences("official")).thenReturn(table);
        TableStructDao draftDao = Mockito.mock(TableStructDao.class);
        Mockito.when(draftDao.getTableByName("source-db", "OLD")).thenReturn(draft);
        Mockito.when(draftDao.lockById("draft-id")).thenReturn(draft);
        TableBatchManager batch = Mockito.mock(TableBatchManager.class);
        Mockito.when(batch.status(draft)).thenReturn("S");
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaTableDao", metaDao);
        ReflectionTestUtils.setField(manager, "tableStructDao", draftDao);
        ReflectionTestUtils.setField(manager, "tableBatchManager", batch);
        ReflectionTestUtils.setField(manager, "metaDataCache", Mockito.mock(MetaDataCache.class));
        ReflectionTestUtils.setField(manager, "applicationResourcesManager", Mockito.mock(ApplicationResourcesManager.class));
        manager.patchMetadata(JSONObject.of("tableIds", JSONArray.of("official"), "props", JSONObject.of("deleteTagField", "IS_VALID=0", "checkVersionField", "VERSION", "writeOptLog", true)), "admin", false);
        Assertions.assertSame(columns, draft.getMetadataJson().getJSONArray("columns"));
        Assertions.assertEquals("TITLE", draft.getMetadataJson().getJSONObject("orm").getString("objectTitle"));
        Assertions.assertEquals("IS_VALID=0", draft.getMetadataJson().getJSONObject("orm").getString("deleteTagField"));
        Assertions.assertEquals("T", draft.getMetadataJson().getJSONObject("orm").getString("writeOptLog"));
    }

    @Test
    void repeatedPublicationReusesRelationIdAndCrossDatabasePublicationIsRejected() {
        MetaTableDao tables = Mockito.mock(MetaTableDao.class);
        Mockito.when(tables.getObjectById("parent")).thenReturn(meta("parent", "db"));
        Mockito.when(tables.getObjectById("child")).thenReturn(meta("child", "db"));
        Mockito.when(tables.getObjectById("other")).thenReturn(meta("other", "other-db"));
        MetaRelationDao relations = Mockito.mock(MetaRelationDao.class);
        MetaRelation existing = relation("child");
        existing.setRelationId("existing-relation");
        Mockito.when(relations.getRelationByName("parent", "child", "DETAILS")).thenReturn(existing);
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaTableDao", tables);
        ReflectionTestUtils.setField(manager, "metaRelationDao", relations);
        ReflectionTestUtils.setField(manager, "metaDataCache", Mockito.mock(MetaDataCache.class));
        MetaRelation submitted = relation("child");
        manager.createRelation(submitted);
        Assertions.assertEquals("existing-relation", submitted.getRelationId());
        Mockito.verify(relations).updateObject(submitted);
        Mockito.verify(relations, Mockito.never()).saveNewObject(Mockito.any(MetaRelation.class));
        Assertions.assertThrows(ObjectException.class, () -> manager.createRelation(relation("other")));
    }

    private TableStruct draft(String status) {
        TableStruct draft = new TableStruct();
        draft.setTableId("draft-id"); draft.setServiceId("source-db");
        draft.setTableName("OLD"); draft.setPublishStatus(status);
        return draft;
    }
    private MetaTable meta(String id, String database) {
        MetaTable table = new MetaTable();
        table.setTableId(id); table.setServiceId(database); table.setTableName("OLD");
        return table;
    }
    private MetaRelation relation(String child) {
        MetaRelation relation = new MetaRelation();
        relation.setParentTableId("parent"); relation.setChildTableId(child);
        relation.setRelationName("DETAILS"); relation.setRelationDetail(JSONObject.of("ID", "PARENT_ID"));
        return relation;
    }
}
