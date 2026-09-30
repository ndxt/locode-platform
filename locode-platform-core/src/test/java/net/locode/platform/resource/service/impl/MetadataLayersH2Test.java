package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.utils.TableStructureState;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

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
    MetaDataManagerImpl reverse;
    TableStructManagerImpl design;
    TableBatchManagerImpl batch;
    MetaDataCache cache;
    ApplicationResourcesManager access;

    @BeforeEach void setup() throws Exception {
        String token = UUID.randomUUID().toString();
        platform = new SingleConnectionDataSource("jdbc:h2:mem:platform_" + token + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
        jdbc = new JdbcTemplate(platform);
        for (Class<?> type : List.of(MetaTable.class, MetaColumn.class, MetaRelation.class, TableStruct.class, TablePublishLog.class)) createPoTable(type);
        resource = new DataService(); resource.setServiceId("resource-a");
        resource.setServiceUrl("jdbc:h2:mem:physical_" + token + ";DB_CLOSE_DELAY=-1");
        resource.setUsername("sa"); resource.setPassword(""); resource.setExtProps(JSONObject.of("schema", "PUBLIC"));
        physical = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
        meta = new MetaTableDao(); meta.setDataSource(platform);
        columns = new MetaColumnDao(); columns.setDataSource(platform);
        drafts = new TableStructDao(); drafts.setDataSource(platform);
        MetaRelationDao relations = new MetaRelationDao(); relations.setDataSource(platform);
        cache = mock(MetaDataCache.class); when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        when(cache.getTableInfo(anyString())).thenAnswer(i -> meta.getObjectWithReferences(i.getArgument(0)));
        access = mock(ApplicationResourcesManager.class);
        batch = new TableBatchManagerImpl(); inject(batch, "metaTableDao", meta, "tableStructDao", drafts, "metaDataCache", cache, "applicationResourcesManager", access);
        reverse = new MetaDataManagerImpl(); inject(reverse, "metaTableDao", meta, "metaColumnDao", columns, "metaRelationDao", relations, "tableStructDao", drafts, "metaDataCache", cache, "tableBatchManager", batch, "applicationResourcesManager", access);
        design = new TableStructManagerImpl(); inject(design, "metaTableDao", meta, "metaColumnDao", columns, "tableStructDao", drafts, "metaDataCache", cache, "tableBatchManager", batch, "metaDataManager", reverse);
        inject(design,"transactionManager",new org.springframework.jdbc.datasource.DataSourceTransactionManager(platform));
        MetaPublishLogDao logs = new MetaPublishLogDao(); logs.setDataSource(platform); inject(design, "metaPublishLogDao", logs);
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
        assertEquals(1, batch.captureTable(resource.getServiceId(), "SAMPLE").getJSONArray("indexes").size());
        ddl("drop table SAMPLE"); reverse("SAMPLE");
        assertEquals("N", drafts.getObjectById(draft.getTableId()).getPublishStatus());
        assertEquals(before, drafts.getObjectById(draft.getTableId()).getMetadataJson().toJSONString());
        assertNull(batch.captureTable(resource.getServiceId(), "SAMPLE"));
    }

    @Test void reverseNewPhysicalTableDoesNotCreateDraftAndRevertCreatesCompleteDraft() throws Exception {
        ddl("create table NEW_TABLE (ID bigint primary key, TITLE varchar(64))"); ddl("create index IX_TITLE on NEW_TABLE(TITLE)");
        MetaTable m = reverse("NEW_TABLE"); assertNull(drafts.getTableByName(resource.getServiceId(), "NEW_TABLE"));
        JSONArray preview = batch.previewRevert(JSONArray.of(JSONObject.of("resourceId", resource.getServiceId(), "metadataTableId", m.getTableId())), "tester");
        assertTrue(preview.getJSONObject(0).getBooleanValue("canRevert"));
        batch.revert(preview, "tester");
        TableStruct restored = drafts.getObjectById(m.getTableId());
        assertEquals(TableStructureState.canonical(meta.getObjectWithReferences(m.getTableId()), batch.captureTable(resource.getServiceId(), "NEW_TABLE")), TableStructureState.canonical(restored.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(restored))); assertEquals("S", batch.status(restored)); assertEquals(2, restored.getMetadataJson().getJSONArray("columns").size());
        assertEquals(1, restored.fetchIndexes().size());
    }

    @Test void revertChecksFingerprintAndKeepsExistingDraftId() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        JSONArray preview=batch.previewRevert(JSONArray.of(ref(d)), "tester");
        d.getMetadataJson().put("late", "edit"); drafts.updateObject(d);
        assertThrows(ObjectException.class, () -> batch.revert(preview, "tester"));
        assertEquals("edit", drafts.getObjectById(d.getTableId()).getMetadataJson().getString("late"));
        JSONArray latest=batch.previewRevert(JSONArray.of(ref(d)), "tester"); batch.revert(latest, "tester");
        assertEquals(d.getTableId(), latest.getJSONObject(0).getString("draftTableId"));
        MetaTable expectedMeta = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), d.getTableName()).getTableId());
        TableStruct savedDraft = drafts.getObjectById(d.getTableId());
        assertEquals(TableStructureState.canonical(expectedMeta, batch.captureTable(resource.getServiceId(), "SAMPLE")), TableStructureState.canonical(savedDraft.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(savedDraft)));
        assertEquals("S", batch.status(savedDraft));
    }

    @Test void draftOnlyAndPhysicalMissingAreExplicitlySkipped() throws Exception {
        TableStruct newDraft=draft("NEW_DRAFT");
        JSONArray preview=batch.previewRevert(JSONArray.of(ref(newDraft)), "tester");
        assertEquals("draft_only", preview.getJSONObject(0).getString("reason"));
        assertEquals("skipped", batch.revert(preview,"tester").getJSONObject(0).getString("status"));
        ddl("create table SAMPLE (ID bigint primary key)"); TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        ddl("drop table SAMPLE");
        assertEquals("W", batch.status(d));
        assertEquals("physical_missing", batch.previewRevert(JSONArray.of(ref(d)),"tester").getJSONObject(0).getString("reason"));
    }

    @Test void viewRevertRestoresSqlAndIndexOnlyChangesRemainPending() throws Exception {
        ddl("create table BASE_TABLE (ID bigint primary key)"); ddl("create view VIEW_TABLE as select ID from BASE_TABLE");
        TableStruct d=draft("VIEW_TABLE"); d.setTableType("V"); d.setViewSql("select 42 as ID"); drafts.updateObject(d); reverse("VIEW_TABLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        TableStruct restored=drafts.getObjectById(d.getTableId()); assertTrue(restored.extraViewSql().contains("BASE_TABLE")); assertEquals("S", batch.status(restored));
        TableStruct base=draft("BASE_TABLE"); reverse("BASE_TABLE"); batch.revert(batch.previewRevert(JSONArray.of(ref(base)),"tester"),"tester");
        base=drafts.getObjectById(base.getTableId()); base.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName","IX_ID","indexType","NORMAL","indexFields",JSONArray.of("ID"))));
        assertEquals("W", batch.status(base));
    }

    @Test void batchAddSkipsDuplicatesAndDeleteOnlyTouchesDraft() {
        TableStruct d=draft("NEW_DRAFT");
        JSONObject form=JSONObject.of("tableIds",JSONArray.of(d.getTableId()),"columns",JSONObject.of("columns",JSONArray.of(JSONObject.of("columnName","id","fieldType",FieldType.STRING),JSONObject.of("columnName","TITLE","fieldType",FieldType.STRING))));
        JSONObject result=batch.changeDraftColumns(form,"tester",false).getJSONObject(0); assertEquals(1,result.getIntValue("changed")); assertEquals(1,result.getIntValue("skipped"));
        assertEquals(FieldType.LONG,drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns").getJSONObject(0).getString("fieldType"));
        result=batch.changeDraftColumns(JSONObject.of("tableIds",JSONArray.of(d.getTableId()),"columnName","title"),"tester",true).getJSONObject(0);
        assertEquals(1,result.getIntValue("changed")); assertNull(meta.getMetaTableByName(resource.getServiceId(),"NEW_DRAFT"));
    }

    @Test void newDraftNormalizesIdentifiersToUppercase() {
        TableStruct d=new TableStruct(); d.setTableId("draft-lower"); d.setServiceId(resource.getServiceId()); d.setPublishStatus("N");
        d.setTableName(" my_table ");
        d.setMetadataJson(JSONObject.of(
            "columns", JSONArray.of(
                JSONObject.of("columnName","id","fieldType",FieldType.LONG,"primaryKey",true),
                JSONObject.of("columnName","user_name","fieldType",FieldType.STRING)),
            "indexes", JSONArray.of(JSONObject.of("indexName","ix_user","indexType","INDEX","indexFields",JSONArray.of("user_name")))));
        design.saveTableStruct(d);
        TableStruct saved=drafts.getObjectById(d.getTableId());
        assertEquals("MY_TABLE",saved.getTableName());
        JSONArray cols=saved.getMetadataJson().getJSONArray("columns");
        assertEquals("ID",cols.getJSONObject(0).getString("columnName"));
        assertEquals("USER_NAME",cols.getJSONObject(1).getString("columnName"));
        JSONObject ix=saved.getMetadataJson().getJSONArray("indexes").getJSONObject(0);
        assertEquals("IX_USER",ix.getString("indexName"));
        assertEquals("USER_NAME",ix.getJSONArray("indexFields").getString(0));
        //判重在归一化之后：小写同名表必须被拦截
        TableStruct dup=new TableStruct(); dup.setTableId("draft-dup"); dup.setServiceId(resource.getServiceId()); dup.setPublishStatus("N");
        dup.setTableName("my_table"); dup.setMetadataJson(JSONObject.of("columns",JSONArray.of(JSONObject.of("columnName","id","fieldType",FieldType.LONG))));
        assertThrows(ObjectException.class,()->design.saveTableStruct(dup));
    }

    @Test void explicitPatchesPreservePrimaryKeyAndNullClearsOnlySubmittedField() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); MetaTable m=reverse("SAMPLE");
        MetaColumn before=columns.getObjectById(new MetaColumn(m.getTableId(),"ID")); before.setSensitiveType("mask"); columns.updateObject(before);
        reverse.patchMetadata(JSONObject.of("tableIds",JSONArray.of(m.getTableId()),"props",JSONObject.of("columnName","id","fieldLabelName","标识","sensitiveType",null)),"tester",true);
        MetaColumn after=columns.getObjectById(new MetaColumn(m.getTableId(),"ID")); assertTrue(after.isPrimaryKey()); assertTrue(after.isMandatory()); assertNull(after.getSensitiveType()); assertEquals("标识",after.getFieldLabelName());
        assertThrows(ObjectException.class,()->reverse.patchMetadata(JSONObject.of("filter",new JSONObject(),"props",JSONObject.of("writeOptLog",true)),"tester",false));
    }

    @Test void publishPreviewsIndexOnlyChanges() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, TITLE varchar(64))");
        ddl("create index IX_TITLE on SAMPLE(TITLE)");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONArray("indexes").getJSONObject(0).put("indexType","UNIQUE");
        design.updateTableStruct(d);
        // 索引发布只增不删：同名索引定义不同直接拒绝，不做隐式替换。
        final String conflictDraftId = d.getTableId();
        assertThrows(ObjectException.class, () -> design.previewPublish(conflictDraftId));
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONArray("indexes").getJSONObject(0).put("indexName","IX_TITLE_NEW");
        design.updateTableStruct(d);
        JSONObject preview=design.previewPublish(d.getTableId());
        List<String> sql=preview.getJSONArray("sql").toJavaList(String.class);
        assertEquals(1, sql.size(), () -> "SQL list was: " + sql); assertTrue(sql.get(0).toLowerCase().startsWith("create unique index"), () -> "SQL was: " + sql.get(0));
    }

    @Test void publishOrmOnlyChangesKeepsPhysicalDataAndFormalIdentity() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); ddl("insert into SAMPLE values(42)");
        TableStruct d=draft("SAMPLE"); MetaTable m=reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONObject("orm").put("objectTitle","updated-title"); design.updateTableStruct(d);
        assertEquals("W",batch.status(d));
        JSONObject preview=design.previewPublish(d.getTableId()); assertEquals(0,preview.getJSONArray("sql").size());
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"),user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        assertEquals("updated-title",meta.getObjectById(m.getTableId()).getObjectTitle()); assertEquals("S",batch.status(drafts.getObjectById(d.getTableId())));
        try(Statement statement=physical.createStatement();ResultSet rows=statement.executeQuery("select ID from SAMPLE")){assertTrue(rows.next());assertEquals(42,rows.getInt(1));}
        String id=d.getTableId();assertThrows(ObjectException.class,()->design.publishReviewed(id,preview.getString("fingerprint"),user));
    }

    @Test void missingPhysicalTableIsMarkedForRebuildAndRepublishRecreatesIt() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, NAME varchar(40))");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        ddl("drop table SAMPLE");
        // 未反向工程标记前：状态 W，发布被存续核验拒绝。
        assertEquals("W", batch.status(drafts.getObjectById(d.getTableId())));
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        // 反向工程：不删元数据，标记待重建（tableState=W），草稿置新建（N）。
        reverse.syncDb(resource.getServiceId(), "tester", new String[]{"SAMPLE"});
        MetaTable marked = meta.getMetaTableByName(resource.getServiceId(), "SAMPLE");
        assertNotNull(marked); assertEquals("W", marked.getTableState());
        assertEquals("N", drafts.getObjectById(d.getTableId()).getPublishStatus());
        assertEquals("N", batch.status(drafts.getObjectById(d.getTableId())));
        // 再次发布：等同新建，建表 SQL 含全部待发布字段。
        JSONObject preview=design.previewPublish(d.getTableId());
        assertEquals(1, preview.getJSONArray("sql").size(), preview.toJSONString());
        assertTrue(preview.getJSONArray("sql").get(0).toString().toLowerCase().contains("create table"), preview.toJSONString());
        assertTrue(preview.getJSONArray("sql").get(0).toString().toUpperCase().contains("NAME"), preview.toJSONString());
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"),user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        // 重建成功：物理表回来，元数据待重建标记清除，发布状态一致。
        try(Statement statement=physical.createStatement();ResultSet rows=statement.executeQuery("select ID, NAME from SAMPLE")){assertFalse(rows.next());}
        assertEquals("S", meta.getMetaTableByName(resource.getServiceId(), "SAMPLE").getTableState());
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void publishColumnChangesOnStandardH2UsesNativeClauses() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, NAME varchar(40))");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        for (Object col : d.getMetadataJson().getJSONArray("columns")) {
            if (col instanceof JSONObject colJson && "NAME".equals(colJson.getString("columnName"))) {
                colJson.put("maxLength", 80); colJson.put("mandatory", true); colJson.put("defaultValue", "'N'");
            }
        }
        design.updateTableStruct(d);
        JSONObject preview=design.previewPublish(d.getTableId());
        String joinedSql=String.join(" | ", preview.getJSONArray("sql").toJavaList(String.class));
        assertTrue(joinedSql.toLowerCase().contains("alter column NAME set data type".toLowerCase()), joinedSql);
        assertTrue(joinedSql.contains("set not null"), joinedSql);
        assertTrue(joinedSql.contains("set default 'N'"), joinedSql);
        assertFalse(joinedSql.toLowerCase().contains("modify column"), joinedSql);
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"),user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        //发布后草稿与元数据/物理完全一致，不再残留差异 SQL（状态死锁解开的标志）
        assertEquals(0,design.previewPublish(d.getTableId()).getJSONArray("sql").size());
        try(Statement statement=physical.createStatement();
            ResultSet rows=statement.executeQuery("select IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH from information_schema.columns where TABLE_SCHEMA='PUBLIC' and TABLE_NAME='SAMPLE' and COLUMN_NAME='NAME'")){
            assertTrue(rows.next()); assertEquals("NO",rows.getString(1)); assertEquals(80,rows.getInt(2));
        }
        assertEquals("S",batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void failedDdlStopsBeforeLaterStatements() throws Exception {
        List<String> errors=new ArrayList<>();
        int count=ReflectionTestUtils.invokeMethod(design,"runDdlSql",List.of("create table FIRST_OK (ID int)","this is invalid sql","create table MUST_NOT_EXIST (ID int)"),errors,physical);
        assertEquals(1,count);assertEquals(1,errors.size());
        try(ResultSet rows=physical.getMetaData().getTables(null,"PUBLIC","MUST_NOT_EXIST",null)){assertFalse(rows.next());}
    }

    @Test void previewFingerprintIncludesFieldsAndDatabaseIdentity() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)");TableStruct d=draft("SAMPLE");MetaTable m=reverse("SAMPLE");
        JSONArray preview=batch.previewRevert(JSONArray.of(ref(d)),"tester");
        MetaColumn col=columns.getObjectById(new MetaColumn(m.getTableId(),"ID"));col.setFieldLabelName("changed");columns.updateObject(col);
        assertThrows(ObjectException.class,()->batch.revert(preview,"tester"));
        assertThrows(ObjectException.class,()->batch.previewRevert(JSONArray.of(JSONObject.of("resourceId","other-db","draftTableId",d.getTableId())),"tester"));
    }

    @Test void deniedBatchDoesNotWriteFirstTarget() {
        TableStruct one=draft("ONE"), two=draft("TWO"); two.setServiceId("resource-b"); drafts.updateObject(two);
        doThrow(new ObjectException("denied")).when(access).assertDataServicePower("resource-b","tester");
        assertThrows(ObjectException.class,()->batch.changeDraftColumns(JSONObject.of("tableIds",JSONArray.of(one.getTableId(),two.getTableId()),"columnName","ID"),"tester",true));
        assertEquals(1,drafts.getObjectById(one.getTableId()).getMetadataJson().getJSONArray("columns").size());
    }
}
