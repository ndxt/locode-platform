package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.controller.TableDesignController;
import net.locode.platform.resource.dao.MetaRelationDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.impl.TableBatchManagerImpl;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Actual platform DAOs and isolated physical H2 tables; authorization is mocked explicitly. */
class TableDesignRemovalManagerTest {
    private SingleConnectionDataSource platform;
    private JdbcTemplate jdbc;
    private TableDesignRemovalManager manager;
    private TableStructDao drafts;
    private MetaTableDao tables;
    private ApplicationDocumentDao documents;
    private MetaDataManager metadata;
    private ApplicationResourcesManager resources;
    private ApplicationManager applications;
    private MockedStatic<SecurityMetadata> security;
    private TransactionTemplate transaction;
    private DataService database;
    private Connection physical;
    private TableBatchManagerImpl batch;

    @BeforeEach void setup() throws Exception {
        platform = new SingleConnectionDataSource("jdbc:h2:mem:removal_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        jdbc = new JdbcTemplate(platform);
        for (Class<?> type : List.of(TableStruct.class, MetaTable.class, MetaColumn.class, MetaRelation.class, ApplicationDocument.class)) createTable(type);
        jdbc.execute("create table F_APPLICATION_INFO (APPLICATION_ID varchar(100) primary key, TOP_UNIT varchar(100))");
        jdbc.update("insert into F_APPLICATION_INFO values ('app','tenant'),('other-app','tenant'),('foreign-app','foreign')");
        drafts = new TableStructDao(); drafts.setDataSource(platform);
        tables = new MetaTableDao(); tables.setDataSource(platform);
        documents = new ApplicationDocumentDao(); documents.setDataSource(platform);
        MetaRelationDao relations = new MetaRelationDao(); relations.setDataSource(platform);
        metadata = Mockito.mock(MetaDataManager.class);
        resources = Mockito.mock(ApplicationResourcesManager.class);
        applications = Mockito.mock(ApplicationManager.class);
        manager = new TableDesignRemovalManager();
        ReflectionTestUtils.setField(manager, "drafts", drafts);
        ReflectionTestUtils.setField(manager, "tables", tables);
        ReflectionTestUtils.setField(manager, "relations", relations);
        ReflectionTestUtils.setField(manager, "documents", documents);
        ReflectionTestUtils.setField(manager, "metadata", metadata);
        ReflectionTestUtils.setField(manager, "resources", resources);
        ReflectionTestUtils.setField(manager, "applications", applications);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        Mockito.when(applications.getApplicationInfoById("app")).thenReturn(app);
        ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("app"); binding.setResourceId("resource");
        Mockito.when(resources.listApplicationResources("app", ApplicationResources.RES_TYPE_DATA_SERVICE, null)).thenReturn(List.of(binding));
        database = new DataService(); database.setServiceId("resource"); database.setTopUnit("tenant"); database.setServiceType(DataService.TYPE_DATABASE);
        database.setServiceUrl("jdbc:h2:mem:removal_physical_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        database.setUsername("sa"); database.setPassword(""); database.setExtProps(JSONObject.of("schema", "PUBLIC"));
        physical = DriverManager.getConnection(database.getServiceUrl(), "sa", "");
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService("resource")).thenReturn(database);
        batch = Mockito.spy(new TableBatchManagerImpl());
        ReflectionTestUtils.setField(batch, "metaDataCache", cache);
        ReflectionTestUtils.setField(manager, "batch", batch);
        Mockito.when(metadata.getDatabaseInfo("resource")).thenReturn(database);
        security = Mockito.mockStatic(SecurityMetadata.class);
        transaction = new TransactionTemplate(new DataSourceTransactionManager(platform));
    }

    @AfterEach void close() throws Exception {
        security.close(); AbstractDBConnectPools.delDataSource(database); physical.close(); platform.destroy();
    }

    private void physicalTable(String name) throws Exception {
        try (var statement = physical.createStatement()) { statement.execute("create table " + name + " (ID bigint)"); }
    }

    private void createTable(Class<?> type) {
        List<String> fields = new ArrayList<>(), primary = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            Class<?> value = field.getType();
            String sqlType = value == JSONObject.class || field.getName().equals("docContent") ? "clob"
                    : value == java.util.Date.class ? "timestamp" : value == Integer.class ? "int"
                    : value == Boolean.class ? "char(1)" : "varchar(2000)";
            fields.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) primary.add(column.name());
        }
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", fields)
                + ",primary key(" + String.join(",", primary) + "))");
    }

    private TableStruct draft(String id, String resource, String name) {
        TableStruct draft = new TableStruct(); draft.setTableId(id); draft.setServiceId(resource); draft.setTableName(name);
        draft.setMetadataJson(JSONObject.of("columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", "long"))));
        drafts.saveNewObject(draft); return draft;
    }

    private void metadata(String id, String resource, String name) {
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME) values (?,?,?)", id, resource, name);
        jdbc.update("insert into F_META_COLUMN(TABLE_ID,COLUMN_NAME,COLUMN_TYPE,FIELD_TYPE) values (?,'ID','BIGINT','long')", id);
    }

    private JSONObject form(String draft, String metadata) {
        return JSONObject.of("applicationId", "app", "resourceId", "resource", "tableName", "PROBE", "draftTableId", draft, "metadataTableId", metadata);
    }

    private JSONObject confirm(JSONObject form) {
        form.put("expectedFingerprint", manager.preview(form, "user").getString("fingerprint"));
        return form;
    }

    private JSONObject member(String resource, String name, String draft, String metadata) {
        JSONObject sources = new JSONObject();
        if (draft != null) sources.put("draft", JSONObject.of("id", draft));
        if (metadata != null) sources.put("metadata", JSONObject.of("id", metadata));
        return JSONObject.of("resourceId", resource, "tableName", name, "sources", sources);
    }

    private ApplicationDocument document(String id, String application, JSONObject... members) {
        ApplicationDocument doc = new ApplicationDocument(); doc.setDocId(id); doc.setApplicationId(application);
        doc.setDocName(id + ".db.json"); doc.setDocType("tableDesign");
        doc.setDocContent(JSONObject.of("tables", new JSONArray(List.of(members))).toJSONString());
        documents.saveDocument(doc); return doc;
    }

    private long count(String table) { return jdbc.queryForObject("select count(*) from " + table, Long.class); }

    @Test void greenDeletesOnlyItsNativeDraftAndKeepsSameNameOtherResource() {
        draft("draft", "resource", "PROBE"); draft("other", "other-resource", "PROBE");
        JSONObject form = form("draft", null);
        JSONObject preview = manager.preview(form, "user");
        Assertions.assertEquals("draft_new", preview.getString("state"));
        Assertions.assertTrue(preview.getBooleanValue("canDelete"));
        form.put("expectedFingerprint", preview.getString("fingerprint"));
        JSONObject result = transaction.execute(status -> manager.remove(form, "user"));
        Assertions.assertTrue(result.getBooleanValue("deleted"));
        Assertions.assertNull(drafts.getObjectById("draft"));
        Assertions.assertNotNull(drafts.getObjectById("other"));
        Mockito.verify(metadata, Mockito.times(2)).getDatabaseInfo("resource");
        Mockito.verifyNoMoreInteractions(metadata);
        Mockito.verify(batch, Mockito.times(2)).confirmMissing(Mockito.eq("resource"), Mockito.argThat(items ->
                items.size() == 1 && "PROBE".equals(items.get(0).getTableName())));
        Mockito.verifyNoMoreInteractions(batch);
    }

    @Test void purpleDeletesColumnsAndBothRelationshipDirectionsAndKeepsUnrelatedDefinitions() {
        draft("draft", "resource", "PROBE"); metadata("meta", "resource", "PROBE"); metadata("keep", "resource", "KEEP");
        jdbc.update("insert into F_META_RELATION(RELATION_ID,PARENT_TABLE_ID,CHILD_TABLE_ID) values ('parent','meta','keep'),('child','keep','meta'),('self','meta','meta'),('keep','keep','keep')");
        JSONObject form = confirm(form("draft", "meta"));
        Assertions.assertEquals("db_missing", manager.preview(form, "user").getString("state"));
        transaction.execute(status -> manager.remove(form, "user"));
        Assertions.assertEquals(0, count("F_TABLE_STRUCT"));
        Assertions.assertEquals(1, count("F_META_TABLE")); Assertions.assertEquals(1, count("F_META_COLUMN")); Assertions.assertEquals(1, count("F_META_RELATION"));
        Assertions.assertNotNull(tables.getObjectById("keep"));
    }

    @Test void purpleCanDeleteMetadataWithoutAnyDraft() {
        metadata("meta", "resource", "PROBE");
        JSONObject form = confirm(form(null, "meta"));
        transaction.execute(status -> manager.remove(form, "user"));
        Assertions.assertEquals(0, count("F_META_TABLE")); Assertions.assertEquals(0, count("F_META_COLUMN"));
    }

    @Test void crossResourceRelationshipsAreBlockedWithoutTouchingEitherResource() {
        metadata("meta", "resource", "PROBE"); metadata("other", "other-resource", "OTHER");
        jdbc.update("insert into F_META_RELATION(RELATION_ID,PARENT_TABLE_ID,CHILD_TABLE_ID) values ('cross','other','meta')");
        JSONObject form = form(null, "meta");
        JSONObject preview = manager.preview(form, "user");
        Assertions.assertFalse(preview.getBooleanValue("canDelete"));
        Assertions.assertEquals("TABLE_DESIGN_CROSS_RESOURCE_RELATION", preview.getString("code"));
        Assertions.assertEquals("cross", preview.getJSONArray("blockedRelations").getJSONObject(0).getString("relationId"));
        form.put("expectedFingerprint", preview.getString("fingerprint"));
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        Assertions.assertEquals(2, count("F_META_TABLE")); Assertions.assertEquals(1, count("F_META_RELATION"));
    }

    @Test void nativeNameCasingAndDatabaseIdentifierRulesCannotHidePhysicalTables() throws Exception {
        draft("draft", "resource", "probe"); physicalTable("PROBE");
        JSONObject form = form("draft", null);
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form, "user"));
        Assertions.assertNotNull(drafts.getObjectById("draft"));
    }

    @Test void presentPhysicalTableAndFailedReadsNeverPermitDeletion() throws Exception {
        draft("draft", "resource", "PROBE"); JSONObject form = confirm(form("draft", null));
        physicalTable("PROBE");
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        Mockito.doThrow(new IllegalStateException("database offline")).when(batch).confirmMissing(Mockito.anyString(), Mockito.anyList());
        Assertions.assertThrows(IllegalStateException.class, () -> manager.preview(form, "user"));
        Assertions.assertThrows(IllegalStateException.class, () -> manager.remove(form, "user"));
        Assertions.assertNotNull(drafts.getObjectById("draft"));
    }

    @Test void staleDraftMetadataAndCurrentDocumentFingerprintsRejectWithoutDeleting() {
        TableStruct draft = draft("draft", "resource", "PROBE"); metadata("meta", "resource", "PROBE");
        JSONObject form = confirm(form("draft", "meta"));
        draft.getMetadataJson().put("editorExtension", "changed"); drafts.updateObject(draft);
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        confirm(form); jdbc.update("update F_META_COLUMN set COLUMN_COMMENT='changed' where TABLE_ID='meta'");
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        confirm(form); jdbc.update("update F_META_COLUMN set REFERENCE_TYPE='1',REFERENCE_DATA='changed-dictionary' where TABLE_ID='meta'");
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        document("current", "app", member("resource", "PROBE", "draft", "meta")); form.put("documentId", "current"); confirm(form);
        jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_ID='current'", JSONObject.of("tables", new JSONArray()).toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        Assertions.assertEquals(1, count("F_TABLE_STRUCT")); Assertions.assertEquals(1, count("F_META_TABLE"));
    }

    @Test void referencesIncludeOtherApplicationsAndUnboundDesignsButExcludeOnlyValidCurrentFile() {
        draft("draft", "resource", "PROBE");
        document("current", "app", member("resource", "PROBE", "draft", null));
        document("other-file", "other-app", member("resource", "probe", null, null));
        document("wrong-resource", "app", member("other-resource", "PROBE", null, null));
        document("foreign", "foreign-app", member("resource", "PROBE", "draft", null));
        ApplicationDocument deleted = document("deleted", "app", member("resource", "PROBE", "draft", null));
        deleted.setDeleted(true); documents.updateDocumentContent(deleted);
        JSONObject form = form("draft", null); form.put("documentId", "current");
        JSONObject preview = manager.preview(form, "user");
        Assertions.assertFalse(preview.getBooleanValue("canDelete"));
        Assertions.assertEquals("TABLE_DESIGN_REFERENCED", preview.getString("code"));
        Assertions.assertEquals(1, preview.getJSONArray("referencedDocuments").size());
        Assertions.assertEquals("other-file", preview.getJSONArray("referencedDocuments").getJSONObject(0).getString("documentId"));
        form.put("expectedFingerprint", preview.getString("fingerprint"));
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        form.put("documentId", "other-file"); Assertions.assertThrows(ObjectException.class, () -> manager.preview(form, "user"));
        Assertions.assertNotNull(drafts.getObjectById("draft"));
    }

    @Test void newlyAddedReferencesAndNativeIdsCannotBypassExecuteCheck() {
        draft("draft", "resource", "PROBE"); JSONObject form = confirm(form("draft", null));
        document("added", "app", member("another-resource", "RENAMED", "draft", null));
        Assertions.assertThrows(ObjectException.class, () -> manager.remove(form, "user"));
        Assertions.assertNotNull(drafts.getObjectById("draft"));
    }

    @Test void inaccessibleProjectReferenceNamesAreHiddenWithoutWeakeningTheBlock() {
        draft("draft", "resource", "PROBE");
        document("visible", "app", member("resource", "PROBE", "draft", null));
        document("private-name", "other-app", member("resource", "PROBE", "draft", null));
        security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "other-app", "user"))
                .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "access denied"));
        JSONObject preview = manager.preview(form("draft", null), "user");
        Assertions.assertFalse(preview.getBooleanValue("canDelete"));
        JSONArray references = preview.getJSONArray("referencedDocuments");
        Assertions.assertEquals(2, references.size());
        Assertions.assertEquals("visible.db.json", references.getJSONObject(0).getString("docName"));
        Assertions.assertEquals("visible", references.getJSONObject(0).getString("documentId"));
        JSONObject hidden = references.getJSONObject(1);
        Assertions.assertEquals("", hidden.getString("documentId")); Assertions.assertEquals("", hidden.getString("applicationId"));
        Assertions.assertFalse(preview.toJSONString().contains("private-name"));
        Assertions.assertFalse(preview.toJSONString().contains("other-app"));
        Assertions.assertNotNull(hidden.getString("docName"));
    }

    @Test void malformedReferenceDocumentsFailClosedAndRelationOnlyReferencesBlock() {
        metadata("meta", "resource", "PROBE"); metadata("keep", "resource", "KEEP");
        jdbc.update("insert into F_META_RELATION(RELATION_ID,PARENT_TABLE_ID,CHILD_TABLE_ID) values ('relation','meta','keep')");
        ApplicationDocument doc = document("relation-only", "app");
        doc.setDocContent(JSONObject.of("tables", new JSONArray(), "graph", JSONObject.of("relations", JSONArray.of(JSONObject.of("data", JSONObject.of("metadataRelationId", "relation"))))).toJSONString());
        documents.updateDocumentContent(doc);
        Assertions.assertFalse(manager.preview(form(null, "meta"), "user").getBooleanValue("canDelete"));
        doc.setDocContent("broken"); documents.updateDocumentContent(doc);
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form(null, "meta"), "user"));
        Assertions.assertNotNull(tables.getObjectById("meta"));
    }

    @Test void wrongLayerIdentityPermissionsBindingAndTenantFailBeforePhysicalRead() {
        draft("draft", "resource", "PROBE");
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form("wrong", null), "user"));
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form(null, null), "user"));
        Mockito.doThrow(new IllegalArgumentException("denied")).when(resources).assertDataServicePower("resource", "user");
        Assertions.assertThrows(IllegalArgumentException.class, () -> manager.preview(form("draft", null), "user"));
        Mockito.doNothing().when(resources).assertDataServicePower("resource", "user");
        Mockito.when(resources.listApplicationResources("app", ApplicationResources.RES_TYPE_DATA_SERVICE, null)).thenReturn(List.of());
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form("draft", null), "user"));
        Mockito.when(metadata.getDatabaseInfo("resource")).thenReturn(new DataService());
        Assertions.assertThrows(ObjectException.class, () -> manager.preview(form("draft", null), "user"));
        Mockito.verifyNoInteractions(batch);
        security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "user"), Mockito.times(5));
    }

    @Test void failedPlatformDeleteRollsBackRemovedColumnsAndRelations() {
        draft("draft", "resource", "PROBE"); metadata("meta", "resource", "PROBE");
        jdbc.update("insert into F_META_RELATION(RELATION_ID,PARENT_TABLE_ID,CHILD_TABLE_ID) values ('self','meta','meta')");
        JSONObject form = confirm(form("draft", "meta"));
        TableStructDao failing = Mockito.spy(drafts);
        Mockito.doThrow(new IllegalStateException("write failure")).when(failing).deleteObjectById("draft");
        ReflectionTestUtils.setField(manager, "drafts", failing);
        Assertions.assertThrows(IllegalStateException.class, () -> transaction.execute(status -> manager.remove(form, "user")));
        Assertions.assertEquals(1, count("F_TABLE_STRUCT")); Assertions.assertEquals(1, count("F_META_TABLE"));
        Assertions.assertEquals(1, count("F_META_COLUMN")); Assertions.assertEquals(1, count("F_META_RELATION"));
    }

    @Test void controllerRejectsMissingResourceBeforeResolvingWriteTargets() {
        TableDesignController controller = new TableDesignController();
        ProjectResourceWriteManager writes = Mockito.mock(ProjectResourceWriteManager.class);
        ReflectionTestUtils.setField(controller, "projectResourceWrites", writes);
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        try (var session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(new UserInfo());
            Assertions.assertThrows(ObjectException.class, () -> controller.removeDesignTable(new JSONObject(), request));
            Assertions.assertThrows(ObjectException.class, () -> controller.removeDesignTable(null, request));
            Mockito.verifyNoInteractions(writes);
        }
    }
}
