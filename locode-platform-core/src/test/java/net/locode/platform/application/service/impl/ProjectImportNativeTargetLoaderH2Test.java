package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.workflow.dao.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** 原生H2平台表：真实typed键、归属、版本、回收和最终映射摘要，不使用来源快照冒充目标。 */
class ProjectImportNativeTargetLoaderH2Test {
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private ProjectImportNativeTargetLoader loader;
    private ApplicationInfo app;

    @Test void workspaceNodeDigestIgnoresOnlyRebuiltControlsAndRetainsStructure() {
        for (String kind : List.of("directory", "file-node")) {
            TypedKey key = TypedKey.of(kind, JSONObject.of("id", "node-key"));
            JSONObject first = JSONObject.of("id", "node-key", "name", "申请", "parentId", "folder", "remoteId", "api-key", "docType", "api", "createdAt", 1, "updatedAt", 1, "nodeRevision", "2", "contentRevision", "3", "dirty", false);
            JSONObject second = JSONObject.parseObject(first.toJSONString()); second.put("createdAt", 8); second.put("updatedAt", 9); second.put("nodeRevision", "50"); second.put("contentRevision", "51"); second.put("dirty", true); second.put("outbox", JSONObject.of("pending", true));
            String digest = ProjectImportNativeTargetLoader.portableDigest(kind, List.of(new ProjectImportDefinition(key, "CURRENT", null, "PROJECT", null, first.toJSONString())));
            Assertions.assertEquals(digest, ProjectImportNativeTargetLoader.portableDigest(kind, List.of(new ProjectImportDefinition(key, "CURRENT", null, "PROJECT", null, second.toJSONString()))));
            second.put("parentId", "other-folder");
            Assertions.assertNotEquals(digest, ProjectImportNativeTargetLoader.portableDigest(kind, List.of(new ProjectImportDefinition(key, "CURRENT", null, "PROJECT", null, second.toJSONString()))));
        }
    }

