package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.*;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.*;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.service.ProjectResourceWriteManager;
import net.locode.platform.resource.service.TableDesignDocumentWriteGuard;
import net.locode.platform.resource.service.impl.TableStructManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.lang.reflect.Field;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/** Actual table drafts, shared resource gate, ordinary document guard and workspace name validation. */
class ProjectImportErPreparationH2Test {
    @TempDir Path storage;

    @Test
    void sourceErKeepsItsFileNameAndLayoutAndPreservesAnUnrelatedExistingErOnReplay() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.seedExistingDesign();
            Mockito.clearInvocations(env.guard);
            ApplicationDocument original = env.documents.getDocumentById("existing-design");
            String originalBody = original.getDocContent(); byte[] originalTree = ProjectArchiveSupport.canonicalBytes(env.node("existing-design"));
            JSONObject session = env.create("three-tables"), plan = env.plan(session);
            Assertions.assertTrue(plan.getBooleanValue("canExecute"));
            Assertions.assertEquals(3, plan.getJSONArray("designs").size());
            JSONObject plannedDocument = plan.getJSONArray("designDocuments").getJSONObject(0);
            Assertions.assertEquals("Source ER", plannedDocument.getString("docName"));
            Assertions.assertNotEquals(original.getDocId(), plannedDocument.getString("docId"));
            JSONObject command = env.write(plan, "design-three"), completed = env.manager.design("app", session.getString("sessionId"), command, env.base.user);
            Assertions.assertEquals("WAITING_PUBLICATION", completed.getString("state"));
            Assertions.assertEquals("SUCCEEDED", completed.getJSONObject("operation").getString("state"));
            env.base.assertCounters(5, 7);
            Assertions.assertEquals(4, env.count("F_TABLE_STRUCT")); Assertions.assertEquals(0, env.count("F_META_TABLE"));
            Assertions.assertEquals(originalBody, env.documents.getDocumentById(original.getDocId()).getDocContent());
            Assertions.assertArrayEquals(originalTree, ProjectArchiveSupport.canonicalBytes(env.node(original.getDocId())));
            ApplicationDocument imported = env.documents.getDocumentById(plannedDocument.getString("docId"));
            Assertions.assertEquals("Source ER", imported.getDocName());
            JSONObject content = JSONObject.parseObject(imported.getDocContent());
            Assertions.assertEquals(3, content.getJSONArray("tables").size());
            Assertions.assertEquals(3, content.getJSONObject("graph").getJSONArray("tables").size());
            Assertions.assertEquals("source-extension", content.getString("extension"));
            Assertions.assertEquals(120, content.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).getJSONObject("position").getIntValue("x"));
            for (Object value : content.getJSONArray("tables")) {
                JSONObject table = (JSONObject) value, source = table.getJSONObject("sources").getJSONObject("draft");
                TableStruct actual = env.drafts.getObjectById(source.getString("id"));
                Assertions.assertNotNull(actual); Assertions.assertEquals("target-db", actual.getServiceId());
                Assertions.assertEquals("N", actual.getPublishStatus()); Assertions.assertEquals(actual.getDraftFingerprint(), source.getString("draftFingerprint"));
            }
            JSONObject snapshot = env.base.workspace.getSnapshot("app"); byte[] storedDrafts = env.draftState();
            JSONObject replay = env.manager.design("app", session.getString("sessionId"), command, env.base.user);
            Assertions.assertEquals(completed.getJSONObject("operation").getString("operationId"), replay.getJSONObject("operation").getString("operationId"));
            Assertions.assertArrayEquals(storedDrafts, env.draftState());
            Assertions.assertArrayEquals(ProjectArchiveSupport.canonicalBytes(snapshot), ProjectArchiveSupport.canonicalBytes(env.base.workspace.getSnapshot("app")));
            Assertions.assertEquals(1, env.count("F_APPLICATION_VERSION_OPERATION")); env.base.assertCounters(5, 7);
            Mockito.verify(env.guard, Mockito.times(1)).previewImport(Mockito.argThat(value -> imported.getDocId().equals(value.getDocId())), Mockito.anyString(), Mockito.eq("author"), Mockito.eq(true));
            Assertions.assertEquals(2, env.count("F_APPLICATION_IMPORT_MAPPING"));
            Assertions.assertTrue(completed.getJSONObject("operation").getJSONObject("result").toJSONString().length() < 2048);
        }
    }

    @Test
    void occupyingTheFrozenNameThroughAnOrdinaryWorkspaceWriteRejectsThePlanWithoutDraftResidue() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.seedExistingDesign(); JSONObject session = env.create("occupied-after-plan"), plan = env.plan(session);
            String frozenName = plan.getJSONArray("designDocuments").getJSONObject(0).getString("docName");
            ApplicationDocument competing = new ApplicationDocument(); competing.setApplicationId("app"); competing.setDocId("competing-document");
            competing.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); competing.setDocName(frozenName);
            competing.setDocContent(JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified", "resources", new JSONArray(),
                    "tables", new JSONArray(), "graph", JSONObject.of("tables", new JSONArray(), "tableIds", new JSONArray(), "relations", new JSONArray(), "groups", new JSONArray())).toJSONString());
            env.addDocument(competing); byte[] draftsBefore = env.draftState();
            Assertions.assertThrows(ObjectException.class, () -> env.manager.design("app", session.getString("sessionId"), env.write(plan, "stale-plan"), env.base.user));
            Assertions.assertArrayEquals(draftsBefore, env.draftState()); Assertions.assertEquals(1, env.count("F_TABLE_STRUCT"));
            Assertions.assertNull(env.documents.getDocumentById(plan.getJSONArray("designDocuments").getJSONObject(0).getString("docId")));
            Assertions.assertEquals(frozenName, env.sessions.getObjectById(session.getString("sessionId")).getPlanJson().getJSONObject("design").getJSONArray("documents").getJSONObject(0).getString("docName"));
            Assertions.assertEquals(0, env.count("F_APPLICATION_VERSION_OPERATION")); env.base.assertCounters(5, 7);
        }
    }

    @Test
    void sameNameSharedDraftIsOverwrittenInPlaceAndWaitingSessionCanReplanWithoutPublishingMetadata() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.seedExistingDesign();
            JSONObject stale = table("old-source", "IMPORTED_A"); stale.getJSONArray("columns").getJSONObject(0).put("columnName", "OLD_COLUMN");
            TableStruct existing = ProjectMetadataDraftProjection.draft(stale, "target-db", "existing-shared-draft", "old-source"); existing.setPublishStatus("P");
            env.base.transaction.executeWithoutResult(status -> env.drafts.saveNewObject(existing));
            JSONObject source = env.create("overwrite-shared-draft"), plan = env.plan(source);
            JSONObject selected = plan.getJSONArray("designs").stream().map(value -> (JSONObject) value).filter(value -> "IMPORTED_A".equals(value.getString("tableName"))).findFirst().orElseThrow();
            Assertions.assertEquals("existing-shared-draft", selected.getString("targetDraftId"));
            JSONObject written = env.manager.design("app", source.getString("sessionId"), env.write(plan, "overwrite-first"), env.base.user);
            Assertions.assertEquals("SUCCEEDED", written.getJSONObject("operation").getString("state"));
            TableStruct actual = env.drafts.getObjectById("existing-shared-draft");
            Assertions.assertEquals("W", actual.getPublishStatus()); Assertions.assertEquals("IMPORTED_A", actual.getSourceId());
            Assertions.assertEquals("ID", actual.getMetadataJson().getJSONArray("columns").getJSONObject(0).getString("columnName"));
            Assertions.assertEquals(4, env.count("F_TABLE_STRUCT")); Assertions.assertEquals(0, env.count("F_META_TABLE"));
            JSONObject replanned = env.plan(written);
            Assertions.assertTrue(replanned.getBooleanValue("canExecute"));
            Assertions.assertEquals(plan.getJSONArray("designDocuments").getJSONObject(0).getString("docId"), replanned.getJSONArray("designDocuments").getJSONObject(0).getString("docId"));
            Assertions.assertEquals("existing-shared-draft", replanned.getJSONArray("designs").stream().map(value -> (JSONObject) value).filter(value -> "IMPORTED_A".equals(value.getString("tableName"))).findFirst().orElseThrow().getString("targetDraftId"));
            Assertions.assertEquals("WAITING_PUBLICATION", env.sessions.getObjectById(source.getString("sessionId")).getSessionState());
            Assertions.assertEquals(1, env.count("F_APPLICATION_VERSION_OPERATION")); Assertions.assertEquals(0, env.count("F_META_TABLE"));
        }
    }

    @Test
    void aDifferentActiveFileWithTheSameNameIsAnActionablePreviewErrorAndNeverGetsOverwritten() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.seedExistingDesign(); ApplicationDocument competing = env.documents.getDocumentById("existing-design");
            competing.setDocName("Source ER");
            env.base.transaction.executeWithoutResult(status -> env.base.gate.execute("app", "7", env.base.user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> env.base.workspace.commitArtifact("app", WorkspaceSyncOperation.document("update", competing, null), env.base.user)));
            JSONObject created = env.create("name-conflict"), plan = env.plan(created);
            Assertions.assertFalse(plan.getBooleanValue("canExecute"));
            JSONObject diagnostic = plan.getJSONArray("diagnostics").getJSONObject(0);
            Assertions.assertEquals("import.session.file_name_conflict", diagnostic.getString("code"));
            Assertions.assertEquals("Source ER", diagnostic.getString("fileName")); Assertions.assertTrue(diagnostic.getJSONArray("resolutionActions").contains("change-target-directory"));
            Assertions.assertEquals(1, env.count("F_TABLE_STRUCT")); Assertions.assertEquals(0, env.count("F_APPLICATION_VERSION_OPERATION"));
        }
    }

    @Test
    void aRecycledMappedErIsRestoredAndReplacedAtItsOriginalFileIdentityWithoutChoosingAnotherDocument() throws Exception {
        Environment env = new Environment(storage);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.seedExistingDesign(); JSONObject first = env.create("first-file-identity"), firstPlan = env.plan(first);
            JSONObject firstReceipt = env.manager.design("app", first.getString("sessionId"), env.write(firstPlan, "first-file-write"), env.base.user);
            Assertions.assertEquals("SUCCEEDED", firstReceipt.getJSONObject("operation").getString("state"));
            String mappedId = firstPlan.getJSONArray("designDocuments").getJSONObject(0).getString("docId");
            ApplicationDocument mapped = env.documents.getDocumentById(mappedId);
            env.base.transaction.executeWithoutResult(status -> env.base.gate.execute("app", "7", env.base.user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> env.base.workspace.commitArtifact("app", WorkspaceSyncOperation.document("delete", mapped, null), env.base.user)));
            Assertions.assertTrue(env.documents.getDocumentById(mappedId).isDeleted());
            Assertions.assertTrue(env.base.workspace.getSnapshot("app").getJSONObject("fileTree").getJSONArray("tombstones").stream().anyMatch(value -> mappedId.equals(((JSONObject) value).getString("remoteId"))));
            JSONObject next = env.create("reimport-same-file"), plan = env.plan(next);
            JSONObject planned = plan.getJSONArray("designDocuments").getJSONObject(0);
            Assertions.assertTrue(plan.getBooleanValue("canExecute")); Assertions.assertTrue(planned.getBooleanValue("restoring")); Assertions.assertEquals(mappedId, planned.getString("docId"));
            JSONObject restored = env.manager.design("app", next.getString("sessionId"), env.write(plan, "restore-file-write"), env.base.user);
            Assertions.assertEquals("SUCCEEDED", restored.getJSONObject("operation").getString("state"));
            Assertions.assertFalse(env.documents.getDocumentById(mappedId).isDeleted()); Assertions.assertEquals(mappedId, env.node(mappedId).getString("remoteId"));
            Assertions.assertFalse(env.base.workspace.getSnapshot("app").getJSONObject("fileTree").getJSONArray("tombstones").stream().anyMatch(value -> mappedId.equals(((JSONObject) value).getString("remoteId"))));
            Assertions.assertEquals(2, env.count("F_APPLICATION_IMPORT_MAPPING")); Assertions.assertEquals(4, env.count("F_TABLE_STRUCT")); Assertions.assertEquals(0, env.count("F_META_TABLE"));
            Assertions.assertFalse(env.documents.getDocumentById("existing-design").isDeleted());
        }
    }

    private static final class Environment {
        final ProjectWriteGateManagerH2Test.Environment base = new ProjectWriteGateManagerH2Test.Environment();
        final ApplicationImportSessionDao sessions = new ApplicationImportSessionDao();
        final ApplicationVersionOperationDao journal = new ApplicationVersionOperationDao();
        final ApplicationDocumentDao documents = new ApplicationDocumentDao();
        final DataServiceDao services = new DataServiceDao();
        final TableStructDao drafts = new TableStructDao();
        final ProjectImportSessionManagerImpl manager = new ProjectImportSessionManagerImpl();
        final TableDesignDocumentWriteGuard guard = Mockito.spy(new TableDesignDocumentWriteGuard());

        Environment(Path storage) throws Exception {
            for (Class<?> type : List.of(ApplicationImportSession.class, ApplicationVersionOperation.class, ApplicationResources.class,
                    DataService.class, TableStruct.class, MetaTable.class, MetaColumn.class, MetaRelation.class, ModuleInfo.class, ApplicationImportMapping.class)) schema(base.jdbc, type);
            base.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
            base.jdbc.execute("create unique index UK_DESIGN_IMPORT_KEY on F_APPLICATION_VERSION_OPERATION(TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY)");
            var data = base.applications.getDataSource();
            sessions.setDataSource(data); journal.setDataSource(data); documents.setDataSource(data); services.setDataSource(data); drafts.setDataSource(data);
            base.jdbc.update("insert into F_DATA_SERVICE(SERVICE_ID,SERVICE_NAME,SERVICE_TYPE,TOP_UNIT,SERVICE_URL) values('target-db','Design Database','D','tenant','jdbc:h2:mem:not-opened')");
            base.jdbc.update("insert into F_APPLICATION_RESOURCES(APPLICATION_ID,RESOURCE_ID,RESOURCE_TYPE,TOP_UNIT) values('app','target-db','1','tenant')");
            ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("app"); binding.setResourceId("target-db"); binding.setResourceType("1"); binding.setTopUnit("tenant");
            ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
            Mockito.when(permissions.listApplicationResources("app", "1", null)).thenReturn(List.of(binding));
            MetaDataManager metadata = Mockito.mock(MetaDataManager.class);
            Mockito.when(metadata.getDatabaseInfo("target-db")).thenAnswer(call -> services.getObjectById("target-db"));
            ProjectResourceWriteManager resources = new ProjectResourceWriteManager();
            wire(resources, "applications", base.applications); wire(resources, "services", services); wire(resources, "resourcePermissions", permissions);
            wire(resources, "gate", base.gate); wire(resources, "cache", Mockito.mock(MetaDataCache.class));
            TableStructManagerImpl draftReads = new TableStructManagerImpl(); wire(draftReads, "tableStructDao", drafts);
            ApplicationManager applicationReads = Mockito.mock(ApplicationManager.class);
            Mockito.when(applicationReads.getApplicationInfoById("app")).thenAnswer(call -> base.applications.getObjectById("app"));
            ProjectWriteTargetResolver scopes = new ProjectWriteTargetResolver(); wire(scopes, "applicationInfoDao", base.applications);
            wire(guard, "documents", documents); wire(guard, "resources", permissions); wire(guard, "applications", applicationReads);
            wire(guard, "scopes", scopes); wire(guard, "drafts", draftReads); wire(guard, "metadata", metadata);
            Object workspace = AopTestUtils.getTargetObject(base.workspace);
            Object documentService = ReflectionTestUtils.getField(workspace, "applicationDocumentManager");
            Object documentManager = AopTestUtils.getTargetObject(documentService);
            wire(documentManager, "projectWriteGate", base.gate);
            StaticListableBeanFactory guards = new StaticListableBeanFactory(); guards.addBean("tableDesignGuard", guard);
            wire(documentManager, "writeGuards", guards.getBeanProvider(ApplicationDocumentWriteGuard.class)); wire(documentManager, "projectWriteTargetResolver", scopes); wire(documentManager, "tableDesignWriteGuard", guard);
            ApplicationVersionOperationManagerImpl operationManager = new ApplicationVersionOperationManagerImpl();
            wire(operationManager, "applicationInfoDao", base.applications); wire(operationManager, "operationDao", journal);
            ProxyFactory proxy = new ProxyFactory(operationManager); proxy.setInterfaces(ApplicationVersionOperationManager.class);
            proxy.addAdvice(new TransactionInterceptor(base.transactions, new AnnotationTransactionAttributeSource()));
            ApplicationProperties properties = new ApplicationProperties(); ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig(); config.setRepoDir(storage.toString()); properties.setApp(config);
            ProjectExchangeManager exchange = Mockito.mock(ProjectExchangeManager.class);
            ProjectArchivePackage source = source();
            Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenReturn(source);
            ModuleInfoDao modules = new ModuleInfoDao(); modules.setDataSource(data);
            ApplicationImportMappingDao mappingDao = new ApplicationImportMappingDao(); mappingDao.setDataSource(data);
            ProjectImportMappingManagerImpl mappings = new ProjectImportMappingManagerImpl(); wire(mappings, "applicationInfoDao", base.applications); wire(mappings, "mappingDao", mappingDao);
            ProjectImportNativeTargetLoader targets = new ProjectImportNativeTargetLoader(); wire(targets, "applications", base.applications); wire(targets, "modules", modules); wire(targets, "documents", documents);
            ProjectImportIdentityResolver identities = new ProjectImportIdentityResolver(); wire(identities, "modules", modules); wire(identities, "targets", targets);
            ProjectImportDraftWriter writer = new ProjectImportDraftWriter(); wire(writer, "gate", base.gate); wire(writer, "modules", modules); wire(writer, "documents", documentService);
            ProjectImportErPreparationManager er = new ProjectImportErPreparationManager(); wire(er, "identities", identities); wire(er, "targets", targets); wire(er, "mappings", mappings);
            wire(er, "writer", writer); wire(er, "workspace", base.workspace); wire(er, "gate", base.gate);
            wire(manager, "sessions", sessions); wire(manager, "operationDao", journal); wire(manager, "applications", base.applications);
            wire(manager, "documents", documents); wire(manager, "modules", modules); wire(manager, "services", services); wire(manager, "drafts", drafts);
            wire(manager, "resourcePermissions", permissions); wire(manager, "resourceWrites", resources); wire(manager, "gate", base.gate); wire(manager, "workspace", base.workspace);
            wire(manager, "metadata", metadata); wire(manager, "exchange", exchange); wire(manager, "snapshots", new ProjectSnapshotManagerImpl());
            wire(manager, "artifacts", new ProjectVersionArtifactManagerImpl(properties)); wire(manager, "operations", proxy.getProxy()); wire(manager, "transactions", base.transactions);
            wire(manager, "erPreparation", er); wire(manager, "nativeTargets", targets);
        }

        void seedExistingDesign() {
            TableStruct unrelated = ProjectMetadataDraftProjection.draft(table("unrelated-source", "UNRELATED"), "target-db", "unrelated-draft", "unrelated-source");
            base.transaction.executeWithoutResult(status -> drafts.saveNewObject(unrelated));
            ApplicationDocument doc = new ApplicationDocument(); doc.setApplicationId("app"); doc.setDocId("existing-design"); doc.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); doc.setDocName("Design Database");
            JSONObject layout = JSONObject.of("id", "unrelated-draft", "position", JSONObject.of("x", 120, "y", 240), "extension", "preserve-layout");
            doc.setDocContent(JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified",
                    "resources", JSONArray.of(JSONObject.of("resourceId", "target-db")), "tables", JSONArray.of(ProjectMetadataDraftProjection.designTable(unrelated)),
                    "graph", JSONObject.of("tables", JSONArray.of(layout), "tableIds", JSONArray.of("unrelated-draft"), "relations", new JSONArray(), "groups", new JSONArray())).toJSONString());
            addDocument(doc); base.assertCounters(4, 7);
        }

        void addDocument(ApplicationDocument doc) {
            base.transaction.executeWithoutResult(status -> base.gate.execute("app", "7", base.user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> base.workspace.commitArtifact("app", WorkspaceSyncOperation.document("create", doc, null), base.user)));
        }

        JSONObject create(String key) throws Exception { return manager.create("app", JSONObject.of("uploadId", "source", "selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()), "targetDirectoryId", null, "idempotencyKey", key), base.user); }
        JSONObject plan(JSONObject session) throws Exception { return manager.designPlan("app", session.getString("sessionId"), JSONObject.of("databaseMappings", JSONArray.of(JSONObject.of("sourceServiceId", "source-db", "targetServiceId", "target-db")), "tableChoices", new JSONArray(), "expectedSessionRevision", session.getString("sessionRevision"), "expectedRevision", base.applications.getObjectById("app").getProjectRevision().toString(), "expectedGeneration", "7"), base.user); }
        JSONObject write(JSONObject plan, String key) { return JSONObject.of("planId", plan.getString("planId"), "fingerprint", plan.getString("fingerprint"), "expectedRevision", plan.getString("expectedRevision"), "expectedGeneration", plan.getString("expectedGeneration"), "idempotencyKey", key); }
        int count(String table) { return base.jdbc.queryForObject("select count(*) from " + table, Integer.class); }
        byte[] draftState() { return ProjectArchiveSupport.canonicalBytes(drafts.listObjectsBySql("select * from F_TABLE_STRUCT order by TABLE_ID", new Object[]{}).stream().map(value -> JSONObject.of("tableId", value.getTableId(), "fingerprint", value.getDraftFingerprint(), "lastUpdateTime", value.getLastUpdateTime())).toList()); }
        JSONObject node(String id) { return base.workspace.getSnapshot("app").getJSONObject("fileTree").getJSONArray("nodes").stream().map(value -> (JSONObject) value).filter(value -> id.equals(value.getString("remoteId"))).findFirst().orElseThrow(); }
    }

    private static ProjectArchivePackage source() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("source"); app.setTopUnit("tenant"); app.setProjectIdentity("S".repeat(22)); app.setProjectRevision(1L);
        List<SnapshotDefinition> definitions = new ArrayList<>();
        definitions.add(new SnapshotDefinition("application", JSONObject.of("applicationId", "source"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "source", "topUnit", "tenant", "appName", "Source")));
        definitions.add(new SnapshotDefinition("service", JSONObject.of("serviceId", "source-db"), "CURRENT", null, null, "TENANT", JSONObject.of("serviceId", "source-db", "serviceName", "Source database", "serviceType", "D", "topUnit", "tenant")));
        for (String name : List.of("IMPORTED_A", "IMPORTED_B", "IMPORTED_C")) definitions.add(new SnapshotDefinition("table", JSONObject.of("tableId", name), "FORMAL_BASELINE", null, null, "PROJECT", table(name, name)));
        JSONArray members = new JSONArray(), positions = new JSONArray(), ids = new JSONArray();
        for (String name : List.of("IMPORTED_A", "IMPORTED_B", "IMPORTED_C")) {
            members.add(JSONObject.of("id", name, "resourceId", "source-db", "tableName", name,
                    "sources", JSONObject.of("metadata", JSONObject.of("id", name))));
            positions.add(JSONObject.of("id", name, "position", JSONObject.of("x", 120, "y", 240))); ids.add(name);
        }
        JSONObject content = JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified", "extension", "source-extension",
                "resources", JSONArray.of(JSONObject.of("resourceId", "source-db")), "tables", members,
                "graph", JSONObject.of("tables", positions, "tableIds", ids, "relations", new JSONArray(), "groups", new JSONArray()));
        definitions.add(new SnapshotDefinition("document", JSONObject.of("docId", "source-er"), "CURRENT", null, "tableDesign", "PROJECT",
                JSONObject.of("applicationId", "source", "docId", "source-er", "docName", "Source ER", "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN, "docContent", content.toJSONString())));
        JSONObject node = JSONObject.of("id", "source-er-node", "type", "file", "docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN,
                "remoteId", "source-er", "name", "Source ER", "createdAt", 1L, "updatedAt", 1L);
        return new ProjectSnapshotManagerImpl().assemble(new LoadedProject(app, JSONObject.of("nodes", JSONArray.of(node), "tombstones", new JSONArray()), definitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "author");
    }

    private static JSONObject table(String id, String name) { return JSONObject.of("tableId", id, "serviceId", "source-db", "tableName", name, "tableType", "T", "columns", JSONArray.of(JSONObject.of("tableId", id, "columnName", "ID", "columnType", "INTEGER", "fieldType", "Integer", "columnLength", 10, "scale", 0, "primaryKey", true, "mandatory", true))); }
    private static void wire(Object target, String field, Object value) { ReflectionTestUtils.setField(target, field, value); }
    private static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sql = field.getType() == JSONObject.class ? "clob" : field.getType() == Date.class ? "timestamp" : field.getType() == Long.class ? "bigint"
                    : field.getType() == Integer.class ? "int" : field.getType() == Boolean.class ? "boolean" : "varchar(2000)";
            columns.add(column.name() + " " + sql); if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        if (!keys.isEmpty()) columns.add("primary key(" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + "(" + String.join(",", columns) + ")");
    }
}
