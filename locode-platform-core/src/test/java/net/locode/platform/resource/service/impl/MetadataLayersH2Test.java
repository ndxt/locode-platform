package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.*;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.utils.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.sql.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MetadataLayersH2Test {
    SingleConnectionDataSource platform;
    Connection physical;
    JdbcTemplate jdbc;
    DataService resource;
    MetaTableDao meta;
    MetaColumnDao columns;
    TableStructDao drafts;
    MetaTableBaselineDao baselines;
    MetaDataManagerImpl reverse;
    TableBaselineManager formal;
    TableStructManagerImpl design;
    TableBatchManager batch;
    MetaDataCache cache;
    ApplicationResourcesManager access;

    @BeforeEach void setup() throws Exception {
        String token = UUID.randomUUID().toString();
        platform = new SingleConnectionDataSource("jdbc:h2:mem:platform_" + token + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
        jdbc = new JdbcTemplate(platform);
        for (Class<?> type : List.of(MetaTable.class, MetaColumn.class, MetaRelation.class, TableStruct.class, MetaTableBaseline.class, TablePublishLog.class)) createPoTable(type);
        resource = new DataService(); resource.setServiceId("resource-a");
        resource.setServiceUrl("jdbc:h2:mem:physical_" + token + ";DB_CLOSE_DELAY=-1");
        resource.setUsername("sa"); resource.setPassword(""); resource.setExtProps(JSONObject.of("schema", "PUBLIC"));
        physical = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
        meta = new MetaTableDao(); meta.setDataSource(platform);
        columns = new MetaColumnDao(); columns.setDataSource(platform);
        drafts = new TableStructDao(); drafts.setDataSource(platform);
        baselines = new MetaTableBaselineDao(); baselines.setDataSource(platform);
        MetaRelationDao relations = new MetaRelationDao(); relations.setDataSource(platform);
        cache = mock(MetaDataCache.class); when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        when(cache.getTableInfo(anyString())).thenAnswer(i -> meta.getObjectWithReferences(i.getArgument(0)));
        access = mock(ApplicationResourcesManager.class);
        formal = new TableBaselineManager(); inject(formal, "baselineDao", baselines, "metaTableDao", meta, "draftDao", drafts, "cache", cache, "resources", access);
        reverse = new MetaDataManagerImpl(); inject(reverse, "metaTableDao", meta, "metaColumnDao", columns, "metaRelationDao", relations, "tableStructDao", drafts, "metaDataCache", cache, "tableBaselineManager", formal);
        design = new TableStructManagerImpl(); inject(design, "metaTableDao", meta, "metaColumnDao", columns, "tableStructDao", drafts, "metaDataCache", cache, "tableBaselineManager", formal, "metaDataManager", reverse);
        inject(design,"transactionManager",new org.springframework.jdbc.datasource.DataSourceTransactionManager(platform));
        MetaPublishLogDao logs = new MetaPublishLogDao(); logs.setDataSource(platform); inject(design, "metaPublishLogDao", logs);
        batch = new TableBatchManager(); inject(batch, "metadata", meta, "columns", columns, "drafts", drafts, "cache", cache, "baseline", formal, "resources", access, "metadataManager", reverse);
    }
    @AfterEach void close() throws Exception { AbstractDBConnectPools.delDataSource(resource); physical.close(); platform.destroy(); }

    static void inject(Object target, Object... pairs) { for (int i=0;i<pairs.length;i+=2) ReflectionTestUtils.setField(target, (String)pairs[i], pairs[i+1]); }
    void createPoTable(Class<?> type) {
        List<String> fields = new ArrayList<>(), primary = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if(column==null) continue;
            Class<?> c = field.getType();
            String sqlType = c == JSONObject.class ? "clob" : c == java.util.Date.class ? "timestamp" : c == Integer.class ? "int" : c == Boolean.class ? "boolean" : "varchar(2000)";
            fields.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) primary.add(column.name());
        }
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", fields) + ",primary key(" + String.join(",", primary) + "))");
    }
    void ddl(String sql) throws Exception { try (Statement s=physical.createStatement()) { s.execute(sql); } }
    TableStruct draft(String name) {
        TableStruct d = new TableStruct(); d.setTableId("draft-"+name); d.setServiceId(resource.getServiceId()); d.setTableName(name); d.setPublishStatus("N");
        d.setMetadataJson(JSONObject.of("columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", FieldType.LONG, "mandatory", true, "primaryKey", true)), "custom", "preserve"));
        drafts.saveNewObject(d); return d;
    }
    MetaTable reverse(String name) { reverse.syncDb(resource.getServiceId(), "tester", new String[]{name}); return meta.getMetaTableByName(resource.getServiceId(), name); }
    JSONObject ref(TableStruct d) { return JSONObject.of("resourceId", resource.getServiceId(), "draftTableId", d.getTableId()); }

    @Test void reverseLeavesDraftBodyAndIdentityUntouched() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, NAME varchar(80))"); ddl("create unique index UX_NAME on SAMPLE(NAME)");
        TableStruct draft = draft("SAMPLE"); String before = draft.getMetadataJson().toJSONString();
        MetaTable m = reverse("SAMPLE");
        assertNotEquals(draft.getTableId(), m.getTableId());
        TableStruct saved = drafts.getObjectById(draft.getTableId());
        assertEquals(before, saved.getMetadataJson().toJSONString()); assertEquals("W", saved.getPublishStatus());
        assertNull(drafts.getObjectById(m.getTableId()));
        assertEquals(1, baselines.getObjectById(m.getTableId()).getBaselineJson().getJSONArray("indexes").size());
        ddl("drop table SAMPLE"); reverse("SAMPLE");
        assertEquals("N", drafts.getObjectById(draft.getTableId()).getPublishStatus());
        assertEquals(before, drafts.getObjectById(draft.getTableId()).getMetadataJson().toJSONString());
        assertNull(baselines.getObjectById(m.getTableId()));
    }

    @Test void reverseNewPhysicalTableDoesNotCreateDraftAndRevertCreatesCompleteDraft() throws Exception {
        ddl("create table NEW_TABLE (ID bigint primary key, TITLE varchar(64))"); ddl("create index IX_TITLE on NEW_TABLE(TITLE)");
        MetaTable m = reverse("NEW_TABLE"); assertNull(drafts.getTableByName(resource.getServiceId(), "NEW_TABLE"));
        JSONArray preview = formal.previewRevert(JSONArray.of(JSONObject.of("resourceId", resource.getServiceId(), "metadataTableId", m.getTableId())), "tester");
        assertTrue(preview.getJSONObject(0).getBooleanValue("canRevert"));
        formal.revert(preview, "tester");
        TableStruct restored = drafts.getObjectById(m.getTableId());
        assertEquals(TableStructureState.canonical(meta.getObjectWithReferences(m.getTableId()), baselines.getObjectById(m.getTableId()).getBaselineJson()), TableStructureState.canonical(restored.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(restored))); assertEquals("S", formal.status(restored)); assertEquals(2, restored.getMetadataJson().getJSONArray("columns").size());
        assertEquals(1, restored.fetchIndexes().size());
    }

    @Test void revertChecksFingerprintAndKeepsExistingDraftId() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        JSONArray preview=formal.previewRevert(JSONArray.of(ref(d)), "tester");
        d.getMetadataJson().put("late", "edit"); drafts.updateObject(d);
        assertThrows(ObjectException.class, () -> formal.revert(preview, "tester"));
        assertEquals("edit", drafts.getObjectById(d.getTableId()).getMetadataJson().getString("late"));
        JSONArray latest=formal.previewRevert(JSONArray.of(ref(d)), "tester"); formal.revert(latest, "tester");
        assertEquals(d.getTableId(), latest.getJSONObject(0).getString("draftTableId"));
        MetaTable expectedMeta = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), d.getTableName()).getTableId());
        TableStruct savedDraft = drafts.getObjectById(d.getTableId());
        assertEquals(TableStructureState.canonical(expectedMeta, baselines.getObjectById(expectedMeta.getTableId()).getBaselineJson()), TableStructureState.canonical(savedDraft.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(savedDraft)));
        assertEquals("S", formal.status(savedDraft));
    }

    @Test void missingBaselineAndDraftOnlyAreExplicitlySkipped() throws Exception {
        TableStruct newDraft=draft("NEW_DRAFT");
        JSONArray preview=formal.previewRevert(JSONArray.of(ref(newDraft)), "tester");
        assertEquals("draft_only", preview.getJSONObject(0).getString("reason"));
        assertEquals("skipped", formal.revert(preview,"tester").getJSONObject(0).getString("status"));
        ddl("create table SAMPLE (ID bigint primary key)"); TableStruct d=draft("SAMPLE"); MetaTable m=reverse("SAMPLE"); baselines.deleteObjectById(m.getTableId());
        assertEquals("W", formal.status(d));
        assertEquals("baseline_missing", formal.previewRevert(JSONArray.of(ref(d)),"tester").getJSONObject(0).getString("reason"));
    }

    @Test void viewRevertRestoresSqlAndIndexOnlyChangesRemainPending() throws Exception {
        ddl("create table BASE_TABLE (ID bigint primary key)"); ddl("create view VIEW_TABLE as select ID from BASE_TABLE");
        TableStruct d=draft("VIEW_TABLE"); d.setTableType("V"); d.setViewSql("select 42 as ID"); drafts.updateObject(d); reverse("VIEW_TABLE");
        formal.revert(formal.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        TableStruct restored=drafts.getObjectById(d.getTableId()); assertTrue(restored.extraViewSql().contains("BASE_TABLE")); assertEquals("S", formal.status(restored));
        TableStruct base=draft("BASE_TABLE"); reverse("BASE_TABLE"); formal.revert(formal.previewRevert(JSONArray.of(ref(base)),"tester"),"tester");
        base=drafts.getObjectById(base.getTableId()); base.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName","IX_ID","indexType","NORMAL","indexFields",JSONArray.of("ID"))));
        assertEquals("W", formal.status(base));
    }

    @Test void batchAddSkipsDuplicatesAndDeleteOnlyTouchesDraft() {
        TableStruct d=draft("NEW_DRAFT");
        JSONObject form=JSONObject.of("tableIds",JSONArray.of(d.getTableId()),"columns",JSONObject.of("columns",JSONArray.of(JSONObject.of("columnName","id","fieldType",FieldType.STRING),JSONObject.of("columnName","TITLE","fieldType",FieldType.STRING))));
        JSONObject result=batch.changeDraftColumns(form,"tester",false).getJSONObject(0); assertEquals(1,result.getIntValue("changed")); assertEquals(1,result.getIntValue("skipped"));
        assertEquals(FieldType.LONG,drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns").getJSONObject(0).getString("fieldType"));
        result=batch.changeDraftColumns(JSONObject.of("tableIds",JSONArray.of(d.getTableId()),"columnName","title"),"tester",true).getJSONObject(0);
        assertEquals(1,result.getIntValue("changed")); assertNull(meta.getMetaTableByName(resource.getServiceId(),"NEW_DRAFT"));
    }

    @Test void explicitPatchesPreservePrimaryKeyAndNullClearsOnlySubmittedField() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); MetaTable m=reverse("SAMPLE");
        MetaColumn before=columns.getObjectById(new MetaColumn(m.getTableId(),"ID")); before.setSensitiveType("mask"); columns.updateObject(before);
        batch.patchMetadata(JSONObject.of("tableIds",JSONArray.of(m.getTableId()),"props",JSONObject.of("columnName","id","fieldLabelName","标识","sensitiveType",null)),"tester",true);
        MetaColumn after=columns.getObjectById(new MetaColumn(m.getTableId(),"ID")); assertTrue(after.isPrimaryKey()); assertTrue(after.isMandatory()); assertNull(after.getSensitiveType()); assertEquals("标识",after.getFieldLabelName());
        assertThrows(ObjectException.class,()->batch.patchMetadata(JSONObject.of("filter",new JSONObject(),"props",JSONObject.of("writeOptLog",true)),"tester",false));
    }

    @Test void publishPreviewsIndexOnlyChangesAndDetectsPhysicalDrift() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, TITLE varchar(64))");
        ddl("create index IX_TITLE on SAMPLE(TITLE)");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        formal.revert(formal.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONArray("indexes").getJSONObject(0).put("indexType","UNIQUE");
        design.updateTableStruct(d);
        JSONObject preview=design.previewPublish(d.getTableId());
        List<String> sql=preview.getJSONArray("sql").toJavaList(String.class);
        assertEquals(2, sql.size()); assertTrue(sql.get(0).toLowerCase().startsWith("drop index")); assertTrue(sql.get(1).toLowerCase().startsWith("create unique index"));
        ddl("alter table SAMPLE add EXTERNAL_FIELD int");
        String draftId=d.getTableId();
        assertThrows(ObjectException.class,()->design.previewPublish(draftId));
    }

    @Test void publishOrmOnlyChangesKeepsPhysicalDataAndFormalIdentity() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); ddl("insert into SAMPLE values(42)");
        TableStruct d=draft("SAMPLE"); MetaTable m=reverse("SAMPLE");
        formal.revert(formal.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONObject("orm").put("objectTitle","updated-title"); design.updateTableStruct(d);
        assertEquals("W",formal.status(d));
        MetaPublishLogDao logs=new MetaPublishLogDao();logs.setDataSource(platform);
        TablePublishAttemptManager attempts=new TablePublishAttemptManager();inject(attempts,"logs",logs);inject(design,"attempts",attempts);
        JSONObject preview=design.previewPublish(d.getTableId()); assertEquals(0,preview.getJSONArray("sql").size());
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"),user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        assertEquals("updated-title",meta.getObjectById(m.getTableId()).getObjectTitle()); assertEquals("S",formal.status(drafts.getObjectById(d.getTableId())));
        try(Statement statement=physical.createStatement();ResultSet rows=statement.executeQuery("select ID from SAMPLE")){assertTrue(rows.next());assertEquals(42,rows.getInt(1));}
        String id=d.getTableId();assertThrows(ObjectException.class,()->design.publishReviewed(id,preview.getString("fingerprint"),user));
    }

    @Test void failedDdlStopsBeforeLaterStatements() throws Exception {
        List<String> errors=new ArrayList<>();
        int count=ReflectionTestUtils.invokeMethod(design,"runDdlSql",List.of("create table FIRST_OK (ID int)","this is invalid sql","create table MUST_NOT_EXIST (ID int)"),errors,physical);
        assertEquals(1,count);assertEquals(1,errors.size());
        try(ResultSet rows=physical.getMetaData().getTables(null,"PUBLIC","MUST_NOT_EXIST",null)){assertFalse(rows.next());}
    }

    @Test void previewFingerprintIncludesFieldsAndDatabaseIdentity() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)");TableStruct d=draft("SAMPLE");MetaTable m=reverse("SAMPLE");
        JSONArray preview=formal.previewRevert(JSONArray.of(ref(d)),"tester");
        MetaColumn col=columns.getObjectById(new MetaColumn(m.getTableId(),"ID"));col.setFieldLabelName("changed");columns.updateObject(col);
        assertThrows(ObjectException.class,()->formal.revert(preview,"tester"));
        assertThrows(ObjectException.class,()->formal.previewRevert(JSONArray.of(JSONObject.of("resourceId","other-db","draftTableId",d.getTableId())),"tester"));
    }

    @Test void deniedBatchDoesNotWriteFirstTarget() {
        TableStruct one=draft("ONE"), two=draft("TWO"); two.setServiceId("resource-b"); drafts.updateObject(two);
        doThrow(new ObjectException("denied")).when(access).assertDataServicePower("resource-b","tester");
        assertThrows(ObjectException.class,()->batch.changeDraftColumns(JSONObject.of("tableIds",JSONArray.of(one.getTableId(),two.getTableId()),"columnName","ID"),"tester",true));
        assertEquals(1,drafts.getObjectById(one.getTableId()).getMetadataJson().getJSONArray("columns").size());
    }
}