    @BeforeEach void setup() {
        database = new SingleConnectionDataSource("jdbc:h2:mem:typed_target_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(database); loader = new ProjectImportNativeTargetLoader();
        inject("applications", new ApplicationInfoDao()); inject("modules", new ModuleInfoDao());
        inject("pageDrafts", new PageDraftDao()); inject("pages", new PageDefineDao()); inject("apiDrafts", new OptApiDraftDao()); inject("apis", new OptApiInfoDao());
        inject("flows", new FlowInfoDao()); inject("nodes", new NodeInfoDao()); inject("transitions", new FlowTransitionDao());
        inject("documents", new ApplicationDocumentDao()); inject("roles", new RoleInfoDao()); inject("powers", new RolePowerDao()); inject("scopes", new OptDataScopeDao());
        inject("flowRoles", new FlowRoleDefineDao()); inject("flowOrganizes", new FlowOrganizeDefineDao()); inject("flowStages", new FlowStageDefineDao()); inject("flowVariables", new FlowVariableDefineDao());
        inject("messages", new I18nMessageDao()); inject("tableDrafts", new TableStructDao()); inject("tables", new MetaTableDao()); inject("columns", new MetaColumnDao()); inject("relations", new MetaRelationDao());
        inject("ontologies", new OntologyDefineDao()); inject("ontologyDependencies", new OntologyDependencyDao()); inject("resources", new ApplicationResourcesDao()); create(DataService.class);
        ProjectImportOntologyDrafts ontologyDrafts = new ProjectImportOntologyDrafts();
        ReflectionTestUtils.setField(ontologyDrafts, "documents", ReflectionTestUtils.getField(loader, "documents"));
        ReflectionTestUtils.setField(loader, "ontologyDrafts", ontologyDrafts);
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY) values('B','tenant','T',?)", "B".repeat(22));
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE) values('m','B','O'),('foreign','C','O'),('B_common','B','C')");
        app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); app.setProjectIdentity("B".repeat(22));
    }
    @AfterEach void close() { if (database != null) database.destroy(); }

    @Test void newlyImportedPageWithoutTopLevelModuleHasActualProjectMappingProof() {
        PageDraftDao pageDrafts = new PageDraftDao(); pageDrafts.setDataSource(database);
        var pages = new net.locode.platform.page.service.impl.PageDefineManagerImpl();
        ReflectionTestUtils.setField(pages, "pageDraftDao", pageDrafts);
        PageDraft draft = new PageDraft(); draft.setPageId("imported-page"); draft.setApplicationId("B"); draft.setTopUnit("tenant");
        draft.setModuleId(null); draft.setDeleted(false);
        JSONObject content = JSONObject.of("moduleId", "m", "nullable", null, "body", JSONObject.of("label", "source-module remains text"));
        draft.setPageDefinition(content); pages.createPageDraft(draft);
        TypedKey page = key("page", "pageId", "imported-page");
        var nativeTarget = loader.loadNativeTargets(app, List.of(page)).get(page);
        Assertions.assertTrue(nativeTarget.authorized()); Assertions.assertTrue(nativeTarget.existing());
        JSONObject actual = nativeTarget.definitions().get(0).body();
        Assertions.assertNull(actual.get("moduleId"));
        JSONObject actualContent = actual.getJSONObject("pageDefinition");
        Assertions.assertEquals(content, actualContent);
        Assertions.assertTrue(actualContent.containsKey("nullable")); Assertions.assertNull(actualContent.get("nullable"));
        Assertions.assertEquals("m", actualContent.getString("moduleId"));
        Assertions.assertEquals("source-module remains text", actualContent.getJSONObject("body").getString("label"));
        var mappingProof = loader.loadTargets(app, List.of(page.projectMappingKey()), false).get(page.projectMappingKey());
        Assertions.assertNotNull(mappingProof); Assertions.assertFalse(mappingProof.deleted());
        Assertions.assertEquals(nativeTarget.contentDigest(), mappingProof.contentDigest());
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_PAGE_DEFINE", Integer.class));
        jdbc.update("update F_PAGE_DRAFT set APPLICATION_ID='C' where PAGE_ID='imported-page'");
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(page)).get(page).authorized());
        Assertions.assertFalse(loader.loadTargets(app, List.of(page.projectMappingKey()), false).get(page.projectMappingKey()).authorized());
        jdbc.update("update F_PAGE_DRAFT set APPLICATION_ID='B',TOP_UNIT='foreign' where PAGE_ID='imported-page'");
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(page)).get(page).authorized());
        Assertions.assertFalse(loader.loadTargets(app, List.of(page.projectMappingKey()), false).get(page.projectMappingKey()).authorized());
    }

    @Test void twoSourceTablesCanRecordActualFormalMetadataAliasesButDraftOnlyTargetsStayIndependent() {
        jdbc.update("insert into F_DATA_SERVICE(SERVICE_ID,TOP_UNIT,SERVICE_TYPE) values('shared-db','tenant','D')");
        jdbc.update("insert into F_APPLICATION_RESOURCES(APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values('B','tenant','shared-db','1','W')");
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values('actual-metadata','shared-db','SHARED_TABLE','T')");
        jdbc.update("insert into F_TABLE_STRUCT(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE,PUBLISH_STATUS,COLUMN_FIELD_JSON) values('draft-only','shared-db','DRAFT_ONLY','T','N','{}')");
        TypedKey target = key("table", "tableId", "actual-metadata"), draft = key("table", "tableId", "draft-only");
        var actual = loader.loadNativeTargets(app, List.of(target, draft));
        Assertions.assertTrue(actual.get(target).authorized()); Assertions.assertEquals("W", actual.get(target).allowedAccess());
        Assertions.assertTrue(actual.get(target).multipleSourceBindingsAllowed()); Assertions.assertFalse(actual.get(draft).multipleSourceBindingsAllowed());
        create(net.locode.platform.application.po.ApplicationImportMapping.class);
        jdbc.execute("create unique index uk_import_source on F_APPLICATION_IMPORT_MAPPING(TARGET_TOP_UNIT,TARGET_APPLICATION_ID,SOURCE_PROJECT_IDENTITY,OBJECT_KIND,PORTABLE_KEY)");
        var dao = new net.locode.platform.application.dao.ApplicationImportMappingDao(); dao.setDataSource(database);
        var applications = new ApplicationInfoDao(); applications.setDataSource(database);
        var manager = new ProjectImportMappingManagerImpl(); ReflectionTestUtils.setField(manager, "applicationInfoDao", applications); ReflectionTestUtils.setField(manager, "mappingDao", dao);
        var first = key("table", "tableId", "first-source").projectMappingKey(); var second = key("table", "tableId", "second-source").projectMappingKey();
        String digest = actual.get(target).contentDigest();
        var writes = List.of(new net.locode.platform.application.service.ProjectImportMappingManager.MappingWrite(first, target.projectMappingKey(), "BOUND", "a".repeat(64), digest, null, true, null),
                new net.locode.platform.application.service.ProjectImportMappingManager.MappingWrite(second, target.projectMappingKey(), "BOUND", "b".repeat(64), digest, null, true, null));
        var transaction = new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.datasource.DataSourceTransactionManager(database));
        transaction.executeWithoutResult(status -> manager.recordMappings("B", app.getProjectIdentity(), "S".repeat(22), "O".repeat(22), writes, loader));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING where TARGET_ID='actual-metadata' and MAPPING_MODE='BOUND'", Integer.class));
        Assertions.assertEquals(2, manager.resolveMappings("B", app.getProjectIdentity(), "S".repeat(22), List.of(first, second), loader).size());
        jdbc.update("delete from F_APPLICATION_RESOURCES where RESOURCE_ID='shared-db'");
        Assertions.assertThrows(ObjectException.class, () -> transaction.executeWithoutResult(status -> manager.recordMappings("B", app.getProjectIdentity(), "S".repeat(22), "N".repeat(22), writes, loader)));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_APPLICATION_IMPORT_MAPPING", Integer.class));
    }

    @Test void pageNativeDefinitionsKeepNestedNullsAndDigestDistinguishesMissingMembers() {
        String desktop = "{\"body\":{},\"nullable\":null}";
        String mobile = "{\"body\":[],\"nullable\":null}";
        String structure = "{\"state\":{},\"nullable\":null}";
        jdbc.update("insert into F_PAGE_DRAFT(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,PAGE_DEFINITION,APP_PAGE_DEFINITION,DATA_STRUCTURE,IS_DELETED) values('nullable-page','B','tenant','m',?,?,?,false)", desktop, mobile, structure);
        TypedKey page = key("page", "pageId", "nullable-page");
        var first = loader.loadNativeTargets(app, List.of(page)).get(page);
        JSONObject body = first.definitions().get(0).body();
        for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure"))
            Assertions.assertTrue(body.getJSONObject(field).containsKey("nullable"), field);
        ProjectImportDefinition source = ProjectImportDefinition.of("page", page.key(), "DRAFT", "0", "PROJECT", null, body);
        Assertions.assertTrue(source.body().getJSONObject("pageDefinition").containsKey("nullable"));
        Assertions.assertEquals(first.contentDigest(), ProjectImportNativeTargetLoader.portableDigest("page", List.of(source)));
        ConvertedDefinition converted = new ConvertedDefinition(page, page, "DRAFT", "0", "DRAFT_ONLY", PageDraft.class.getName(),
                JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertEquals(first.contentDigest(), ProjectImportDraftWriter.expectedDraftDigest(converted));
        for (String column : List.of("PAGE_DEFINITION", "APP_PAGE_DEFINITION", "DATA_STRUCTURE")) {
            String original = jdbc.queryForObject("select " + column + " from F_PAGE_DRAFT where PAGE_ID='nullable-page'", String.class);
            JSONObject missing = JSON.parseObject(original); missing.remove("nullable");
            jdbc.update("update F_PAGE_DRAFT set " + column + "=? where PAGE_ID='nullable-page'", missing.toJSONString());
            Assertions.assertNotEquals(first.contentDigest(), loader.loadNativeTargets(app, List.of(page)).get(page).contentDigest(), column);
            jdbc.update("update F_PAGE_DRAFT set " + column + "=? where PAGE_ID='nullable-page'", original);
        }
    }

    @Test void sourceIdentityLookupUsesExactTargetScopeAndGlobalPrimaryKeyCollation() {
        TypedKey source = key("module", "moduleId", "fresh-source");
        List<ProjectImportDefinition> incoming = List.of(ProjectImportDefinition.of("module", source.key(), "CURRENT", null, "PROJECT", null,
                JSONObject.of("moduleId", "fresh-source", "sourceId", "lineage")));
        var free = loader.sourceIdentityTarget(app, source, incoming, false);
        Assertions.assertFalse(free.evidence().originalIdOccupied()); Assertions.assertNull(free.target());
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE,SOURCE_ID) values('FRESH-SOURCE','C','O','different'),('foreign-lineage','C','O','lineage'),('local-lineage','B','O','lineage')");
        var occupied = loader.sourceIdentityTarget(app, source, incoming, false);
        Assertions.assertTrue(occupied.evidence().originalIdOccupied(), "The actual global PK collation catches a differently cased source ID in another project");
        Assertions.assertEquals(key("module", "moduleId", "local-lineage"), occupied.target());
        Assertions.assertEquals("lineage", loader.loadTargets(app, List.of(occupied.target().projectMappingKey()), false).values().iterator().next().actualSourceId());
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE,SOURCE_ID) values('second-local','B','O','lineage')");
        Assertions.assertThrows(ObjectException.class, () -> loader.sourceIdentityTarget(app, source, incoming, false));
    }

    @Test void sourceIdentityCanFindTheSameOwnedRecycledPageForDraftRestorationButExcludesWrongTenantRows() {
        TypedKey source = key("page", "pageId", "source-page");
        List<ProjectImportDefinition> incoming = List.of(ProjectImportDefinition.of("page", source.key(), "PUBLISHED", "receipt", "PROJECT", null,
                JSONObject.of("pageId", "source-page", "sourceId", "lineage-page")));
        jdbc.update("insert into F_PAGE_DEFINE(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,SOURCE_ID) values('wrong-tenant','B','other','m','lineage-page'),('formal-page','B','tenant','m','lineage-page')");
        var formal = loader.sourceIdentityTarget(app, source, incoming, false);
        Assertions.assertEquals(key("page", "pageId", "formal-page"), formal.target());
        jdbc.update("insert into F_PAGE_DRAFT(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,SOURCE_ID,IS_DELETED) values('formal-page','B','tenant','m','lineage-page',true)");
        Assertions.assertEquals(formal.target(), loader.sourceIdentityTarget(app, source, incoming, false).target());
        Assertions.assertTrue(loader.loadNativeTargets(app, List.of(formal.target())).get(formal.target()).deleted());
        jdbc.update("delete from F_PAGE_DRAFT"); jdbc.update("delete from F_PAGE_DEFINE where PAGE_ID='formal-page'");
        Assertions.assertNull(loader.sourceIdentityTarget(app, source, incoming, false).target());
    }

    @Test void sourceIdentityRejectsCollationAliasesAndKeepsSharedTablesBindingOnly() {
        jdbc.execute("alter table F_MODULE_INFO alter column SOURCE_ID varchar_ignorecase(1024)");
        jdbc.update("update F_MODULE_INFO set SOURCE_ID='LINEAGE' where MODULE_ID='m'");
        TypedKey source = key("module", "moduleId", "incoming");
        var module = ProjectImportDefinition.of("module", source.key(), "CURRENT", null, "PROJECT", null, JSONObject.of("moduleId", "incoming", "sourceId", "lineage"));
        Assertions.assertThrows(ObjectException.class, () -> loader.sourceIdentityTarget(app, source, List.of(module), false));
        TypedKey table = key("table", "tableId", "incoming-table");
        var formal = ProjectImportDefinition.of("table", table.key(), "FORMAL_BASELINE", null, "PROJECT", null, JSONObject.of("tableId", "incoming-table"));
        Assertions.assertNull(loader.sourceIdentityTarget(app, table, List.of(formal), false));
        jdbc.update("insert into F_TABLE_STRUCT(TABLE_ID,SOURCE_ID) values('other-draft','table-lineage')");
        var draft = ProjectImportDefinition.of("table", table.key(), "DRAFT", "0", "PROJECT", null, JSONObject.of("tableId", "incoming-table", "sourceId", "table-lineage"));
        var proof = loader.sourceIdentityTarget(app, table, List.of(draft), false);
        Assertions.assertNull(proof.target()); Assertions.assertFalse(proof.evidence().matchedExisting());
    }

    @Test void sameScalarKeysStayTypedAndNativeFlowVersionsKeepTheirOwnRelations() {
        jdbc.update("insert into F_PAGE_DRAFT(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,PAGE_DEFINITION) values('same','B','tenant','m','{\"draft\":true}')");
        java.sql.Timestamp publishTime = java.sql.Timestamp.valueOf("2026-10-02 17:49:23.735309");
        jdbc.update("insert into F_PAGE_DEFINE(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,PAGE_DEFINITION,PUBLISH_TIME) values('same','B','tenant','m','{\"formal\":true}',?)", publishTime);
        jdbc.update("insert into F_OPT_API_DRAFT(OPT_API_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,DATA_OPT_DESC_JSON) values('same','B','tenant','m','{\"nodes\":[]}')");
        jdbc.update("insert into F_OPT_API_INFO(OPT_API_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,DATA_OPT_DESC_JSON,PUBLISH_TIME) values('same','B','tenant','m','{\"nodes\":[{\"type\":\"start\"}]}',?)", publishTime);
        jdbc.update("insert into F_FLOW_DEFINE(FLOW_CODE,FLOW_VERSION,APPLICATION_ID,TOP_UNIT,MODULE_ID,FLOW_STATE,FIRST_NODE_ID,FLOW_JSON_DESC) values('same',0,'B','tenant','m','D',null,'{}'),('same',2,'B','tenant','m','B','native-first','{}')");
        jdbc.update("insert into F_FLOW_NODE_INFO(NODE_ID,FLOW_CODE,FLOW_VERSION,NODE_CODE,NODE_TYPE) values('native-first','same',2,'review','C')");
        jdbc.update("insert into F_FLOW_TRANSITION(TRANS_ID,FLOW_CODE,FLOW_VERSION,START_NODE_ID,END_NODE_ID) values('native-edge','same',2,'native-first','native-first')");
        TypedKey page = key("page", "pageId", "same"), api = key("api", "optApiId", "same"), flow = key("flow", "flowCode", "same");
        var result = loader.loadNativeTargets(app, List.of(page, api, flow)); Assertions.assertEquals(3, result.size());
        Assertions.assertTrue(result.get(page).authorized()); Assertions.assertTrue(result.get(api).authorized()); Assertions.assertTrue(result.get(flow).authorized());
        Assertions.assertEquals(2, result.get(page).definitions().size()); Assertions.assertEquals(2, result.get(flow).definitions().size());
        long nativePageMillis = jdbc.queryForObject("select PUBLISH_TIME from F_PAGE_DEFINE where PAGE_ID='same'", java.sql.Timestamp.class).getTime();
        long nativeApiMillis = jdbc.queryForObject("select PUBLISH_TIME from F_OPT_API_INFO where OPT_API_ID='same'", java.sql.Timestamp.class).getTime();
        Assertions.assertEquals(publishTime.getTime(), nativePageMillis);
        Assertions.assertEquals(publishTime.getTime(), nativeApiMillis);
        var publishedPage = result.get(page).definitions().stream().filter(value -> "PUBLISHED".equals(value.state())).findFirst().orElseThrow();
        var publishedApi = result.get(api).definitions().stream().filter(value -> "PUBLISHED".equals(value.state())).findFirst().orElseThrow();
        Assertions.assertEquals(nativePageMillis, publishedPage.body().getLong("publishTime"));
        Assertions.assertTrue(publishedPage.version().matches("[0-9a-f]{64}"));
        Assertions.assertTrue(publishedApi.version().matches("[0-9a-f]{64}"));
        Assertions.assertEquals(nativeApiMillis, result.get(api).definitions().stream().filter(value -> "PUBLISHED".equals(value.state())).findFirst().orElseThrow().body().getLong("publishTime"));
        Assertions.assertEquals(Set.of("0", "2"), result.get(flow).definitions().stream()
                .map(ProjectImportDefinition::version).collect(java.util.stream.Collectors.toSet()));
        var formal = result.get(flow).definitions().stream().filter(value -> "2".equals(value.version())).findFirst().orElseThrow();
        Assertions.assertEquals("native-first", formal.body().getJSONArray("nodeList").getJSONObject(0).getString("nodeId"));
        Assertions.assertEquals("native-edge", formal.body().getJSONArray("transList").getJSONObject(0).getString("transId"));
        Assertions.assertEquals("DRAFT", ProjectImportNativeTargetLoader.currentDefinitions(result.get(flow).definitions()).get(0).state());
        String targetDigest = result.get(page).contentDigest();
        jdbc.update("update F_PAGE_DEFINE set PAGE_DEFINITION='{\"formal\":\"changed\"}' where PAGE_ID='same'");
        Assertions.assertNotEquals(targetDigest, loader.loadNativeTargets(app, List.of(page)).get(page).contentDigest(), "Changing the actual formal definition also invalidates the frozen proof while draft remains untouched");
        String sourceDigest = ProjectImportNativeTargetLoader.sourceDefinitionDigest(result.get(page).definitions());
        Assertions.assertEquals(sourceDigest, ProjectImportNativeTargetLoader.sourceDefinitionDigest(loader.loadNativeTargets(app, List.of(page)).get(page).definitions()), "Writer chooses the unchanged source draft; target proof still detects the formal drift");
        jdbc.update("update F_FLOW_DEFINE set IS_DELETED=true where FLOW_CODE='same' and FLOW_VERSION=0");
        Assertions.assertTrue(loader.loadNativeTargets(app, List.of(flow)).get(flow).deleted());
    }

    @Test void compositeFlowContextAndI18nUseFullNativeTupleAndLocalCodes() {
        jdbc.update("insert into F_FLOW_ROLE_DEFINE(MODULE_ID,ROLE_CODE,ROLE_NAME) values('m','reviewer','target'),('foreign','reviewer','foreign')");
        jdbc.update("insert into F_FLOW_STAGE_DEFINE(MODULE_ID,STAGE_CODE,STAGE_NAME) values('m','review','target')");
        jdbc.update("insert into F_FLOW_VARIABLE_DEFINE(MODULE_ID,VAR_NAME,VAR_TYPE) values('m','approved','B')");
        jdbc.update("insert into F_I18N_MESSAGES(APPLICATION_ID,MSG_KEY,MSG_VALUE) values('B','leave.title','目标'),('C','leave.title','其他')");
        TypedKey role = TypedKey.of("flow-role", JSONObject.of("moduleId", "m", "roleCode", "reviewer")), foreign = TypedKey.of("flow-role", JSONObject.of("moduleId", "foreign", "roleCode", "reviewer"));
        TypedKey stage = TypedKey.of("flow-stage", JSONObject.of("moduleId", "m", "stageCode", "review")), variable = TypedKey.of("flow-variable", JSONObject.of("moduleId", "m", "varName", "approved"));
        TypedKey message = TypedKey.of("i18n", JSONObject.of("applicationId", "B", "msgKey", "leave.title")), foreignMessage = TypedKey.of("i18n", JSONObject.of("applicationId", "C", "msgKey", "leave.title"));
        var result = loader.loadNativeTargets(app, List.of(role, foreign, stage, variable, message, foreignMessage));
        for (TypedKey key : List.of(role, stage, variable, message)) Assertions.assertTrue(result.get(key).authorized());
        Assertions.assertFalse(result.get(foreign).authorized()); Assertions.assertFalse(result.get(foreignMessage).authorized());
        Assertions.assertNotEquals(result.get(role).contentDigest(), result.get(foreign).contentDigest());
        Assertions.assertEquals("leave.title", result.get(message).definitions().get(0).body().getString("msgKey"));
    }

    @Test void repeatedActualMappingReadsShareDigestAndIgnoreAuditButDetectBodyChanges() {
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT,LAST_UPDATE_TIME) values('doc','B','m','requirement','first',CURRENT_TIMESTAMP)");
        ImportMappingObjectKey key = ImportMappingObjectKey.of("document", JSONObject.of("docId", "doc"));
        String first = loader.loadTargets(app, List.of(key), false).get(key).contentDigest();
        jdbc.update("update F_APPLICATION_DOCUMENT set LAST_UPDATE_TIME=DATEADD('DAY',1,CURRENT_TIMESTAMP),LAST_UPDATOR='other' where DOC_ID='doc'");
        Assertions.assertEquals(first, loader.loadTargets(app, List.of(key), false).get(key).contentDigest());
        Assertions.assertEquals(first, loader.loadNativeTargets(app, List.of(new TypedKey(key.kind(), key.keyJson()))).values().iterator().next().contentDigest());
        jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT='second' where DOC_ID='doc'"); Assertions.assertNotEquals(first, loader.loadTargets(app, List.of(key), false).get(key).contentDigest());
        jdbc.update("update F_APPLICATION_DOCUMENT set IS_DELETED=true where DOC_ID='doc'"); Assertions.assertTrue(loader.loadTargets(app, List.of(key), false).get(key).deleted());
        jdbc.update("update F_APPLICATION_INFO set PROJECT_IDENTITY=? where APPLICATION_ID='B'", "C".repeat(22)); Assertions.assertThrows(ObjectException.class, () -> loader.loadTargets(app, List.of(key), false));
    }

    @Test void applicationRootDocumentUsesActualApplicationOwnershipWhileOtherMissingModulesStayUnproved() {
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT) values('root-doc','B','B','requirement','root body'),('foreign-doc','C','C','requirement','foreign body'),('missing-doc','B','missing','requirement','missing body')");
        ImportMappingObjectKey root = ImportMappingObjectKey.of("document", JSONObject.of("docId", "root-doc"));
        ImportMappingObjectKey absent = ImportMappingObjectKey.of("document", JSONObject.of("docId", "absent-doc"));
        var result = loader.loadTargets(app, List.of(root, ImportMappingObjectKey.of("document", JSONObject.of("docId", "foreign-doc")), ImportMappingObjectKey.of("document", JSONObject.of("docId", "missing-doc")), absent), false);
        Assertions.assertEquals("B", result.get(root).applicationId()); Assertions.assertNotNull(result.get(root).contentDigest());
        Assertions.assertFalse(result.get(ImportMappingObjectKey.of("document", JSONObject.of("docId", "foreign-doc"))).authorized());
        Assertions.assertFalse(result.get(ImportMappingObjectKey.of("document", JSONObject.of("docId", "missing-doc"))).authorized());
        Assertions.assertTrue(result.get(absent).authorized(), "A scoped native read proves absence without claiming an existing target");
        Assertions.assertFalse(result.get(absent).existing());
        Assertions.assertNull(result.get(absent).contentDigest(), "An absent object must not receive a fabricated content digest");
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_MODULE_INFO where MODULE_ID='B'", Integer.class));
    }

    @Test void applicationRootPageAndApiStillRequireActualApplicationAndTenantOwnership() {
        jdbc.update("insert into F_PAGE_DRAFT(PAGE_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,PAGE_DEFINITION) values('root-page','B','tenant','B','{}'),('foreign-page','C','tenant','C','{}'),('foreign-tenant-page','B','other','B','{}')");
        jdbc.update("insert into F_OPT_API_DRAFT(OPT_API_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,DATA_OPT_DESC_JSON) values('root-api','B','tenant','B','{}'),('foreign-api','C','tenant','C','{}')");
        TypedKey page = key("page", "pageId", "root-page"), api = key("api", "optApiId", "root-api"), foreignPage = key("page", "pageId", "foreign-page"),
                foreignTenant = key("page", "pageId", "foreign-tenant-page"), foreignApi = key("api", "optApiId", "foreign-api");
        var result = loader.loadNativeTargets(app, List.of(page, api, foreignPage, foreignTenant, foreignApi));
        Assertions.assertTrue(result.get(page).authorized()); Assertions.assertTrue(result.get(api).authorized());
        for (TypedKey foreign : List.of(foreignPage, foreignTenant, foreignApi)) Assertions.assertFalse(result.get(foreign).authorized());
        Assertions.assertNotNull(result.get(page).contentDigest()); Assertions.assertNotNull(result.get(api).contentDigest());
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_MODULE_INFO where MODULE_ID='B'", Integer.class));
    }

    @Test void rolePowerApiAndModuleDiscriminatorsProveActualOwners() {
        jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,APPLICATION_ID,TOP_UNIT) values('r','S','B','tenant')");
        jdbc.update("insert into F_OPT_API_DRAFT(OPT_API_ID,APPLICATION_ID,TOP_UNIT,MODULE_ID,DATA_OPT_DESC_JSON) values('owned','B','tenant','m','{}'),('foreign-api','C','tenant','foreign','{}')");
        jdbc.update("insert into F_ROLE_POWER(ROLE_CODE,OPT_API_ID,POWER_TYPE) values('r','owned','A'),('r','foreign-api','A'),('r','m','M')");
        TypedKey owned = TypedKey.of("role", JSONObject.of("roleCode", "r", "optApiId", "owned")), foreign = TypedKey.of("role", JSONObject.of("roleCode", "r", "optApiId", "foreign-api")), module = TypedKey.of("role", JSONObject.of("roleCode", "r", "optApiId", "m"));
        var result = loader.loadNativeTargets(app, List.of(owned, foreign, module)); Assertions.assertTrue(result.get(owned).authorized()); Assertions.assertFalse(result.get(foreign).authorized()); Assertions.assertTrue(result.get(module).authorized());
    }

    @Test void tableAndRelationProofRequiresActualAuthorizedDatabaseAndColumns() {
        jdbc.update("insert into F_DATA_SERVICE(SERVICE_ID,TOP_UNIT,SERVICE_TYPE) values('db','tenant','D')");
        jdbc.update("insert into F_APPLICATION_RESOURCES(APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values('B','tenant','db','1','W')");
        jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values('parent','db','leave_category','T'),('child','db','leave_request','T')");
        jdbc.update("insert into F_META_COLUMN(TABLE_ID,COLUMN_NAME,FIELD_TYPE,COLUMN_TYPE,PRIMARY_KEY) values('parent','id','String','varchar',true),('child','category_id','String','varchar',false)");
        jdbc.update("insert into F_META_RELATION(RELATION_ID,PARENT_TABLE_ID,CHILD_TABLE_ID,RELATION_DETAIL) values('rel','parent','child','{}')");
        TypedKey table = key("table", "tableId", "parent"), relation = key("relation", "relationId", "rel");
        var result = loader.loadNativeTargets(app, List.of(table, relation)); Assertions.assertTrue(result.get(table).authorized()); Assertions.assertTrue(result.get(relation).authorized()); Assertions.assertEquals("W", result.get(relation).allowedAccess());
        Assertions.assertEquals("id", result.get(table).definitions().get(0).body().getJSONArray("columns").getJSONObject(0).getString("columnName"));
        Assertions.assertEquals("FORMAL_BASELINE", result.get(table).definitions().get(0).state());
        Assertions.assertNull(result.get(table).definitions().get(0).version(), "Metadata does not invent a publication version");
        Assertions.assertTrue(result.get(table).contentDigest().matches("[0-9a-f]{64}"));
        jdbc.update("update F_APPLICATION_RESOURCES set ASSOCIATION_TYPE='R'"); Assertions.assertEquals("R", loader.loadNativeTargets(app, List.of(relation)).get(relation).allowedAccess());
        jdbc.update("update F_DATA_SERVICE set TOP_UNIT='other'"); Assertions.assertFalse(loader.loadNativeTargets(app, List.of(table, relation)).get(relation).authorized());
    }

    @Test void oneThousandCompositeKeysDoNotUseDeepUnionOrPerObjectReadsAndCollisionsRemainGlobal() {
        List<TypedKey> keys = new ArrayList<>(); for (int i = 0; i < 1000; i++) {
            jdbc.update("insert into F_FLOW_ROLE_DEFINE(MODULE_ID,ROLE_CODE) values('m',?)", "role" + i); keys.add(TypedKey.of("flow-role", JSONObject.of("moduleId", "m", "roleCode", "role" + i)));
        }
        var result = loader.loadNativeTargets(app, keys); Assertions.assertEquals(1000, result.size()); Assertions.assertTrue(result.values().stream().allMatch(value -> value.authorized() && value.existing()));
        List<TypedKey> collisions = List.of(TypedKey.of("flow-role", JSONObject.of("moduleId", "new", "roleCode", "role")), TypedKey.of("flow-role", JSONObject.of("moduleId", "NEW", "roleCode", "role")));
        // MODULE_ID on this native context table is ordinary VARCHAR; its exact composite identities remain distinct.
        Assertions.assertEquals(2, loader.loadNativeTargets(app, collisions).size());
        Assertions.assertThrows(ObjectException.class, () -> loader.loadNativeTargets(app, List.of(key("module", "moduleId", "new"), key("module", "moduleId", "NEW"))));
    }

    @Test void workspaceNodesAndTombstonesComeOnlyFromTheActualSingleton() {
        var fresh = loader.loadNativeTargets(app, List.of(key("file-node", "id", "new-node"))).values().iterator().next(); Assertions.assertTrue(fresh.authorized()); Assertions.assertFalse(fresh.existing()); Assertions.assertNull(fresh.contentDigest());
        String content = "{\"fileTree\":{\"nodes\":[{\"id\":\"dir\",\"type\":\"directory\",\"name\":\"module\"},{\"id\":\"file\",\"type\":\"file\",\"docType\":\"page\",\"remoteId\":\"page\",\"parentId\":\"dir\"}],\"tombstones\":[{\"id\":\"removed\",\"type\":\"file\",\"docType\":\"page\"}]}}";
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT) values('workspace','B','workspace',?)", content);
        TypedKey directory = key("directory", "id", "dir"), file = key("file-node", "id", "file"), removed = key("file-node", "id", "removed");
        var result = loader.loadNativeTargets(app, List.of(directory, file, removed)); Assertions.assertTrue(result.get(directory).authorized()); Assertions.assertTrue(result.get(file).existing()); Assertions.assertTrue(result.get(removed).deleted()); Assertions.assertTrue(result.get(removed).existing());
        Assertions.assertEquals("page", result.get(file).definitions().get(0).body().getString("remoteId"));
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(key("directory", "id", "file"))).values().iterator().next().authorized());
    }

    @Test void ontologyAuthorizationUsesNativeOwnershipWithoutConstrainingAuxiliaryJsonScope() {
        String id = "ontology-note";
        JSONObject body = JSONObject.of("objects", false);
        jdbc.update("insert into F_ONTOLOGY_DEFINE(ONTOLOGY_ID,VERSION,TOP_UNIT,APPLICATION_ID,MODULE_ID,PUBLISH_STATE,DEFINITION_JSON) values(?,1,'tenant','B','m','published',?)", id, body.toJSONString());
        TypedKey key = key("ontology", "ontologyId", id);
        Assertions.assertTrue(loader.loadNativeTargets(app, List.of(key)).get(key).authorized());
        body.put("scope", JSONObject.of("topUnit", "source", "applicationId", "other-app", "moduleId", "foreign"));
        jdbc.update("update F_ONTOLOGY_DEFINE set DEFINITION_JSON=? where ONTOLOGY_ID=?", body.toJSONString(), id);
        Assertions.assertTrue(loader.loadNativeTargets(app, List.of(key)).get(key).authorized());
        jdbc.update("update F_ONTOLOGY_DEFINE set APPLICATION_ID='other-app' where ONTOLOGY_ID=?", id);
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(key)).get(key).authorized());
        jdbc.update("update F_ONTOLOGY_DEFINE set APPLICATION_ID='B',TOP_UNIT='other-tenant' where ONTOLOGY_ID=?", id);
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(key)).get(key).authorized());
        jdbc.update("update F_ONTOLOGY_DEFINE set TOP_UNIT='tenant',MODULE_ID='missing-module' where ONTOLOGY_ID=?", id);
        Assertions.assertFalse(loader.loadNativeTargets(app, List.of(key)).get(key).authorized());
    }

    @Test void ontologyTargetProofIncludesDependencyContentAndLocksTheNativeVersionColumn() {
        jdbc.update("insert into F_ONTOLOGY_DEFINE(ONTOLOGY_ID,VERSION,TOP_UNIT,APPLICATION_ID,MODULE_ID,PUBLISH_STATE,DEFINITION_JSON) values('model',2,'tenant','B','m','published','{}')");
        jdbc.update("insert into F_ONTOLOGY_DEPENDENCY(ONTOLOGY_ID,VERSION,FROM_TYPE,FROM_ID,TO_TYPE,TO_ID,DEPENDENCY_KIND) values('model',2,'object','order','table','table-a','source')");
        TypedKey key = key("ontology", "ontologyId", "model");
        var before = loader.loadNativeTargets(app, List.of(key), true).get(key);
        Assertions.assertEquals("table-a", before.definitions().get(0).body().getJSONArray("dependencyEvidence").getJSONObject(0).getString("toId"));
        jdbc.update("update F_ONTOLOGY_DEPENDENCY set TO_ID='table-b' where ONTOLOGY_ID='model'");
        var after = loader.loadNativeTargets(app, List.of(key), true).get(key);
        Assertions.assertNotEquals(before.contentDigest(), after.contentDigest());
        Assertions.assertEquals(after.contentDigest(), loader.loadTargets(app, List.of(key.projectMappingKey()), true).get(key.projectMappingKey()).contentDigest());
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT) values('draft','B','m','ontology','{}')");
        var withDraft = loader.loadNativeTargets(app, List.of(key), true).get(key);
        Assertions.assertNotEquals(after.contentDigest(), withDraft.contentDigest());
        jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT='{\"description\":\"manual change\"}' where DOC_ID='draft'");
        Assertions.assertNotEquals(withDraft.contentDigest(), loader.loadNativeTargets(app, List.of(key), true).get(key).contentDigest());
    }

    private static TypedKey key(String kind, String field, String value) { return TypedKey.of(kind, JSONObject.of(field, value)); }
    private void inject(String field, BaseDaoImpl<?, ?> dao) { dao.setDataSource(database); ReflectionTestUtils.setField(loader, field, dao); create(dao.getPoClass()); }
    private void create(Class<?> type) {
        List<String> columns = new ArrayList<>(), ids = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) { Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == Long.class || field.getType() == long.class ? "BIGINT" : field.getType() == Integer.class || field.getType() == int.class ? "INT"
                    : field.getType() == Boolean.class || field.getType() == boolean.class ? "BOOLEAN" : java.util.Date.class.isAssignableFrom(field.getType()) ? "TIMESTAMP" : field.getType() == JSONObject.class ? "CLOB" : "VARCHAR(1024)";
            if (type == ModuleInfo.class && "moduleId".equals(field.getName())) sqlType = "VARCHAR_IGNORECASE(64)";
            columns.add(column.name() + " " + sqlType); if (field.getAnnotation(Id.class) != null) ids.add(column.name());
        }
        if (!ids.isEmpty()) columns.add("primary key(" + String.join(",", ids) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + "(" + String.join(",", columns) + ")");
    }
}
