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
        // These tests isolate existing metadata/DDL behavior; shared App locks and counters have
        // separate actual-DAO tests in ProjectResourceWriteManagerH2Test.
        var writes = mock(net.locode.platform.resource.service.ProjectResourceWriteManager.class);
        when(writes.execute(any(), anyMap(), any(), any())).thenAnswer(call ->
                ((java.util.function.Supplier<?>) call.getArgument(3)).get());
        inject(design, "projectResourceWrites", writes);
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
            String sqlType = c == JSONObject.class ? "clob" : c == java.util.Date.class ? "timestamp" : c == Integer.class ? "int" : c == Boolean.class ? "char(1)" : "varchar(2000)";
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

    @Test void selectedReverseDoesNotListUnselectedPlatformMetadataOrDraftsAndKeepsTheirCache() throws Exception {
        ddl("create table SELECTED_SCOPE (ID bigint primary key, TITLE varchar(80))");
        ddl("create table OUTSIDE_SCOPE (ID bigint primary key)");
        MetaTable outside = reverse("OUTSIDE_SCOPE");
        TableStruct outsideDraft = draft("OUTSIDE_SCOPE");
        String outsideBefore = JSON.toJSONString(meta.getObjectWithReferences(outside.getTableId()));
        String outsideDraftBefore = JSON.toJSONString(drafts.getObjectById(outsideDraft.getTableId()));
        TableStruct selectedDraft = draft("SELECTED_SCOPE");
        String selectedBody = selectedDraft.getMetadataJson().toJSONString();
        MetaTableDao scopedMeta = spy(meta);
        TableStructDao scopedDrafts = spy(drafts);
        doThrow(new AssertionError("Selected reverse must not list every metadata table"))
                .when(scopedMeta).listObjectsByProperties(java.util.Map.of("serviceId", resource.getServiceId()));
        doThrow(new AssertionError("Selected reverse must not list every shared draft"))
                .when(scopedDrafts).listObjectsByProperties(java.util.Map.of("serviceId", resource.getServiceId()));
        inject(reverse, "metaTableDao", scopedMeta, "tableStructDao", scopedDrafts);
        inject(batch, "metaTableDao", scopedMeta, "tableStructDao", scopedDrafts);
        clearInvocations(cache);
        JSONArray result = reverse.syncDb(resource.getServiceId(), "tester", new String[]{"selected_scope", "SELECTED_SCOPE"});
        assertEquals(1, result.size());
        assertEquals("SELECTED_SCOPE", result.getJSONObject(0).getString("tableName"));
        assertEquals(selectedBody, drafts.getObjectById(selectedDraft.getTableId()).getMetadataJson().toJSONString());
        assertEquals(outsideBefore, JSON.toJSONString(meta.getObjectWithReferences(outside.getTableId())));
        assertEquals(outsideDraftBefore, JSON.toJSONString(drafts.getObjectById(outsideDraft.getTableId())));
        verify(cache).evictDataServiceMetadata(resource.getServiceId());
        verify(cache, never()).evictAll();
        clearInvocations(scopedMeta, scopedDrafts);
        assertTrue(reverse.syncDb(resource.getServiceId(), "tester", new String[0]).isEmpty());
        verify(scopedMeta, never()).getMetaTableByName(anyString(), anyString());
        verify(scopedDrafts, never()).getTableByName(anyString(), anyString());
        assertEquals(outsideBefore, JSON.toJSONString(meta.getObjectWithReferences(outside.getTableId())));
        assertEquals(outsideDraftBefore, JSON.toJSONString(drafts.getObjectById(outsideDraft.getTableId())));
    }

    @Test void metadataNameFilterUsesNativeCaseWithoutLosingResourceAndTypeScope() {
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values(?,?,?,?)", "meta-a", "resource-a", "case_probe", "T");
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values(?,?,?,?)", "meta-b", "resource-b", "case_probe", "T");
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values(?,?,?,?)", "meta-extra", "resource-a", "case_probe_extra", "T");
        var selected = meta.listObjectsByPropertiesAsJson(java.util.Map.of("serviceId", "resource-a", "tableName", "CASE_PROBE", "tableType", "T"), new com.centit.support.database.utils.PageDesc(1, 10));
        assertEquals(1, selected.size());
        assertEquals("meta-a", selected.getJSONObject(0).getString("tableId"));
        assertEquals("case_probe", selected.getJSONObject(0).getString("tableName"));
        assertTrue(meta.listObjectsByPropertiesAsJson(java.util.Map.of("serviceId", "resource-a", "tableName", "CASE_PRO%"), new com.centit.support.database.utils.PageDesc(1, 10)).isEmpty());
        assertTrue(meta.listObjectsByPropertiesAsJson(java.util.Map.of("serviceId", "resource-a", "tableName", "CASE_PROBE", "tableType", "V"), new com.centit.support.database.utils.PageDesc(1, 10)).isEmpty());
    }

    @Test void draftNameFilterFindsUppercaseDraftFromLowercasePhysicalNameWithinItsResource() {
        draft("CASE_PROBE");
        jdbc.update("insert into F_TABLE_STRUCT(TABLE_ID,SERVICE_ID,TABLE_NAME,PUBLISH_STATUS) values(?,?,?,?)", "other-draft", "resource-b", "CASE_PROBE", "N");
        var selected = drafts.listObjectsByPropertiesAsJson(java.util.Map.of("serviceId", "resource-a", "tableName", "case_probe"), new com.centit.support.database.utils.PageDesc(1, 10));
        assertEquals(1, selected.size());
        assertEquals("draft-CASE_PROBE", selected.getJSONObject(0).getString("tableId"));
        assertTrue(drafts.listObjectsByPropertiesAsJson(java.util.Map.of("serviceId", "resource-a", "tableName", "CASE_PRO%"), new com.centit.support.database.utils.PageDesc(1, 10)).isEmpty());
    }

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
        assertEquals(TableStructureState.canonical(meta.getObjectWithReferences(m.getTableId()), batch.captureTable(resource.getServiceId(), "NEW_TABLE"), resource.getDBType(), true), TableStructureState.canonical(restored.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(restored), resource.getDBType(), false)); assertEquals("S", batch.status(restored)); assertEquals(2, restored.getMetadataJson().getJSONArray("columns").size());
        assertEquals(1, restored.fetchIndexes().size());
    }

    @Test void ormPersistenceWritesSingleCharacterFlagsAndMatchesColumnCodesIgnoringCase() throws Exception {
        ddl("create table ORM_FLAGS (ID bigint primary key, TITLE varchar(40))");
        MetaTable table = reverse("ORM_FLAGS");
        // Exercise the actual metadata schema and DAO path, not Boolean-typed fixture columns.
        jdbc.update("update F_META_COLUMN set COLUMN_NAME = 'title' where TABLE_ID = ? and COLUMN_NAME = 'TITLE'", table.getTableId());
        MetaTable pending = meta.getObjectWithReferences(table.getTableId());
        MetaColumn title = pending.findFieldByColumn("TITLE");
        title.setColumnName("TITLE");
        title.setLazyFetch(true);
        title.setFieldLabelName("标题MiXeD");
        meta.updateOrmConfigField(pending);
        assertEquals("T", jdbc.queryForObject("select LAZY_FETCH from F_META_COLUMN where TABLE_ID = ? and COLUMN_NAME = 'title'", String.class, table.getTableId()));
        assertEquals("标题MiXeD", jdbc.queryForObject("select FIELD_LABEL_NAME from F_META_COLUMN where TABLE_ID = ? and COLUMN_NAME = 'title'", String.class, table.getTableId()));
        title.setLazyFetch(false);
        title.setReferenceType("1"); title.setReferenceData("title_dictionary");
        meta.updateOrmConfigField(pending);
        assertEquals("F", jdbc.queryForObject("select LAZY_FETCH from F_META_COLUMN where TABLE_ID = ? and COLUMN_NAME = 'title'", String.class, table.getTableId()));
        assertEquals("title_dictionary", jdbc.queryForObject("select REFERENCE_DATA from F_META_COLUMN where TABLE_ID = ? and COLUMN_NAME = 'title'", String.class, table.getTableId()));
        assertEquals(1, jdbc.queryForObject("select count(*) from F_META_COLUMN where TABLE_ID = ? and lower(COLUMN_NAME) = 'title'", Integer.class, table.getTableId()));
    }

    @Test void firstPublicationCompletesOrmPersistenceAgainstCharacterFlagColumns() {
        TableStruct draft = draft("FIRST_CHAR_FLAGS");
        draft.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("lazyFetch", false);
        draft.getMetadataJson().put("orm", JSONObject.of("writeOptLog", "T", "checkVersionField", "id"));
        drafts.updateObject(draft);
        JSONObject preview = design.previewPublish(draft.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        MetaTable table = meta.getMetaTableByName(resource.getServiceId(), "FIRST_CHAR_FLAGS");
        assertEquals("F", jdbc.queryForObject("select LAZY_FETCH from F_META_COLUMN where TABLE_ID = ? and COLUMN_NAME = 'ID'", String.class, table.getTableId()));
        assertEquals("T", meta.getObjectById(table.getTableId()).getWriteOptLog());
        assertEquals("id", meta.getObjectById(table.getTableId()).getCheckVersionField());
        assertEquals("S", drafts.getObjectById(draft.getTableId()).getPublishStatus());
    }

    @Test void restoreNormalizesCodesAndPreservesBusinessTextForNewAndExistingDrafts() {
        MetaTable source = new MetaTable(); source.setTableId("official"); source.setTableName(" external ");
        source.setTableLabelName("外部MiXeD"); source.setDeleteTagField("isValid=MiXeD");
        MetaColumn column = new MetaColumn(); column.setColumnName("item_code");
        column.setFieldType(FieldType.STRING);
        column.setDefaultValue("'MiXeD'"); column.setFieldLabelName("字段MiXeD");
        source.setColumns(List.of(column));
        JSONObject supplement = JSONObject.of("indexes", JSONArray.of(JSONObject.of(
            "indexName", " ix_item ", "indexFields", JSONArray.of("item_code"))));
        TableStruct original = new TableStruct(); original.setTableId("draft-stable");
        for (TableStruct existing : new TableStruct[]{null, original}) {
            TableStruct restored = TableStructureState.restore(source, supplement, existing);
            assertEquals(existing == null ? "official" : "draft-stable", restored.getTableId());
            assertEquals("EXTERNAL", restored.getTableName());
            JSONObject restoredColumn = restored.getMetadataJson().getJSONArray("columns").getJSONObject(0);
            assertEquals("ITEM_CODE", restoredColumn.getString("columnName"));
            assertEquals(column.getPropertyName(), restored.toTableInfo(resource.getDBType()).getColumns().get(0).getPropertyName());
            assertEquals("'MiXeD'", restoredColumn.getString("defaultValue"));
            assertEquals("字段MiXeD", restoredColumn.getString("fieldLabelName"));
            assertEquals("外部MiXeD", restored.getTableLabelName());
            assertEquals("isValid=MiXeD", restored.getMetadataJson().getJSONObject("orm").getString("deleteTagField"));
        }
        assertEquals(" external ", source.getTableName());
        assertEquals("item_code", column.getColumnName());
        assertEquals(" ix_item ", supplement.getJSONArray("indexes").getJSONObject(0).getString("indexName"));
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
        assertEquals(TableStructureState.canonical(expectedMeta, batch.captureTable(resource.getServiceId(), "SAMPLE"), resource.getDBType(), true), TableStructureState.canonical(savedDraft.toTableInfo(resource.getDBType()), TableStructureState.draftSupplement(savedDraft), resource.getDBType(), false));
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
        restored.setViewSql(" " + restored.extraViewSql() + "; ");
        assertEquals("S", batch.status(restored));
        TableStruct base=draft("BASE_TABLE"); reverse("BASE_TABLE"); batch.revert(batch.previewRevert(JSONArray.of(ref(base)),"tester"),"tester");
        base=drafts.getObjectById(base.getTableId()); base.getMetadataJson().put("indexes", JSONArray.of(JSONObject.of("indexName","IX_ID","indexType","NORMAL","indexFields",JSONArray.of("ID"))));
        assertEquals("W", batch.status(base));
    }

    @Test void batchAddSkipsDuplicatesAndDeleteOnlyTouchesDraft() {
        TableStruct d=draft("NEW_DRAFT");
        JSONObject form=JSONObject.of("tableIds",JSONArray.of(d.getTableId()),"columns",JSONObject.of("columns",JSONArray.of(JSONObject.of("columnName","id","fieldType",FieldType.STRING),JSONObject.of("columnName"," title ","fieldType",FieldType.STRING,"fieldLabelName","中文名称","defaultValue","'MiXeD'"))));
        JSONObject result=batch.changeDraftColumns(form,"tester",false).getJSONObject(0); assertEquals(1,result.getIntValue("changed")); assertEquals(1,result.getIntValue("skipped"));
        assertEquals(FieldType.LONG,drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns").getJSONObject(0).getString("fieldType"));
        JSONObject added = drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns").getJSONObject(1);
        assertEquals("TITLE", added.getString("columnName"));
        assertEquals("中文名称", added.getString("fieldLabelName"));
        assertEquals("'MiXeD'", added.getString("defaultValue"));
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

    @Test void fieldBusinessUpdatesSurviveStructurePublicationAndMissingTableRebuild() throws Exception {
        for (boolean rebuild : new boolean[]{false, true}) {
            String name = rebuild ? "FIELD_REBUILD" : "FIELD_PUBLISH";
            ddl("create table " + name + " (ID bigint primary key, TITLE varchar(40) default 'MiXeD', OTHER varchar(30))");
            TableStruct draft = draft(name); MetaTable table = reverse(name);
            batch.revert(batch.previewRevert(JSONArray.of(ref(draft)), "tester"), "tester");
            draft = drafts.getObjectById(draft.getTableId());
            JSONArray savedColumns = draft.getMetadataJson().getJSONArray("columns");
            JSONObject titleDraft = savedColumns.stream().map(value -> (JSONObject)value)
                    .filter(value -> "TITLE".equals(value.getString("columnName"))).findFirst().orElseThrow();
            JSONObject otherDraft = savedColumns.stream().map(value -> (JSONObject)value)
                    .filter(value -> "OTHER".equals(value.getString("columnName"))).findFirst().orElseThrow();
            titleDraft.put("maxLength", 80);
            titleDraft.put("columnComment", "尚未发布的MiXeD说明");
            otherDraft.put("fieldLabelName", "尚未提交的字段名");
            drafts.updateObject(draft);

            if (rebuild) {
                MetaColumn submitted = columns.getObjectById(new MetaColumn(table.getTableId(), "TITLE"));
                submitted.setFieldLabelName("标题MiXeD"); submitted.setAutoCreateRule("C");
                submitted.setAutoCreateCondition("N"); submitted.setAutoCreateParam("MiXeD");
                reverse.updateMetaColumnWithNullField(submitted);
            } else {
                reverse.patchMetadata(JSONObject.of("tableIds", JSONArray.of(table.getTableId()), "props",
                        JSONObject.of("columnName", "title", "fieldLabelName", "标题MiXeD", "autoCreateRule", "C",
                                "autoCreateCondition", "N", "autoCreateParam", "MiXeD")), "tester", true);
            }
            TableStruct updated = drafts.getObjectById(draft.getTableId());
            JSONObject updatedTitle = updated.getMetadataJson().getJSONArray("columns").stream().map(value -> (JSONObject)value)
                    .filter(value -> "TITLE".equals(value.getString("columnName"))).findFirst().orElseThrow();
            assertEquals(80, updatedTitle.getIntValue("maxLength"));
            assertEquals("尚未发布的MiXeD说明", updatedTitle.getString("columnComment"));
            assertEquals("'MiXeD'", updatedTitle.getString("defaultValue"));
            assertEquals("标题MiXeD", updatedTitle.getString("fieldLabelName"));
            assertEquals("MiXeD", updatedTitle.getString("autoCreateParam"));
            if (rebuild) {
                ddl("drop table " + name);
                reverse.syncDb(resource.getServiceId(), "tester", new String[]{name});
                assertEquals("N", drafts.getObjectById(draft.getTableId()).getPublishStatus());
            }
            JSONObject preview = design.previewPublish(draft.getTableId());
            net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
            assertEquals(0, design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
            MetaColumn publishedTitle = columns.getObjectById(new MetaColumn(table.getTableId(), "TITLE"));
            assertEquals("标题MiXeD", publishedTitle.getFieldLabelName());
            assertEquals("C", publishedTitle.getAutoCreateRule());
            assertEquals("MiXeD", publishedTitle.getAutoCreateParam());
            assertEquals(80, publishedTitle.getColumnLength());
            assertEquals("尚未发布的MiXeD说明", publishedTitle.getColumnComment());
            assertEquals("尚未提交的字段名", columns.getObjectById(new MetaColumn(table.getTableId(), "OTHER")).getFieldLabelName());
            assertEquals("S", drafts.getObjectById(draft.getTableId()).getPublishStatus());
        }
    }

    @Test void relationPublicationIsIdempotentAndSurvivesReverseAndTablePublication() throws Exception {
        ddl("create table REL_PARENT (ID bigint primary key, TITLE varchar(40))");
        ddl("create table REL_CHILD (ID bigint primary key, PARENT_ID bigint)");
        TableStruct draft = draft("REL_PARENT");
        MetaTable parent = reverse("REL_PARENT"); MetaTable child = reverse("REL_CHILD");
        batch.revert(batch.previewRevert(JSONArray.of(ref(draft)), "tester"), "tester");
        assertEquals("S", batch.status(drafts.getObjectById(draft.getTableId())));
        for (int i = 0; i < 2; i++) {
            MetaRelation relation = new MetaRelation();
            relation.setParentTableId(parent.getTableId()); relation.setChildTableId(child.getTableId());
            relation.setRelationName("DETAILS"); relation.setRelationDetail(JSONObject.of("ID", "PARENT_ID"));
            relation.setRelationComment("关联MiXeD");
            reverse.createRelation(relation);
        }
        assertEquals(1, jdbc.queryForObject("select count(*) from F_META_RELATION where PARENT_TABLE_ID = ? and CHILD_TABLE_ID = ? and RELATION_NAME = 'DETAILS'", Integer.class, parent.getTableId(), child.getTableId()));
        reverse("REL_PARENT");
        assertEquals(1, jdbc.queryForObject("select count(*) from F_META_RELATION where PARENT_TABLE_ID = ?", Integer.class, parent.getTableId()));
        assertEquals("S", batch.status(drafts.getObjectById(draft.getTableId())), "独立发布关联不能使表草稿变为待发布");
        assertFalse(batch.previewRevert(JSONArray.of(ref(draft)), "tester").getJSONObject(0).getJSONArray("changedFields").contains("relations"));

        draft = drafts.getObjectById(draft.getTableId());
        JSONObject title = draft.getMetadataJson().getJSONArray("columns").stream().map(value -> (JSONObject)value)
                .filter(value -> "TITLE".equals(value.getString("columnName"))).findFirst().orElseThrow();
        title.put("maxLength", 80);
        design.updateTableStruct(draft, drafts.getObjectById(draft.getTableId()).getDraftFingerprint());
        JSONObject preview = design.previewPublish(draft.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        net.locode.platform.framework.common.ResponseData published = design.publishReviewed(draft.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, published.getCode(), JSONObject.toJSONString(published));
        assertEquals(1, jdbc.queryForObject("select count(*) from F_META_RELATION where PARENT_TABLE_ID = ?", Integer.class, parent.getTableId()));
        assertEquals("关联MiXeD", jdbc.queryForObject("select RELATION_COMMENT from F_META_RELATION where PARENT_TABLE_ID = ?", String.class, parent.getTableId()));
        assertEquals(80, columns.getObjectById(new MetaColumn(parent.getTableId(), "TITLE")).getColumnLength());
        assertEquals("S", drafts.getObjectById(draft.getTableId()).getPublishStatus());
    }

    @Test void publishPreviewsIndexOnlyChanges() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, TITLE varchar(64))");
        ddl("create index IX_TITLE on SAMPLE(TITLE)");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONArray("indexes").getJSONObject(0).put("indexType","UNIQUE");
        design.updateTableStruct(d, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        // 索引发布只增不删：同名索引定义不同直接拒绝，不做隐式替换。
        final String conflictDraftId = d.getTableId();
        assertThrows(ObjectException.class, () -> design.previewPublish(conflictDraftId));
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONArray("indexes").getJSONObject(0).put("indexName","IX_TITLE_NEW");
        design.updateTableStruct(d, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        JSONObject preview=design.previewPublish(d.getTableId());
        List<String> sql=preview.getJSONArray("sql").toJavaList(String.class);
        assertEquals(1, sql.size(), () -> "SQL list was: " + sql); assertTrue(sql.get(0).toLowerCase().startsWith("create unique index"), () -> "SQL was: " + sql.get(0));
    }

    @Test void publishOrmOnlyChangesKeepsPhysicalDataAndFormalIdentity() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)"); ddl("insert into SAMPLE values(42)");
        TableStruct d=draft("SAMPLE"); MetaTable m=reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        d=drafts.getObjectById(d.getTableId());
        d.getMetadataJson().getJSONObject("orm").put("objectTitle","updated-title"); design.updateTableStruct(d, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        assertEquals("W",batch.status(d));
        JSONObject preview=design.previewPublish(d.getTableId()); assertEquals(0,preview.getJSONArray("sql").size());
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        assertEquals("updated-title",meta.getObjectById(m.getTableId()).getObjectTitle()); assertEquals("S",batch.status(drafts.getObjectById(d.getTableId())));
        try(Statement statement=physical.createStatement();ResultSet rows=statement.executeQuery("select ID from SAMPLE")){assertTrue(rows.next());assertEquals(42,rows.getInt(1));}
        String id=d.getTableId();assertThrows(ObjectException.class,()->design.publishReviewed(id,preview.getString("fingerprint"), java.util.Map.of(), user));
    }

    @Test void missingPhysicalTableIsMarkedForRebuildAndRepublishRecreatesIt() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key, NAME varchar(40))");
        TableStruct d=draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)),"tester"),"tester");
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        ddl("drop table SAMPLE");
        // 未反向工程标记前：实时状态 W，但只读预览已可确认缺表并规划重建。
        assertEquals("W", batch.status(drafts.getObjectById(d.getTableId())));
        JSONObject directPreview = design.previewPublish(d.getTableId());
        assertTrue(directPreview.getJSONArray("sql").getString(0).toLowerCase().contains("create table"));
        assertEquals("S", meta.getMetaTableByName(resource.getServiceId(), "SAMPLE").getTableState());
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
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
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        // 重建成功：物理表回来，元数据待重建标记清除，发布状态一致。
        try(Statement statement=physical.createStatement();ResultSet rows=statement.executeQuery("select ID, NAME from SAMPLE")){assertFalse(rows.next());}
        assertEquals("S", meta.getMetaTableByName(resource.getServiceId(), "SAMPLE").getTableState());
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void missingTablePublishesDirectlyAndPreservesSharedMetadataConfiguration() throws Exception {
        ddl("create table DIRECT_REBUILD (ID bigint primary key, TITLE varchar(40))");
        TableStruct d = draft("DIRECT_REBUILD"); MetaTable original = reverse("DIRECT_REBUILD");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        reverse.patchMetadata(JSONObject.of("tableIds", JSONArray.of(original.getTableId()), "props",
                JSONObject.of("writeOptLog", "T", "objectTitle", "title")), "tester", false);
        reverse.patchMetadata(JSONObject.of("tableIds", JSONArray.of(original.getTableId()), "props",
                JSONObject.of("columnName", "TITLE", "fieldLabelName", "标题MiXeD",
                        "autoCreateRule", "C", "autoCreateParam", "MiXeD")), "tester", true);
        d = drafts.getObjectById(d.getTableId());
        JSONArray fields = d.getMetadataJson().getJSONArray("columns");
        fields.getJSONObject(1).put("maxLength", 80);
        fields.add(JSONObject.of("columnName", "NOTE", "fieldType", FieldType.STRING, "maxLength", 60));
        design.updateTableStruct(d, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        ddl("drop table DIRECT_REBUILD");
        TableStruct saved = drafts.getObjectById(d.getTableId());
        String bodyBefore = saved.getMetadataJson().toJSONString();
        String fingerprintBefore = saved.getDraftFingerprint();

        JSONObject preview = design.previewPublish(d.getTableId());
        assertEquals(preview.getString("fingerprint"), design.previewPublish(d.getTableId()).getString("fingerprint"));
        assertEquals("S", meta.getObjectById(original.getTableId()).getTableState());
        assertEquals("W", drafts.getObjectById(d.getTableId()).getPublishStatus());
        assertEquals(bodyBefore, drafts.getObjectById(d.getTableId()).getMetadataJson().toJSONString());
        assertEquals(fingerprintBefore, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        assertTrue(preview.getJSONArray("sql").getString(0).toUpperCase().contains("NOTE"));
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, result.getCode(), JSON.toJSONString(result));

        MetaTable restored = meta.getObjectWithReferences(original.getTableId());
        assertEquals(original.getTableId(), meta.getMetaTableByName(resource.getServiceId(), "DIRECT_REBUILD").getTableId());
        assertEquals("T", restored.getWriteOptLog());
        assertEquals("title", restored.getObjectTitle());
        assertEquals("标题MiXeD", restored.findFieldByColumn("TITLE").getFieldLabelName());
        assertEquals("C", restored.findFieldByColumn("TITLE").getAutoCreateRule());
        assertEquals("MiXeD", restored.findFieldByColumn("TITLE").getAutoCreateParam());
        assertEquals(80, restored.findFieldByColumn("TITLE").getColumnLength());
        assertNotNull(restored.findFieldByColumn("NOTE"));
        assertEquals("S", restored.getTableState());
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, TITLE, NOTE from DIRECT_REBUILD")) {
            assertFalse(rows.next());
        }
    }

    @Test void missingTablePublicationRejectsReappearedPhysicalTable() throws Exception {
        ddl("create table REAPPEARED (ID bigint primary key)");
        TableStruct d = draft("REAPPEARED"); reverse("REAPPEARED");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        ddl("drop table REAPPEARED");
        JSONObject preview = design.previewPublish(d.getTableId());
        ddl("create table REAPPEARED (ID bigint primary key)");
        ddl("insert into REAPPEARED (ID) values (42)");
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertThrows(ObjectException.class, () -> design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user));
        assertTrue(design.makePublishSqlList(d.getTableId()).isEmpty());
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID from REAPPEARED")) {
            assertTrue(rows.next()); assertEquals(42, rows.getInt(1));
        }
    }

    @Test void missingTablePublicationRejectsChangedSavedDraft() throws Exception {
        ddl("create table DRAFT_CHANGED (ID bigint primary key)");
        TableStruct d = draft("DRAFT_CHANGED"); reverse("DRAFT_CHANGED");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        ddl("drop table DRAFT_CHANGED");
        JSONObject preview = design.previewPublish(d.getTableId());
        TableStruct changed = drafts.getObjectById(d.getTableId());
        String baseline = changed.getDraftFingerprint();
        changed.getMetadataJson().getJSONArray("columns").add(JSONObject.of("columnName", "NOTE", "fieldType", FieldType.STRING, "maxLength", 60));
        design.updateTableStruct(changed, baseline);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertThrows(ObjectException.class, () -> design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user));
        assertNull(reverse.getRealTableWithColumns(resource.getServiceId(), "DRAFT_CHANGED"));
    }

    @Test void missingPhysicalReadMustBeConfirmedBeforeRebuildPreview() throws Exception {
        ddl("create table INVISIBLE (ID bigint primary key)");
        TableStruct d = draft("INVISIBLE"); MetaTable original = reverse("INVISIBLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        MetaDataManagerImpl incompleteReader = spy(reverse);
        doReturn(null).when(incompleteReader).getRealTableWithColumns(resource.getServiceId(), "INVISIBLE");
        inject(design, "metaDataManager", incompleteReader);
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        assertEquals("S", meta.getObjectById(original.getTableId()).getTableState());
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
        assertNotNull(reverse.getRealTableWithColumns(resource.getServiceId(), "INVISIBLE"));
    }

    @Test void missingTableWithoutSavedDraftCannotPublishOrCreateDraftDuringPreview() throws Exception {
        ddl("create table NO_DRAFT (ID bigint primary key)");
        MetaTable original = reverse("NO_DRAFT");
        ddl("drop table NO_DRAFT");
        assertThrows(ObjectException.class, () -> design.previewPublish(original.getTableId()));
        assertNull(drafts.getTableByName(resource.getServiceId(), "NO_DRAFT"));
        assertEquals("S", meta.getObjectById(original.getTableId()).getTableState());
        assertNull(reverse.getRealTableWithColumns(resource.getServiceId(), "NO_DRAFT"));
    }

    @Test void missingTablePreviewRejectsInsufficientPhysicalReadPermission() throws Exception {
        ddl("create table NO_PERMISSION (ID bigint primary key)");
        TableStruct d = draft("NO_PERMISSION"); MetaTable original = reverse("NO_PERMISSION");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        ddl("create user LIMITED password 'test-password'");
        AbstractDBConnectPools.delDataSource(resource);
        resource.setUsername("LIMITED"); resource.setPassword("test-password");
        MetaDataManagerImpl incompleteReader = spy(reverse);
        doReturn(null).when(incompleteReader).getRealTableWithColumns(resource.getServiceId(), "NO_PERMISSION");
        inject(design, "metaDataManager", incompleteReader);
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        assertEquals("S", meta.getObjectById(original.getTableId()).getTableState());
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID from NO_PERMISSION")) {
            assertFalse(rows.next());
        }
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
        design.updateTableStruct(d, drafts.getObjectById(d.getTableId()).getDraftFingerprint());
        JSONObject preview=design.previewPublish(d.getTableId());
        String joinedSql=String.join(" | ", preview.getJSONArray("sql").toJavaList(String.class));
        assertTrue(joinedSql.toLowerCase().contains("alter column NAME set data type".toLowerCase()), joinedSql);
        assertTrue(joinedSql.contains("set not null"), joinedSql);
        assertTrue(joinedSql.contains("set default 'N'"), joinedSql);
        assertFalse(joinedSql.toLowerCase().contains("modify column"), joinedSql);
        net.locode.platform.system.po.UserInfo user=new net.locode.platform.system.po.UserInfo();user.setUserCode("tester");
        var result=design.publishReviewed(d.getTableId(),preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0,result.getCode(),JSON.toJSONString(result));
        //发布后草稿与元数据/物理完全一致，不再残留差异 SQL（状态死锁解开的标志）
        assertEquals(0,design.previewPublish(d.getTableId()).getJSONArray("sql").size());
        try(Statement statement=physical.createStatement();
            ResultSet rows=statement.executeQuery("select IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH from information_schema.columns where TABLE_SCHEMA='PUBLIC' and TABLE_NAME='SAMPLE' and COLUMN_NAME='NAME'")){
            assertTrue(rows.next()); assertEquals("NO",rows.getString(1)); assertEquals(80,rows.getInt(2));
        }
        assertEquals("S",batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void batchPublishAfterDatabaseRecreated() throws Exception {
        @SuppressWarnings("unchecked")
        org.springframework.beans.factory.ObjectProvider<net.locode.platform.resource.service.TableStructManager> provider =
            mock(org.springframework.beans.factory.ObjectProvider.class);
        when(provider.getObject()).thenReturn(design);
        inject(design, "publisher", provider);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");

        // 模拟删库重建现场：小写表名/列名的存量草稿（用户 18 张表的真实形态），
        // 反向工程后标 W（草稿 N），物理库为空。
        List<String> names = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            String name = "tw" + i;
            ddl("create table " + name + " (id bigint primary key, name varchar(40), remark varchar(200), created_at datetime"
                    + (i == 2 ? ", quantity DECIMAL(14,2)" : "") + ")");
            TableStruct d = new TableStruct(); d.setTableId("draft-" + name); d.setServiceId(resource.getServiceId());
            d.setTableName(name); d.setPublishStatus("N");
            JSONArray lowerColumns = new JSONArray();
            lowerColumns.add(JSONObject.of("columnName","id","fieldType",FieldType.LONG,"mandatory",true,"primaryKey",true,"defaultValue",""));
            // tw1 的 name 列用数据库原生类型名（导入/历史草稿的真实形态，如 "VARCHAR"）：
            // 语义归一必须把它与回读的语义类型 "string" 判等，否则发布重建死循环。
            lowerColumns.add(JSONObject.of("columnName","name","fieldType",i == 1 ? "VARCHAR" : FieldType.STRING,"maxLength",40,"mandatory",false,"primaryKey",false,"defaultValue",""));
            lowerColumns.add(JSONObject.of("columnName","remark","fieldType",FieldType.STRING,"maxLength",200,"mandatory",false,"primaryKey",false,"defaultValue",""));
            // datetime 列：H2 落库为 TIMESTAMP，回读 fieldType=timestamp，语义等价必须收敛
            lowerColumns.add(JSONObject.of("columnName","created_at","fieldType","datetime","mandatory",false,"primaryKey",false,"defaultValue",""));
            lowerColumns.getJSONObject(0).put("index", 1);
            lowerColumns.getJSONObject(1).put("index", 2);
            lowerColumns.getJSONObject(2).put("index", 3);
            if (i == 2) {
                // 带精度后缀的原生类型形态（导入草稿的真实形态）：保存/发布时拆解为
                // 语义类型 + 长度 + 标度，与回读（NUMERIC→decimal + 14 + 2）对称收敛。
                JSONObject quantity = JSONObject.of("columnName", "quantity", "fieldType", "DECIMAL(14,2)",
                        "mandatory", false, "primaryKey", false, "defaultValue", "");
                quantity.put("index", 4);
                lowerColumns.add(quantity);
            }
            d.setMetadataJson(JSONObject.of("columns", lowerColumns));
            drafts.saveNewObject(d);
            reverse(name);
            ddl("drop table " + name);
            reverse.syncDb(resource.getServiceId(), "tester", new String[]{name});
            names.add(name);
        }
        // 前端流程：逐表预览拿 fingerprint，再批量确认发布
        JSONArray targets = new JSONArray();
        for (String name : names) {
            String tableId = drafts.getTableByName(resource.getServiceId(), name).getTableId();
            JSONObject preview = design.previewPublish(tableId);
            System.out.println("PREVIEW " + name + " -> " + preview.getJSONArray("sql").toJSONString());
            targets.add(JSONObject.of("draftTableId", tableId, "fingerprint", preview.getString("fingerprint")));
        }
        var result = design.publishDatabaseTables(resource.getServiceId(), targets, java.util.Map.of(), user);
        System.out.println("BATCH_RESULT=" + JSON.toJSONString(result));
        // 发布后残留差异 SQL 应为空：非空即状态死锁的根因
        for (String name : names) {
            String tableId = drafts.getTableByName(resource.getServiceId(), name.toUpperCase()).getTableId();
            System.out.println("AFTER " + name + " -> " + design.previewPublish(tableId).getJSONArray("sql").toJSONString());
        }
        org.junit.jupiter.api.Assertions.assertEquals(0, result.getCode(), JSON.toJSONString(result));
        for (String name : names) {
            // 小写草稿发布定型为大写标识符，H2 未加引号标识符按大写存储
            try (Statement statement = physical.createStatement();
                 ResultSet rows = statement.executeQuery("select count(*) from information_schema.tables where TABLE_NAME='" + name.toUpperCase() + "'")) {
                rows.next();
                org.junit.jupiter.api.Assertions.assertEquals(1, rows.getInt(1), name + " should exist physically");
            }
        }
    }

    @Test void consistentTablePreviewIsReadOnlyAndExplicitPublishChangesStatus() throws Exception {
        ddl("create table SAMPLE (ID bigint primary key)");
        TableStruct d = draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        // 三者一致，但落库状态仍为 W。
        drafts.updatePublishStatus(d.getTableId(), "W");
        JSONObject preview = design.previewPublish(d.getTableId());
        assertEquals(0, preview.getJSONArray("sql").size());
        assertEquals("W", drafts.getObjectById(d.getTableId()).getPublishStatus());
        // 只读预览保留原指纹；状态写入必须走有门禁的显式发布。
        assertEquals(preview.getString("fingerprint"), design.previewPublish(d.getTableId()).getString("fingerprint"));
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode(),
                JSON.toJSONString(design.previewPublish(d.getTableId())));
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
    }

    @Test void nonAsciiColumnDefaultConvergesAcrossUnicodeEscapeReadback() throws Exception {
        // H2 对非 ASCII 字符串默认值回读为 Unicode 转义字面量（U&'\5347'），而草稿存普通
        // 字面量 '升'。两者是同一默认值，裸文本比较会永远判不等：发布反复生成同一条
        // set default、执行成功后回读仍是转义形态，状态永远停在 W（publish_unverified）。
        ddl("create table CJK (ID bigint primary key, UNIT varchar(16) default '升')");
        TableStruct d = draft("CJK"); reverse("CJK");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        d = drafts.getObjectById(d.getTableId());
        for (Object value : d.getMetadataJson().getJSONArray("columns")) {
            JSONObject column = (JSONObject) value;
            if ("UNIT".equals(column.getString("columnName"))) column.put("defaultValue", "'升'");
        }
        drafts.updateObject(new String[]{"metadataJson"}, d);
        JSONObject preview = design.previewPublish(d.getTableId());
        assertEquals(0, preview.getJSONArray("sql").size(), () -> "SQL was: " + preview.getJSONArray("sql"));
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode(),
                JSON.toJSONString(design.previewPublish(d.getTableId())));
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void publishingRequiresReverseEngineeringAfterExternalColumnChanges() throws Exception {
        ddl("create table DRIFT (ID bigint primary key, NAME varchar(40) default '升')");
        TableStruct d = draft("DRIFT"); reverse("DRIFT");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
        ddl("alter table DRIFT add column EXTERNAL varchar(30)");
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        reverse("DRIFT");
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").stream()
                .anyMatch(sql -> sql.toString().toLowerCase().contains("drop column")));
        ddl("alter table DRIFT drop column NAME");
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        reverse("DRIFT");
        assertDoesNotThrow(() -> design.previewPublish(d.getTableId()));
    }

    @Test void canonicalComparisonRetainsQuotedWhitespaceDefaults() throws Exception {
        ddl("create table SPACE_DEFAULT (ID bigint primary key, MARK varchar(4) default ' ')");
        MetaTable m = reverse("SPACE_DEFAULT");
        MetaTable changed = TableStructureState.snapshot(meta.getObjectWithReferences(m.getTableId())).toJavaObject(MetaTable.class);
        JSONObject before = TableStructureState.canonical(changed, null, resource.getDBType(), true);
        changed.findFieldByColumn("MARK").setDefaultValue(null);
        assertNotEquals(before, TableStructureState.canonical(changed, null, resource.getDBType(), true));
    }

    @Test void defaultLiteralChangesPublishAndExternalChangesRequireReverse() throws Exception {
        ddl("create table DEFAULT_KINDS (ID bigint primary key, MARK varchar(100))");
        TableStruct d = draft("DEFAULT_KINDS"); reverse("DEFAULT_KINDS");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        for (String value : new String[]{"''", "'CURRENT_TIMESTAMP'", "CURRENT_TIMESTAMP"}) {
            d = drafts.getObjectById(d.getTableId());
            String expected = d.getDraftFingerprint();
            d.getMetadataJson().getJSONArray("columns").stream().map(x -> (JSONObject) x)
                    .filter(x -> "MARK".equals(x.getString("columnName"))).findFirst().orElseThrow()
                    .put("defaultValue", value);
            design.updateTableStruct(d, expected);
            assertEquals("W", batch.status(drafts.getObjectById(d.getTableId())));
            JSONObject preview = design.previewPublish(d.getTableId());
            assertFalse(preview.getJSONArray("sql").isEmpty(), preview::toJSONString);
            net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
            net.locode.platform.framework.common.ResponseData result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), result.getMessage());
            assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        }
        ddl("alter table DEFAULT_KINDS alter column MARK set default 'CURRENT_TIMESTAMP'");
        String id = d.getTableId();
        assertThrows(ObjectException.class, () -> design.previewPublish(id));
    }

    @Test void staleSharedDraftSaveCannotOverwriteAnotherEditorOrRecreateDeletedDraft() {
        TableStruct original = draft("EDIT_CONFLICT");
        TableStruct first = drafts.getObjectById(original.getTableId());
        TableStruct second = drafts.getObjectById(original.getTableId());
        String baseline = first.getDraftFingerprint();
        assertEquals(baseline, JSON.parseObject(JSON.toJSONString(first)).getString("draftFingerprint"));
        first.setPublishStatus("W"); first.setLastUpdator("another"); first.setLastUpdateTime(new java.util.Date());
        assertEquals(baseline, first.getDraftFingerprint());
        first.setTableComment("first editor");
        design.updateTableStruct(first, baseline);
        second.getMetadataJson().put("custom", "second editor");
        assertThrows(ObjectException.class, () -> design.updateTableStruct(second, baseline));
        assertThrows(ObjectException.class, () -> design.updateTableStruct(second, null));
        TableStruct saved = drafts.getObjectById(original.getTableId());
        assertEquals("first editor", saved.getTableComment());
        assertEquals("preserve", saved.getMetadataJson().getString("custom"));
        assertNotEquals(baseline, saved.getDraftFingerprint());
        String current = saved.getDraftFingerprint();
        drafts.deleteObjectById(saved.getTableId());
        assertThrows(ObjectException.class, () -> design.updateTableStruct(second, current));
        assertNull(drafts.getObjectById(saved.getTableId()));
    }

    @Test void newDraftMoveRejectsTargetNameConflictWithoutChangingEitherDraft() {
        TableStruct source = draft("MOVE_SOURCE");
        source.setTableLabelName("迁库配置测试");
        source.getMetadataJson().put("orm", JSONObject.of("deleteTagField", "IS_VALID=0",
                "checkVersionField", "VERSION", "writeOptLog", "T"));
        source.getMetadataJson().getJSONArray("columns").add(JSONObject.of("columnName", "NOTE",
                "fieldType", FieldType.STRING, "maxLength", 40, "propertyName", "mixedCaseName",
                "fieldLabelName", "备注", "defaultValue", "'MiXeD'", "autoCreateRule", "customRule"));
        drafts.updateObject(source);
        TableStruct target = draft("MOVE_TARGET");
        target.setServiceId("resource-b"); drafts.updateObject(target);
        String targetFingerprint = drafts.getObjectById(target.getTableId()).getDraftFingerprint();
        TableStruct submitted = drafts.getObjectById(source.getTableId());
        String baseline = submitted.getDraftFingerprint();
        String definition = submitted.getMetadataJson().toJSONString();
        submitted.setServiceId("resource-b"); submitted.setTableName("move_target");
        assertThrows(ObjectException.class, () -> design.updateTableStruct(submitted, baseline));
        TableStruct preserved = drafts.getObjectById(source.getTableId());
        assertEquals(source.getTableId(), preserved.getTableId());
        assertEquals(resource.getServiceId(), preserved.getServiceId());
        assertEquals("MOVE_SOURCE", preserved.getTableName());
        assertEquals("迁库配置测试", preserved.getTableLabelName());
        assertEquals(baseline, preserved.getDraftFingerprint());
        assertEquals(definition, preserved.getMetadataJson().toJSONString());
        assertEquals(targetFingerprint, drafts.getObjectById(target.getTableId()).getDraftFingerprint());
        assertEquals(2, jdbc.queryForObject("select count(*) from F_TABLE_STRUCT", Integer.class));

        submitted.setTableName("move_available");
        design.updateTableStruct(submitted, baseline);
        TableStruct moved = drafts.getObjectById(source.getTableId());
        assertEquals(source.getTableId(), moved.getTableId());
        assertEquals("resource-b", moved.getServiceId());
        assertEquals("MOVE_AVAILABLE", moved.getTableName());
        assertEquals("迁库配置测试", moved.getTableLabelName());
        assertEquals(definition, moved.getMetadataJson().toJSONString());
        assertEquals(targetFingerprint, drafts.getObjectById(target.getTableId()).getDraftFingerprint());
        assertEquals(2, jdbc.queryForObject("select count(*) from F_TABLE_STRUCT", Integer.class));
    }

    @Test void indexAndViewChangesAfterPublishPreviewInvalidateConfirmation() throws Exception {
        ddl("create table PREVIEW_BASE (ID bigint primary key)");
        ddl("create view PREVIEW_VIEW as select ID from PREVIEW_BASE");
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        for (String name : new String[]{"PREVIEW_BASE", "PREVIEW_VIEW"}) {
            TableStruct d = draft(name);
            if ("PREVIEW_VIEW".equals(name)) {
                d.setTableType("V");
                d.setViewSql("select ID from PREVIEW_BASE");
                d.getMetadataJson().put("viewSql", d.getViewSql());
                d.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("primaryKey", false);
                drafts.updateObject(d);
            }
            reverse(name);
            batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
            JSONObject preview = design.previewPublish(d.getTableId());
            if ("PREVIEW_BASE".equals(name)) ddl("create index EXTERNAL_IX on PREVIEW_BASE(ID)");
            else ddl("create or replace view PREVIEW_VIEW as select ID from PREVIEW_BASE where ID > 0");
            assertThrows(ObjectException.class, () -> design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user));
        }
    }

    @Test void physicalTableDetailsExposeExistingIndexAndViewDefinitions() throws Exception {
        ddl("create table DETAILS_BASE (ID bigint primary key, TITLE varchar(20))");
        ddl("create unique index DETAILS_TITLE on DETAILS_BASE(TITLE)");
        ddl("create view DETAILS_VIEW as select TITLE from DETAILS_BASE");
        JSONObject table = reverse.getRealTableDetails(resource.getServiceId(), "DETAILS_BASE");
        assertEquals("T", table.getString("tableType"));
        assertEquals(resource.getDBType().name(), table.getString("databaseType"));
        assertEquals(2, table.getJSONArray("columns").size());
        assertEquals("DETAILS_TITLE", table.getJSONArray("indexes").getJSONObject(0).getString("indexName"));
        JSONObject view = reverse.getRealTableDetails(resource.getServiceId(), "DETAILS_VIEW");
        assertEquals("V", view.getString("tableType"));
        assertTrue(view.getString("viewSql").contains("DETAILS_BASE"));
        assertTrue(view.getJSONArray("indexes").isEmpty());
        assertNull(reverse.getRealTableDetails(resource.getServiceId(), "ABSENT"));
    }

    @Test void rebuildingMissingTablePreservesDraftFieldsAndBusinessProperties() throws Exception {
        ddl("create table REBUILD (ID bigint primary key, TITLE varchar(40))");
        TableStruct d = draft("REBUILD"); MetaTable m = reverse("REBUILD");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        d = drafts.getObjectById(d.getTableId());
        d.setTableLabelName("器材记录");
        JSONObject orm = d.getMetadataJson().getJSONObject("orm");
        orm.put("writeOptLog", "T"); orm.put("objectTitle", "title");
        JSONObject title = d.getMetadataJson().getJSONArray("columns").getJSONObject(1);
        title.put("autoCreateRule", "C"); title.put("autoCreateParam", "'默认标题'");
        title.put("referenceType", "1"); title.put("referenceData", "equipment-title");
        drafts.updateObject(d);
        String bodyBefore = d.getMetadataJson().toJSONString();
        ddl("drop table REBUILD"); reverse("REBUILD");
        assertEquals("W", meta.getObjectById(m.getTableId()).getTableState());
        TableStruct preserved = drafts.getObjectById(d.getTableId());
        assertEquals("N", preserved.getPublishStatus());
        assertEquals(bodyBefore, preserved.getMetadataJson().toJSONString());
        JSONObject preview = design.previewPublish(d.getTableId());
        assertTrue(preview.getJSONArray("sql").stream().anyMatch(sql -> sql.toString().toLowerCase().contains("create table")));
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        MetaTable rebuilt = meta.getObjectWithReferences(m.getTableId());
        assertEquals("S", rebuilt.getTableState());
        assertEquals("器材记录", rebuilt.getTableLabelName());
        assertEquals("T", rebuilt.getWriteOptLog());
        assertEquals("title", rebuilt.getObjectTitle());
        assertEquals("C", rebuilt.findFieldByColumn("TITLE").getAutoCreateRule());
        assertEquals("'默认标题'", rebuilt.findFieldByColumn("TITLE").getAutoCreateParam());
        assertEquals("equipment-title", rebuilt.findFieldByColumn("TITLE").getReferenceData());
        assertNotNull(reverse.getRealTableWithColumns(resource.getServiceId(), "REBUILD").findFieldByColumn("TITLE"));
        assertEquals("S", drafts.getObjectById(d.getTableId()).getPublishStatus());
    }

    @Test void publishStatusFieldStaysPublishedAcrossSequentialPublishes() throws Exception {
        // 前端批量发布是逐表循环（preview→publishReviewed）。每张表发布成功后，
        // 库内 PUBLISH_STATUS 字段必须保持 S：后续表的发布链路（syncDb/record）与
        // 下一轮面板的反复预览都不得把它打回 W——否则用户看到"发布成功但状态未更新"。
        ddl("create table SEQ_A (ID bigint primary key, UNIT varchar(16) default '升')");
        ddl("create table SEQ_B (ID bigint primary key, NAME varchar(40))");
        TableStruct a = draft("SEQ_A"); reverse("SEQ_A");
        TableStruct b = draft("SEQ_B"); reverse("SEQ_B");
        batch.revert(batch.previewRevert(JSONArray.of(ref(a)), "tester"), "tester");
        batch.revert(batch.previewRevert(JSONArray.of(ref(b)), "tester"), "tester");
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        for (TableStruct d : List.of(a, b)) {
            JSONObject preview = design.previewPublish(d.getTableId());
            assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode(),
                    JSON.toJSONString(design.previewPublish(d.getTableId())));
        }
        for (TableStruct d : List.of(a, b))
            assertEquals("S", jdbc.queryForObject(
                    "select PUBLISH_STATUS from F_TABLE_STRUCT where TABLE_ID = ?", String.class, d.getTableId()));
        // 第二轮：对 B 重复"仅元数据"发布、对 A 反复预览（面板刷新的真实形态），A/B 状态不得回退。
        JSONObject again = design.previewPublish(b.getTableId());
        assertEquals(0, design.publishReviewed(b.getTableId(), again.getString("fingerprint"), java.util.Map.of(), user).getCode());
        design.previewPublish(a.getTableId());
        design.previewPublish(a.getTableId());
        for (TableStruct d : List.of(a, b))
            assertEquals("S", jdbc.queryForObject(
                    "select PUBLISH_STATUS from F_TABLE_STRUCT where TABLE_ID = ?", String.class, d.getTableId()));
    }

    @Test void retryAfterInterruptedPublishDoesNotRecreateExistingTable() throws Exception {
        // 模拟发布收尾中断：物理表已按草稿建成，但元数据卡在待重建（tableState=W）。
        ddl("create table SAMPLE (ID bigint primary key, NAME varchar(40))");
        TableStruct d = draft("SAMPLE"); reverse("SAMPLE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        MetaTable m = meta.getMetaTableByName(resource.getServiceId(), "SAMPLE");
        m.setTableState("W"); meta.updateObject(new String[]{"tableState"}, m);
        // W 态重试不得生成 create table 撞已存在的表：按已存在表比对，应无差异 DDL。
        List<String> sql = design.makePublishSqlList(d.getTableId());
        assertTrue(sql.stream().noneMatch(x -> x.toLowerCase().contains("create table")), () -> "SQL was: " + sql);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        JSONObject preview = design.previewPublish(d.getTableId());
        var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, result.getCode(), JSON.toJSONString(result));
        // 发布收尾清除待重建标记，状态收敛。
        assertEquals("S", meta.getMetaTableByName(resource.getServiceId(), "SAMPLE").getTableState());
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void allGenericFieldTypesPublishAndConvergeIncludingGeneratedIdentity() throws Exception {
        String[] types = {FieldType.IDENTITY, FieldType.STRING, FieldType.INTEGER, FieldType.NUMBER,
                FieldType.FLOAT, FieldType.MONEY, FieldType.DOUBLE, FieldType.LONG, FieldType.BOOLEAN,
                FieldType.DATE, FieldType.DATETIME, FieldType.TIMESTAMP, FieldType.FILE_ID, FieldType.ENUM_NAME,
                FieldType.TEXT, FieldType.BYTE_ARRAY, FieldType.FILE, FieldType.JSON_OBJECT};
        TableStruct d = draft("ALL_TYPES"); String baseline = d.getDraftFingerprint();
        JSONArray definitions = new JSONArray();
        for (int i = 0; i < types.length; i++) {
            JSONObject column = JSONObject.of("columnName", i == 0 ? "ID" : "COL_" + i, "fieldType", types[i],
                    "mandatory", i == 0, "primaryKey", i == 0);
            if (i == 1) column.put("maxLength", 32);
            if (i == 3) { column.put("maxLength", 18); column.put("scale", 4); column.put("defaultValue", "'1.2500'"); }
            if (i == 5) column.put("defaultValue", "'2.00'");
            definitions.add(column);
        }
        d.setMetadataJson(JSONObject.of("columns", definitions)); design.updateTableStruct(d, baseline);
        JSONObject preview = design.previewPublish(d.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, result.getCode(), JSON.toJSONString(result)
                + " pending=" + TableStructureState.canonical(d.toTableInfo(resource.getDBType()), null, resource.getDBType(), false)
                + " actual=" + TableStructureState.canonical(meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), "ALL_TYPES").getTableId()), null, resource.getDBType(), true)
                + " sql=" + design.makePublishSqlList(d.getTableId()));
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
        MetaTable formal = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), "ALL_TYPES").getTableId());
        for (int i = 0; i < types.length; i++) assertEquals(types[i], formal.findFieldByColumn(i == 0 ? "ID" : "COL_" + i).getFieldType());
        JSONObject actual = reverse.getRealTableDetails(resource.getServiceId(), "ALL_TYPES");
        JSONArray actualColumns = actual.getJSONArray("columns");
        assertEquals(18, actualColumns.size());
        assertEquals(FieldType.IDENTITY, actualColumns.getJSONObject(0).getString("fieldType"));
        assertTrue(actualColumns.getJSONObject(0).getBooleanValue("autoIncrement"));
        assertEquals(18, actualColumns.getJSONObject(3).getIntValue("maxLength"));
        assertEquals(4, actualColumns.getJSONObject(3).getIntValue("scale"));
        assertEquals(24, actualColumns.getJSONObject(5).getIntValue("maxLength"));
        assertEquals(4, actualColumns.getJSONObject(5).getIntValue("scale"));
        assertEquals(64, actualColumns.getJSONObject(12).getIntValue("maxLength"));
        assertEquals(64, actualColumns.getJSONObject(13).getIntValue("maxLength"));
        for (int i : new int[]{15, 16}) assertEquals(FieldType.BYTE_ARRAY, actualColumns.getJSONObject(i).getString("fieldType"));
        assertEquals(FieldType.TEXT, actualColumns.getJSONObject(17).getString("fieldType"));
        JSONArray saved = drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns");
        for (int i = 0; i < types.length; i++) assertEquals(types[i], saved.getJSONObject(i).getString("fieldType"));
        ddl("insert into ALL_TYPES(COL_1, COL_2, COL_4, COL_6, COL_7, COL_8, COL_9, COL_10, COL_11, COL_12, COL_13, COL_14, COL_15, COL_16, COL_17)"
                + " values('first', 123, 1.125, 9.875, 9007199254740991, 'T', DATE '2026-10-02', TIMESTAMP '2026-10-02 12:34:56',"
                + " TIMESTAMP '2026-10-02 12:34:56.123456', 'file-id', 'ACTIVE', '" + "long-text-".repeat(80) + "', X'0102', X'0304', '{\"x\":1}')");
        ddl("insert into ALL_TYPES(COL_1) values('second')");
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select * from ALL_TYPES order by ID")) {
            assertTrue(rows.next()); assertEquals(1, rows.getLong("ID"));
            assertEquals("first", rows.getString("COL_1")); assertEquals(123, rows.getInt("COL_2"));
            assertEquals(new java.math.BigDecimal("1.2500"), rows.getBigDecimal("COL_3"));
            assertEquals(1.125, rows.getDouble("COL_4")); assertEquals(9.875, rows.getDouble("COL_6"));
            assertEquals(new java.math.BigDecimal("2.0000"), rows.getBigDecimal("COL_5"));
            assertEquals(9007199254740991L, rows.getLong("COL_7")); assertEquals("T", rows.getString("COL_8"));
            assertEquals(java.sql.Date.valueOf("2026-10-02"), rows.getDate("COL_9"));
            assertEquals(java.sql.Timestamp.valueOf("2026-10-02 12:34:56"), rows.getTimestamp("COL_10"));
            assertEquals(java.sql.Timestamp.valueOf("2026-10-02 12:34:56.123456"), rows.getTimestamp("COL_11"));
            assertEquals("file-id", rows.getString("COL_12")); assertEquals("ACTIVE", rows.getString("COL_13"));
            assertEquals("long-text-".repeat(80), rows.getString("COL_14"));
            assertArrayEquals(new byte[]{1, 2}, rows.getBytes("COL_15")); assertEquals("{\"x\":1}", rows.getString("COL_17"));
            assertArrayEquals(new byte[]{3, 4}, rows.getBytes("COL_16"));
            assertTrue(rows.next()); assertEquals(2, rows.getLong("ID"));
            for (int index : new int[]{2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17}) assertNull(rows.getObject("COL_" + index));
            assertFalse(rows.next());
        }
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into ALL_TYPES(COL_1) values('" + "x".repeat(33) + "')"));
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into ALL_TYPES(COL_12) values('" + "x".repeat(65) + "')"));
        reverse("ALL_TYPES");
        formal = meta.getObjectWithReferences(formal.getTableId());
        for (int i = 0; i < types.length; i++) assertEquals(types[i], formal.findFieldByColumn(i == 0 ? "ID" : "COL_" + i).getFieldType());
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
    }

    @Test void publishingAllTypesWithPageDefaultsConvergesAfterStrictPhysicalReadback() throws Exception {
        String[] types = {FieldType.IDENTITY, FieldType.STRING, FieldType.INTEGER, FieldType.NUMBER,
                FieldType.FLOAT, FieldType.MONEY, FieldType.DOUBLE, FieldType.LONG, FieldType.BOOLEAN,
                FieldType.DATE, FieldType.DATETIME, FieldType.TIMESTAMP, FieldType.FILE_ID, FieldType.ENUM_NAME,
                FieldType.TEXT, FieldType.BYTE_ARRAY, FieldType.FILE, FieldType.JSON_OBJECT};
        String[] names = {"ID", "STRING_VALUE", "INTEGER_VALUE", "DECIMAL_VALUE", "FLOAT_VALUE", "MONEY_VALUE",
                "DOUBLE_VALUE", "LONG_VALUE", "BOOLEAN_VALUE", "DATE_VALUE", "DATETIME_VALUE", "TIMESTAMP_VALUE",
                "FILE_ID_VALUE", "ENUM_VALUE", "TEXT_VALUE", "BYTES_VALUE", "FILE_VALUE", "OBJECT_VALUE"};
        String[] defaults = {"", "'类型验证'", "42", "123.4500", "1.25", "12.3400", "2.5", "9007199254740991",
                "'T'", "DATE '2026-10-02'", "CURRENT_TIMESTAMP", "TIMESTAMP '2026-10-02 08:20:00'",
                "'FILE_20261002'", "'OPEN'", "'大文本类型验证'", "", "", "'{\"type\":\"object\",\"count\":2}'"};
        TableStruct d = draft("PAGE_DEFAULT_TYPES"); String baseline = d.getDraftFingerprint();
        JSONArray definitions = new JSONArray();
        for (int i = 0; i < types.length; i++) {
            int length = i == 1 ? 100 : i == 3 ? 20 : i == 5 ? 24 : i == 12 || i == 13 ? 64 : 0;
            definitions.add(JSONObject.of("columnName", names[i], "fieldLabelName", types[i] + "字段类型验收",
                    "fieldType", types[i], "maxLength", length, "scale", i == 3 || i == 5 ? 4 : 0,
                    "primaryKey", i == 0, "mandatory", i == 0 || i == 1, "defaultValue", defaults[i],
                    "columnComment", "", "index", i + 1));
        }
        d.setMetadataJson(JSONObject.of("columns", definitions, "orm", JSONObject.of("deleteTagField", "BOOLEAN_VALUE=F",
                "checkVersionField", "INTEGER_VALUE", "fulltextSearch", "F", "writeOptLog", "T")));
        d.setTableLabelName("全部字段类型及identity验证");
        d.setTableComment("20261002字段类型与外部改类型专用；保留业务配置及两行数据");
        design.updateTableStruct(d, baseline);
        JSONObject preview = design.previewPublish(d.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        JSONObject strict = reverse.verifyRealTable(resource.getServiceId(), d.getTableName());
        assertEquals(18, strict.getJSONArray("columns").size());
        MetaTable formal = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), d.getTableName()).getTableId());
        assertEquals(0, result.getCode(), JSON.toJSONString(result)
                + " pending=" + TableStructureState.canonical(d.toTableInfo(resource.getDBType()), null, resource.getDBType(), false)
                + " actual=" + TableStructureState.canonical(formal, null, resource.getDBType(), true)
                + " sql=" + design.makePublishSqlList(d.getTableId()));
        ddl("insert into PAGE_DEFAULT_TYPES default values");
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select * from PAGE_DEFAULT_TYPES")) {
            assertTrue(rows.next()); assertEquals(1, rows.getLong("ID")); assertEquals("类型验证", rows.getString("STRING_VALUE"));
            assertEquals("大文本类型验证", rows.getString("TEXT_VALUE"));
            assertEquals(new java.math.BigDecimal("123.4500"), rows.getBigDecimal("DECIMAL_VALUE"));
            assertEquals(1.25, rows.getDouble("FLOAT_VALUE")); assertEquals(new java.math.BigDecimal("12.3400"), rows.getBigDecimal("MONEY_VALUE"));
            assertEquals(9007199254740991L, rows.getLong("LONG_VALUE"));
            assertEquals(java.sql.Date.valueOf("2026-10-02"), rows.getDate("DATE_VALUE"));
            assertEquals(java.sql.Timestamp.valueOf("2026-10-02 08:20:00"), rows.getTimestamp("TIMESTAMP_VALUE"));
            assertEquals("{\"type\":\"object\",\"count\":2}", rows.getString("OBJECT_VALUE")); assertFalse(rows.next());
        }
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
        d = drafts.getObjectById(d.getTableId()); baseline = d.getDraftFingerprint();
        d.getMetadataJson().getJSONArray("columns").getJSONObject(14).put("defaultValue", "'新的大文本类型验证'");
        design.updateTableStruct(d, baseline);
        preview = design.previewPublish(d.getTableId());
        assertEquals(JSONArray.of("alter table PAGE_DEFAULT_TYPES alter column TEXT_VALUE set default '新的大文本类型验证'"),
                preview.getJSONArray("sql"));
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        ddl("insert into PAGE_DEFAULT_TYPES default values");
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, TEXT_VALUE from PAGE_DEFAULT_TYPES order by ID")) {
            assertTrue(rows.next()); assertEquals(1, rows.getLong("ID")); assertEquals("大文本类型验证", rows.getString("TEXT_VALUE"));
            assertTrue(rows.next()); assertEquals(2, rows.getLong("ID")); assertEquals("新的大文本类型验证", rows.getString("TEXT_VALUE"));
            assertFalse(rows.next());
        }
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
    }

    @Test void externalIdentityChangesReverseAndExplicitAdoptionPreserveExistingRows() throws Exception {
        ddl("create table IDENTITY_CHANGE (ID bigint primary key, NAME varchar(40))");
        ddl("insert into IDENTITY_CHANGE values(42, 'existing')");
        TableStruct d = draft("IDENTITY_CHANGE"); reverse("IDENTITY_CHANGE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        for (String type : new String[]{FieldType.IDENTITY, FieldType.LONG}) {
            String tableId = d.getTableId();
            String definition = drafts.getObjectById(tableId).getMetadataJson().toJSONString();
            ddl("alter table IDENTITY_CHANGE alter column ID " + (FieldType.IDENTITY.equals(type)
                    ? "bigint generated by default as identity" : "drop identity"));
            assertThrows(ObjectException.class, () -> design.previewPublish(tableId));
            reverse("IDENTITY_CHANGE");
            assertEquals(definition, drafts.getObjectById(tableId).getMetadataJson().toJSONString());
            ObjectException unsupported = assertThrows(ObjectException.class, () -> design.previewPublish(tableId));
            assertInstanceOf(UnsupportedOperationException.class, unsupported.getCause());
            d = drafts.getObjectById(tableId); String baseline = d.getDraftFingerprint();
            d.setTableComment("saved after external identity change");
            design.updateTableStruct(d, baseline);
            assertEquals(definition, drafts.getObjectById(tableId).getMetadataJson().toJSONString());
            d = drafts.getObjectById(tableId); baseline = d.getDraftFingerprint();
            d.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("fieldType", type);
            design.updateTableStruct(d, baseline);
            JSONObject preview = design.previewPublish(d.getTableId());
            assertTrue(preview.getJSONArray("sql").isEmpty(), preview.toJSONString());
            var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
            assertEquals(0, result.getCode(), JSON.toJSONString(result));
            assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
            assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
            MetaColumn actual = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), "IDENTITY_CHANGE").getTableId()).findFieldByColumn("ID");
            assertEquals(FieldType.IDENTITY.equals(type), actual.isAutoIncrement()); assertTrue(actual.isPrimaryKey());
            if (FieldType.IDENTITY.equals(type)) {
                ddl("insert into IDENTITY_CHANGE(NAME) values('generated')");
                try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID from IDENTITY_CHANGE where NAME='generated'")) {
                    assertTrue(rows.next()); assertTrue(rows.getLong(1) > 0); assertNotEquals(42, rows.getLong(1));
                }
            } else assertThrows(java.sql.SQLException.class, () -> ddl("insert into IDENTITY_CHANGE(NAME) values('missing-key')"));
        }
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select NAME from IDENTITY_CHANGE where ID=42")) {
            assertTrue(rows.next()); assertEquals("existing", rows.getString(1));
        }
    }

    @Test void identityNormalizesMandatoryWithoutClaimingAnotherPrimaryKey() throws Exception {
        TableStruct d = draft("IDENTITY_NULLABILITY");
        String baseline = d.getDraftFingerprint();
        d.getMetadataJson().getJSONArray("columns").add(JSONObject.of("columnName", "SEQ",
                "fieldType", FieldType.IDENTITY, "mandatory", false, "primaryKey", false));
        design.updateTableStruct(d, baseline);
        JSONObject saved = drafts.getObjectById(d.getTableId()).getMetadataJson().getJSONArray("columns").getJSONObject(1);
        assertTrue(saved.getBooleanValue("mandatory"), "identity is intrinsically non-null");
        assertFalse(saved.getBooleanValue("primaryKey"), "identity must not add a primary key");
        JSONObject preview = design.previewPublish(d.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        ddl("insert into IDENTITY_NULLABILITY(ID) values(10), (20)");
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, SEQ from IDENTITY_NULLABILITY order by ID")) {
            assertTrue(rows.next()); assertEquals(10, rows.getLong("ID")); assertEquals(1, rows.getLong("SEQ"));
            assertTrue(rows.next()); assertEquals(20, rows.getLong("ID")); assertEquals(2, rows.getLong("SEQ")); assertFalse(rows.next());
        }
        var actual = reverse.getRealTableWithColumns(resource.getServiceId(), d.getTableName()).findFieldByColumn("SEQ");
        assertEquals(FieldType.IDENTITY, actual.getFieldType()); assertTrue(actual.isMandatory()); assertFalse(actual.isPrimaryKey());
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into IDENTITY_NULLABILITY(ID, SEQ) values(30, null)"));
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
    }

    @Test void unsupportedFieldTypesRejectDraftWritesAndSqlProjectionWithoutPhysicalChanges() throws Exception {
        int index = 0;
        for (String type : new String[]{FieldType.OBJECT_LIST, FieldType.VOID, "unsupported_custom"}) {
            TableStruct existing = draft("UNSUPPORTED_TYPE_" + ++index);
            String definition = existing.getMetadataJson().toJSONString();
            existing.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("fieldType", type);
            assertThrows(ObjectException.class, () -> design.updateTableStruct(existing,
                    drafts.getObjectById(existing.getTableId()).getDraftFingerprint()));
            assertThrows(ObjectException.class, () -> existing.toTableInfo(resource.getDBType()));
            assertEquals(definition, drafts.getObjectById(existing.getTableId()).getMetadataJson().toJSONString());
            assertNull(reverse.getRealTableWithColumns(resource.getServiceId(), existing.getTableName()));
            TableStruct candidate = JSON.parseObject(JSON.toJSONString(existing), TableStruct.class);
            candidate.setTableId("unsupported-new-" + index); candidate.setTableName("UNSUPPORTED_NEW_" + index);
            assertThrows(ObjectException.class, () -> design.saveTableStruct(candidate));
            assertNull(drafts.getObjectById(candidate.getTableId()));
            assertNull(reverse.getRealTableWithColumns(resource.getServiceId(), candidate.getTableName()));
        }
    }

    @Test void boundedBinaryLengthDriftIsDetectedAndNativeBlobRestorationPreservesData() throws Exception {
        ddl("create table BINARY_LENGTH_DRIFT (ID bigint primary key, PAYLOAD varbinary(16))");
        ddl("insert into BINARY_LENGTH_DRIFT values(1, X'0102')");
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into BINARY_LENGTH_DRIFT values(2, X'" + "01".repeat(32) + "')"));
        TableStruct d = draft("BINARY_LENGTH_DRIFT"); MetaTable formal = reverse(d.getTableName());
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        formal = meta.getObjectWithReferences(formal.getTableId());
        String body = drafts.getObjectById(d.getTableId()).getMetadataJson().toJSONString();
        ddl("alter table BINARY_LENGTH_DRIFT alter column PAYLOAD set data type varbinary(64)");
        ddl("insert into BINARY_LENGTH_DRIFT values(2, X'" + "01".repeat(32) + "')");
        var physicalTable = reverse.getRealTableWithColumns(resource.getServiceId(), d.getTableName());
        assertEquals(64, physicalTable.findFieldByColumn("PAYLOAD").getMaxLength());
        assertNotEquals(TableStructureState.physical(formal, resource.getDBType()), TableStructureState.physical(physicalTable, resource.getDBType()));
        assertThrows(ObjectException.class, () -> design.previewPublish(d.getTableId()));
        reverse(d.getTableName());
        assertEquals(body, drafts.getObjectById(d.getTableId()).getMetadataJson().toJSONString());
        assertEquals("W", batch.status(drafts.getObjectById(d.getTableId())));
        JSONObject preview = design.previewPublish(d.getTableId());
        assertTrue(preview.getJSONArray("sql").stream().anyMatch(x -> x.toString().toLowerCase().contains("alter column payload set data type blob")), preview::toJSONString);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        assertEquals("BINARY LARGE OBJECT", reverse.getRealTableWithColumns(resource.getServiceId(), d.getTableName()).findFieldByColumn("PAYLOAD").getColumnType());
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, PAYLOAD from BINARY_LENGTH_DRIFT order by ID")) {
            assertTrue(rows.next()); assertEquals(1, rows.getLong("ID")); assertArrayEquals(new byte[]{1, 2}, rows.getBytes("PAYLOAD"));
            assertTrue(rows.next()); assertEquals(2, rows.getLong("ID")); assertEquals(32, rows.getBytes("PAYLOAD").length);
            for (byte value : rows.getBytes("PAYLOAD")) assertEquals(1, value);
            assertFalse(rows.next());
        }
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
    }

    @Test void externalTypeChangesReverseSaveAndRestorePreserveRowsConfigurationAndUnselectedTarget() throws Exception {
        for (String name : new String[]{"TYPE_SELECTED", "TYPE_UNSELECTED"}) {
            ddl("create table " + name + " (ID bigint primary key, AMOUNT decimal(12,2) default 1.25 not null, NAME varchar(24) default 'Mixed')");
            ddl("create unique index UX_" + name + "_NAME on " + name + "(NAME)");
            ddl("insert into " + name + " values(42, 7.25, 'preserved')");
            TableStruct d = draft(name); reverse(name);
            batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
            d = drafts.getObjectById(d.getTableId()); String baseline = d.getDraftFingerprint();
            d.setTableComment("business table description");
            d.getMetadataJson().put("orm", JSONObject.of("deleteTagField", "", "checkVersionField", "", "fulltextSearch", "F", "writeOptLog", "F"));
            JSONObject amount = d.getMetadataJson().getJSONArray("columns").stream().map(x -> (JSONObject) x)
                    .filter(x -> "AMOUNT".equals(x.getString("columnName"))).findFirst().orElseThrow();
            amount.put("fieldLabelName", "Business amount"); amount.put("referenceType", "1"); amount.put("referenceData", "amount_dictionary");
            design.updateTableStruct(d, baseline);
            JSONObject preview = design.previewPublish(d.getTableId());
            net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
            assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        }
        TableStruct selected = drafts.getTableByName(resource.getServiceId(), "TYPE_SELECTED");
        String selectedId = selected.getTableId();
        TableStruct unselected = drafts.getTableByName(resource.getServiceId(), "TYPE_UNSELECTED");
        String selectedBody = selected.getMetadataJson().toJSONString(), unselectedBody = unselected.getMetadataJson().toJSONString();
        MetaTable selectedMeta = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), selected.getTableName()).getTableId());
        String unselectedMeta = TableStructureState.snapshot(meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), unselected.getTableName()).getTableId())).toJSONString();
        for (String name : new String[]{selected.getTableName(), unselected.getTableName()}) {
            ddl("alter table " + name + " alter column ID set data type integer");
            ddl("alter table " + name + " alter column AMOUNT set data type decimal(18,4)");
            ddl("alter table " + name + " alter column NAME set data type varchar(80)");
        }
        assertThrows(ObjectException.class, () -> design.previewPublish(selectedId));
        assertNotEquals(TableStructureState.physical(selectedMeta, resource.getDBType()),
                TableStructureState.physical(reverse.getRealTableWithColumns(resource.getServiceId(), selected.getTableName()), resource.getDBType()));
        reverse(selected.getTableName());
        MetaTable reversed = meta.getObjectWithReferences(selectedMeta.getTableId());
        assertEquals(selectedMeta.getTableId(), reversed.getTableId());
        assertEquals(FieldType.INTEGER, reversed.findFieldByColumn("ID").getFieldType());
        assertEquals(18, reversed.findFieldByColumn("AMOUNT").getMaxLength()); assertEquals(4, reversed.findFieldByColumn("AMOUNT").getScale());
        assertEquals(80, reversed.findFieldByColumn("NAME").getMaxLength());
        assertEquals("Business amount", reversed.findFieldByColumn("AMOUNT").getFieldLabelName());
        assertEquals("amount_dictionary", reversed.findFieldByColumn("AMOUNT").getReferenceData());
        assertEquals(selectedBody, drafts.getObjectById(selected.getTableId()).getMetadataJson().toJSONString());
        assertEquals(unselectedBody, drafts.getObjectById(unselected.getTableId()).getMetadataJson().toJSONString());
        assertEquals(unselectedMeta, TableStructureState.snapshot(meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), unselected.getTableName()).getTableId())).toJSONString());
        selected = drafts.getObjectById(selected.getTableId()); String baseline = selected.getDraftFingerprint();
        selected.setTableComment("business description saved after external type change"); design.updateTableStruct(selected, baseline);
        JSONObject preview = design.previewPublish(selected.getTableId());
        assertEquals(3, preview.getJSONArray("sql").stream().filter(x -> x.toString().toLowerCase().contains("set data type")).count(), preview::toJSONString);
        assertTrue(preview.getJSONArray("sql").stream().noneMatch(x -> x.toString().toLowerCase().matches(".*(drop column|rename column|drop table).*")), preview::toJSONString);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertEquals(0, design.publishReviewed(selected.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode());
        MetaTable restored = meta.getObjectWithReferences(selectedMeta.getTableId());
        assertEquals(FieldType.LONG, restored.findFieldByColumn("ID").getFieldType());
        assertTrue(restored.findFieldByColumn("ID").isPrimaryKey()); assertTrue(restored.findFieldByColumn("ID").isMandatory());
        assertEquals(12, restored.findFieldByColumn("AMOUNT").getMaxLength()); assertEquals(2, restored.findFieldByColumn("AMOUNT").getScale());
        assertEquals(24, restored.findFieldByColumn("NAME").getMaxLength());
        assertEquals("amount_dictionary", restored.findFieldByColumn("AMOUNT").getReferenceData());
        assertEquals("business description saved after external type change", restored.getTableComment());
        assertEquals("F", restored.getFulltextSearch()); assertEquals("F", restored.getWriteOptLog());
        assertEquals("", restored.getDeleteTagField()); assertEquals("", restored.getCheckVersionField());
        assertTrue(batch.captureTable(resource.getServiceId(), selected.getTableName()).getJSONArray("indexes").stream()
                .anyMatch(x -> "UX_TYPE_SELECTED_NAME".equals(((JSONObject) x).getString("indexName"))));
        for (String name : new String[]{selected.getTableName(), unselected.getTableName()}) {
            try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, AMOUNT, NAME from " + name)) {
                assertTrue(rows.next()); assertEquals(42, rows.getLong("ID")); assertEquals(0, new java.math.BigDecimal("7.25").compareTo(rows.getBigDecimal("AMOUNT")));
                assertEquals("preserved", rows.getString("NAME")); assertFalse(rows.next());
            }
        }
        assertEquals("S", batch.status(drafts.getObjectById(selected.getTableId())));
        assertTrue(design.previewPublish(selected.getTableId()).getJSONArray("sql").isEmpty());
        assertEquals(FieldType.INTEGER, reverse.getRealTableWithColumns(resource.getServiceId(), unselected.getTableName()).findFieldByColumn("ID").getFieldType());
        assertThrows(ObjectException.class, () -> design.previewPublish(unselected.getTableId()));
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into TYPE_SELECTED values(42, 9.25, 'new-name')"));
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into TYPE_SELECTED values(43, 9.25, 'preserved')"));
    }

    @Test void changingPrimaryKeyTypePreservesRowsAndIndexes() throws Exception {
        ddl("create table KEY_TYPE (ID bigint primary key, NAME varchar(40))");
        ddl("create index KEY_TYPE_ID on KEY_TYPE(ID)");
        ddl("insert into KEY_TYPE values(42, 'preserved')");
        TableStruct d = draft("KEY_TYPE"); reverse("KEY_TYPE");
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        d = drafts.getObjectById(d.getTableId());
        String baseline = d.getDraftFingerprint();
        d.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("fieldType", FieldType.INTEGER);
        design.updateTableStruct(d, baseline);
        JSONObject preview = design.previewPublish(d.getTableId());
        List<String> sql = preview.getJSONArray("sql").toJavaList(String.class);
        assertTrue(sql.stream().anyMatch(x -> x.toLowerCase().contains("alter column id set data type int")),
                () -> "SQL was: " + sql);
        assertTrue(sql.stream().noneMatch(x -> x.toLowerCase().contains("rename column") || x.toLowerCase().contains("drop column")),
                () -> "SQL was: " + sql);
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, NAME from KEY_TYPE")) {
            assertTrue(rows.next()); assertEquals(42L, rows.getLong("ID")); assertEquals("preserved", rows.getString("NAME"));
        }
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var result = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, result.getCode(), JSON.toJSONString(result));
        var actual = reverse.getRealTableWithColumns(resource.getServiceId(), "KEY_TYPE");
        assertEquals(FieldType.INTEGER, actual.findFieldByColumn("ID").getFieldType());
        assertTrue(actual.findFieldByColumn("ID").isPrimaryKey());
        assertTrue(batch.captureTable(resource.getServiceId(), "KEY_TYPE").getJSONArray("indexes").stream()
                .anyMatch(x -> "KEY_TYPE_ID".equals(((JSONObject) x).getString("indexName"))));
        try (Statement statement = physical.createStatement(); ResultSet rows = statement.executeQuery("select ID, NAME from KEY_TYPE")) {
            assertTrue(rows.next()); assertEquals(42, rows.getInt("ID")); assertEquals("preserved", rows.getString("NAME")); assertFalse(rows.next());
        }
        assertThrows(java.sql.SQLException.class, () -> ddl("insert into KEY_TYPE values(42, 'duplicate')"));
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
    }

    @Test void lostPrimaryKeyIsRestoredOnPublish() throws Exception {
        // 模拟历史发布的列重建把物理主键弄丢（rename 旧主键列/drop 时约束随之删除）。
        ddl("create table NOPK (ID varchar(40), NAME varchar(40))");
        TableStruct d = draft("NOPK"); reverse("NOPK");
        // 草稿保留主键声明（现场形态：设计有主键，物理与元数据均无），不经 revert 覆写。
        // 发布清单必须补建主键，且回读核验后状态收敛。
        List<String> sql = design.makePublishSqlList(d.getTableId());
        assertTrue(sql.stream().anyMatch(x -> x.toLowerCase().contains("add primary key")), () -> "SQL was: " + sql);
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo();
        user.setUserCode("tester");
        JSONObject preview = design.previewPublish(d.getTableId());
        assertEquals(0, design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user).getCode(),
                JSON.toJSONString(design.previewPublish(d.getTableId())));
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
    }

    @Test void h2PublicationConvergesForOracleNumericScaleSentinelWithoutEditingTheDraft() {
        TableStruct d = draft("NUMERIC_SENTINEL");
        d.getMetadataJson().getJSONArray("columns").add(JSONObject.of("columnName", "AMOUNT",
                "fieldType", FieldType.NUMBER, "maxLength", 24, "scale", -127));
        drafts.updateObject(d);
        String original = d.getMetadataJson().toJSONString();
        JSONObject preview = design.previewPublish(d.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var published = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, published.getCode(), JSON.toJSONString(published));
        TableStruct saved = drafts.getObjectById(d.getTableId());
        assertEquals(original, saved.getMetadataJson().toJSONString());
        assertEquals("S", batch.status(saved));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
        MetaTable actual = meta.getObjectWithReferences(meta.getMetaTableByName(resource.getServiceId(), d.getTableName()).getTableId());
        assertEquals(0, actual.findFieldByColumn("AMOUNT").getScale());
        assertEquals(24, actual.findFieldByColumn("AMOUNT").getMaxLength());
    }

    @Test void compositeKeyUsesPhysicalSequenceAcrossUnorderedMetadataAndRejectsExplicitChanges() {
        TableStruct d = draft("COMPOSITE_ORDER");
        JSONArray definitions = new JSONArray();
        String[] names = {"USERCODE", "CATALOGCODE", "DATA_CODE"};
        for (int i = 0; i < names.length; i++) definitions.add(JSONObject.of("columnName", names[i],
                "fieldType", FieldType.STRING, "maxLength", 32, "primaryKey", true, "mandatory", true, "index", i + 1));
        d.getMetadataJson().put("columns", definitions); drafts.updateObject(d);
        // Simulate the control database's natural alphabetical row order. COLUMN_ORDER stays intact.
        MetaTableDao unordered = spy(meta);
        doAnswer(call -> {
            MetaTable value = (MetaTable) call.callRealMethod();
            value.getColumns().sort(java.util.Comparator.comparing(MetaColumn::getColumnName));
            return value;
        }).when(unordered).fetchObjectReferences(any(MetaTable.class));
        inject(batch, "metaTableDao", unordered);
        JSONObject preview = design.previewPublish(d.getTableId());
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        var published = design.publishReviewed(d.getTableId(), preview.getString("fingerprint"), java.util.Map.of(), user);
        assertEquals(0, published.getCode(), JSON.toJSONString(published));
        assertEquals(List.of(names), batch.captureTable(resource.getServiceId(), d.getTableName()).getJSONArray("primaryKeys")
                .stream().map(value -> ((JSONObject) value).getString("columnName")).toList());
        assertEquals("S", batch.status(drafts.getObjectById(d.getTableId())));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty());
        d = drafts.getObjectById(d.getTableId());
        JSONArray reordered = d.getMetadataJson().getJSONArray("columns");
        java.util.Collections.reverse(reordered);
        drafts.updateObject(d);
        assertEquals("S", batch.status(d));
        assertTrue(design.previewPublish(d.getTableId()).getJSONArray("sql").isEmpty(), "display/list order is not key order");
        for (Object value : reordered) {
            JSONObject column = (JSONObject) value;
            column.put("primaryKeyOrder", "CATALOGCODE".equals(column.getString("columnName")) ? 1
                    : "USERCODE".equals(column.getString("columnName")) ? 2 : 3);
        }
        drafts.updateObject(d);
        String tableId = d.getTableId();
        Object priorMessages = ReflectionTestUtils.getField(net.locode.platform.framework.common.I18nSupport.class, "messageSource");
        var messages = new org.springframework.context.support.ResourceBundleMessageSource();
        messages.setBasename("i18n/messages"); messages.setDefaultEncoding("UTF-8");
        new net.locode.platform.framework.common.I18nSupport().setMessageSource(messages);
        try {
            assertEquals("W", batch.status(d));
            assertTrue(d.getPublishStatusCheckError().contains("COMPOSITE_ORDER"));
            ObjectException rejected = assertThrows(ObjectException.class, () -> design.previewPublish(tableId));
            assertInstanceOf(UnsupportedOperationException.class, rejected.getCause());
            assertTrue(rejected.getMessage().contains("COMPOSITE_ORDER"));
            assertTrue(rejected.getMessage().contains(rejected.getCause().getMessage()));
        } finally {
            ReflectionTestUtils.setField(net.locode.platform.framework.common.I18nSupport.class, "messageSource", priorMessages);
        }
        assertEquals(List.of(names), batch.captureTable(resource.getServiceId(), d.getTableName()).getJSONArray("primaryKeys")
                .stream().map(value -> ((JSONObject) value).getString("columnName")).toList());
    }

    @Test void changingPhysicalCompositeKeySequenceInvalidatesTheReviewedFingerprint() throws Exception {
        ddl("create table KEY_SEQUENCE_BASELINE (A varchar(20) not null, B varchar(20) not null, primary key(B, A))");
        TableStruct d = draft("KEY_SEQUENCE_BASELINE"); reverse(d.getTableName());
        batch.revert(batch.previewRevert(JSONArray.of(ref(d)), "tester"), "tester");
        TableStruct implicit = drafts.getObjectById(d.getTableId());
        for (Object value : implicit.getMetadataJson().getJSONArray("columns"))
            ((JSONObject) value).remove("primaryKeyOrder");
        drafts.updateObject(implicit);
        JSONObject before = design.previewPublish(d.getTableId());
        assertTrue(before.getJSONArray("sql").isEmpty());
        // Only actual key order changes: physical column order and key membership stay the same.
        ddl("alter table KEY_SEQUENCE_BASELINE drop primary key");
        ddl("alter table KEY_SEQUENCE_BASELINE add primary key(A, B)");
        JSONObject after = design.previewPublish(d.getTableId());
        assertTrue(after.getJSONArray("sql").isEmpty());
        assertNotEquals(before.getString("fingerprint"), after.getString("fingerprint"));
        net.locode.platform.system.po.UserInfo user = new net.locode.platform.system.po.UserInfo(); user.setUserCode("tester");
        assertThrows(ObjectException.class,
                () -> design.publishReviewed(d.getTableId(), before.getString("fingerprint"), java.util.Map.of(), user));
        assertEquals(List.of("A", "B"), batch.captureTable(resource.getServiceId(), d.getTableName()).getJSONArray("primaryKeys")
                .stream().map(value -> ((JSONObject) value).getString("columnName")).toList());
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
