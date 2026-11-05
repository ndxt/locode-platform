package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Real formal tables and transaction boundaries; importing a frozen version does not invoke publication. */
class ProjectImportOntologyWriterTest {
    private static final String ID = OntologyIdentity.storageId("tenant", "app", "module", "orders");
    private static final String SOURCE_TEXT = "export const 文本 = `first\r\nsecond`;\r\n";

    @Test
    void confirmedLowerVersionReplacesTheFormalHeadAndIndexButKeepsOlderAndUnrelatedSnapshots() {
        try (Environment env = new Environment()) {
            env.seed(); JSONObject source = body(3); String before = JSON.toJSONString(source, JSONWriter.Feature.WriteMapNullValue);
            ConvertedDefinition converted = converted(source);
            env.write(converted, Decision.UPDATE);
            Assertions.assertEquals(List.of(3, 1), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            OntologyDefine actual = env.definitions.getLatestPublished(ID);
            Assertions.assertEquals(3, actual.getVersion());
            Assertions.assertEquals(source.getJSONObject("definitionJson"), actual.getDefinitionJson());
            JSONObject extension = actual.getDefinitionJson().getJSONObject("extension");
            Assertions.assertTrue(extension.containsKey("nullable")); Assertions.assertNull(extension.get("nullable"));
            Assertions.assertEquals(JSONArray.of("中文", null, "last"), extension.getJSONArray("array"));
            Assertions.assertEquals(SOURCE_TEXT, extension.getString("source"));
            Assertions.assertInstanceOf(JSONObject.class, JSON.parseObject(JSON.toJSONString(actual)).get("definitionJson"));
            String raw = env.jdbc.queryForObject("select DEFINITION_JSON from F_ONTOLOGY_DEFINE where ONTOLOGY_ID=? and VERSION=3", String.class, ID);
            Assertions.assertEquals(actual.getDefinitionJson(), JSON.parseObject(raw));
            Assertions.assertEquals("baseline-1", env.definitions.getObjectById(JSONObject.of("ontologyId", ID, "version", 1)).getDefinitionJson().getString("description"));
            List<OntologyDependency> dependencies = env.dependencies.listObjectsByProperties(Map.of("ontologyId", ID));
            Assertions.assertEquals(1, dependencies.size()); Assertions.assertEquals(3, dependencies.get(0).getVersion());
            Assertions.assertEquals("new-table", dependencies.get(0).getToId());
            Assertions.assertEquals("source-v3", dependencies.get(0).getRequiredVersion());
            Assertions.assertEquals(1, env.definitions.listVersions("unrelated").size());
            Assertions.assertEquals(1, env.dependencies.listByTarget("unrelated", 8, "table", "other-table").size());
            Assertions.assertEquals(before, JSON.toJSONString(source, JSONWriter.Feature.WriteMapNullValue));
            JSONObject nativeBody = ProjectImportNativeKeys.entity(actual);
            nativeBody.put("sourceDraftId", null);
            nativeBody.put("dependencyEvidence", dependencies.stream().map(ProjectImportNativeKeys::entity).toList());
            String actualDigest = ProjectImportNativeTargetLoader.portableDigest("ontology", List.of(ProjectImportDefinition.of(
                    "ontology", JSONObject.of("ontologyId", ID), "PUBLISHED", "3", "PROJECT", null, nativeBody)));
            Assertions.assertEquals(actualDigest, ProjectImportDraftWriter.expectedDraftDigest(converted));
            Assertions.assertEquals("draft-root", actual.getSourceDraftId());
            JSONObject draft = JSON.parseObject(env.documents.getDocumentById("draft-root").getDocContent());
            JSONObject expectedDraft = JSON.parseObject(source.getJSONObject("definitionJson").toJSONString(JSONWriter.Feature.WriteMapNullValue)); expectedDraft.put("x-ontology-group", "");
            Assertions.assertEquals(expectedDraft, draft);
            Assertions.assertTrue(env.documents.getDocumentById("draft-group").isDeleted());
            Assertions.assertEquals(List.of("draft-root"), env.workspaceBody().getJSONObject("fileTree").getJSONArray("nodes").stream().map(value -> ((JSONObject) value).getString("remoteId")).toList());
        }
    }

    @Test
    void dependencyInsertFailureRollsBackDeletedVersionsInsertedDefinitionAndReplacedIndex() {
        try (Environment env = new Environment()) {
            env.seed(); JSONObject incoming = body(3);
            String previousRoot = env.documents.getDocumentById("draft-root").getDocContent();
            String previousGroup = env.documents.getDocumentById("draft-group").getDocContent();
            JSONObject previousWorkspace = env.workspaceBody();
            incoming.getJSONArray("dependencyEvidence").getJSONObject(0).put("requiredVersion", "x".repeat(100));
            Assertions.assertThrows(RuntimeException.class, () -> env.write(converted(incoming), Decision.UPDATE));
            Assertions.assertEquals(List.of(5, 3, 1), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals("baseline-3", env.definitions.getObjectById(JSONObject.of("ontologyId", ID, "version", 3)).getDefinitionJson().getString("description"));
            Assertions.assertEquals(1, env.dependencies.listByTarget(ID, 5, "table", "old-table").size());
            Assertions.assertTrue(env.dependencies.listByTarget(ID, 3, "table", "new-table").isEmpty());
            Assertions.assertEquals(previousRoot, env.documents.getDocumentById("draft-root").getDocContent());
            Assertions.assertEquals(previousGroup, env.documents.getDocumentById("draft-group").getDocContent());
            Assertions.assertFalse(env.documents.getDocumentById("draft-group").isDeleted());
            Assertions.assertEquals(previousWorkspace, env.workspaceBody());
        }
    }

    @Test
    void createUsesTheArchivedVersionExactlyAndRejectsAnyExistingIdentity() {
        try (Environment env = new Environment()) {
            env.write(converted(body(7)), Decision.CREATE);
            Assertions.assertEquals(List.of(7), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertThrows(ObjectException.class, () -> env.write(converted(body(2)), Decision.CREATE));
            Assertions.assertEquals(List.of(7), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals(1, env.dependencies.listByTarget(ID, 7, "table", "new-table").size());
        }
    }

    @Test
    void writerRejectsForeignScopeDerivedIdentityAndDependencyOwnershipBeforeMutating() {
        try (Environment env = new Environment()) {
            env.seed();
            JSONObject foreignScope = body(3); foreignScope.getJSONObject("definitionJson").getJSONObject("scope").put("applicationId", "foreign");
            JSONObject foreignBody = body(3); foreignBody.put("topUnit", "foreign");
            JSONObject changedSlug = body(3); changedSlug.getJSONObject("definitionJson").put("ontologyId", "different-slug");
            JSONObject foreignDependency = body(3); foreignDependency.getJSONArray("dependencyEvidence").getJSONObject(0).put("ontologyId", "foreign");
            JSONObject wrongVersion = body(3); wrongVersion.getJSONArray("dependencyEvidence").getJSONObject(0).put("version", 4);
            JSONObject deprecated = body(3); deprecated.put("publishState", "deprecated");
            for (JSONObject invalid : List.of(foreignScope, foreignBody, changedSlug, foreignDependency, wrongVersion, deprecated))
                Assertions.assertThrows(ObjectException.class, () -> env.write(converted(invalid), Decision.UPDATE));
            Assertions.assertEquals(List.of(5, 3, 1), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertEquals(1, env.dependencies.listByTarget(ID, 5, "table", "old-table").size());
        }
    }

    @Test
    void emptyImportedIndexRemovesCurrentDependenciesWithoutGeneratingNewOnes() {
        try (Environment env = new Environment()) {
            env.seed(); JSONObject incoming = body(2); incoming.put("dependencyEvidence", new JSONArray());
            env.write(converted(incoming), Decision.UPDATE);
            Assertions.assertEquals(List.of(2, 1), env.definitions.listVersions(ID).stream().map(OntologyDefine::getVersion).toList());
            Assertions.assertTrue(env.dependencies.listObjectsByProperties(Map.of("ontologyId", ID)).isEmpty());
        }
    }

    private static JSONObject body(int version) {
        return JSONObject.of("ontologyId", ID, "version", version, "topUnit", "tenant", "applicationId", "app", "moduleId", "module", "publishState", "published",
                "definitionJson", JSONObject.of("ontologyId", "orders", "scope", JSONObject.of("topUnit", "tenant", "applicationId", "app", "moduleId", "module"),
                        "description", "imported-" + version, "extension", JSONObject.of("nullable", null, "array", JSONArray.of("中文", null, "last"), "source", SOURCE_TEXT)),
                "dependencyHash", "source-hash", "publishedBy", "source-user", "publishTime", "2026-11-05 10:00:00",
                "dependencyEvidence", JSONArray.of(dependency(ID, version, "new-table")));
    }

    private static JSONObject dependency(String id, int version, String target) {
        return JSONObject.of("ontologyId", id, "version", version, "fromType", "object", "fromId", "order", "toType", "table", "toId", target,
                "dependencyKind", "source", "requiredVersion", "source-v3", "verificationState", "declared");
    }

    private static ConvertedDefinition converted(JSONObject body) {
        return new ConvertedDefinition(TypedKey.of("ontology", JSONObject.of("ontologyId", "source-id")), TypedKey.of("ontology", JSONObject.of("ontologyId", ID)),
                "PUBLISHED", body.getString("version"), "FORMAL_ONLY", OntologyDefine.class.getName(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue));
    }

    private static final class Environment implements AutoCloseable {
        private final SingleConnectionDataSource dataSource = new SingleConnectionDataSource("jdbc:h2:mem:ontology_import_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        private final TransactionTemplate transaction = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        private final OntologyDefineDao definitions = new OntologyDefineDao();
        private final OntologyDependencyDao dependencies = new OntologyDependencyDao();
        private final ApplicationInfoDao applications = new ApplicationInfoDao();
        private final ApplicationDocumentDao documents = new ApplicationDocumentDao();
        private final ApplicationDocumentManagerImpl documentManager = new ApplicationDocumentManagerImpl();
        private final ProjectWriteGateManagerImpl gate = new ProjectWriteGateManagerImpl();
        private final ProjectImportDraftWriter writer = new ProjectImportDraftWriter();
        private final ApplicationInfo app = new ApplicationInfo();
        private final UserInfo user = new UserInfo();

        private Environment() {
            jdbc.execute("create table F_ONTOLOGY_DEFINE (ONTOLOGY_ID varchar(64), VERSION int, TOP_UNIT varchar(32), APPLICATION_ID varchar(32), MODULE_ID varchar(32),"
                    + " PUBLISH_STATE varchar(16), DEFINITION_JSON CLOB, DEPENDENCY_HASH varchar(64), SOURCE_DRAFT_ID varchar(32), PUBLISHED_BY varchar(32), PUBLISH_TIME timestamp, primary key(ONTOLOGY_ID,VERSION))");
            jdbc.execute("create table F_ONTOLOGY_DEPENDENCY (ONTOLOGY_ID varchar(64), VERSION int, FROM_TYPE varchar(16), FROM_ID varchar(192), TO_TYPE varchar(16), TO_ID varchar(192),"
                    + " DEPENDENCY_KIND varchar(24), REQUIRED_VERSION varchar(64), VERIFICATION_STATE varchar(16), primary key(ONTOLOGY_ID,VERSION,FROM_TYPE,FROM_ID,TO_TYPE,TO_ID,DEPENDENCY_KIND))");
            ProjectImportApplyManagerH2Test.schema(jdbc, ApplicationInfo.class);
            ProjectImportApplyManagerH2Test.schema(jdbc, ApplicationDocument.class);
            ProjectImportApplyManagerH2Test.schema(jdbc, ModuleInfo.class);
            definitions.setDataSource(dataSource); dependencies.setDataSource(dataSource);
            applications.setDataSource(dataSource); documents.setDataSource(dataSource);
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values('app','tenant','T',?,7,2)", "A".repeat(22));
            jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE) values('module','app','O')");
            app.setApplicationId("app"); app.setTopUnit("tenant"); user.setUserCode("importer");
            ModuleInfoDao modules = new ModuleInfoDao(); modules.setDataSource(dataSource);
            ReflectionTestUtils.setField(gate, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(documentManager, "applicationDocumentDao", documents); ReflectionTestUtils.setField(documentManager, "projectWriteGate", gate);
            ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver(); ReflectionTestUtils.setField(resolver, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(documentManager, "projectWriteTargetResolver", resolver);
            WorkspaceSyncManagerImpl workspace = new WorkspaceSyncManagerImpl();
            ReflectionTestUtils.setField(workspace, "applicationDocumentManager", documentManager); ReflectionTestUtils.setField(workspace, "applicationInfoDao", applications); ReflectionTestUtils.setField(workspace, "projectWriteGateManager", gate);
            ProjectImportOntologyDrafts ontologyDrafts = new ProjectImportOntologyDrafts();
            ReflectionTestUtils.setField(ontologyDrafts, "documents", documents); ReflectionTestUtils.setField(ontologyDrafts, "documentManager", documentManager);
            ReflectionTestUtils.setField(ontologyDrafts, "workspace", workspace); ReflectionTestUtils.setField(ontologyDrafts, "gate", gate);
            ReflectionTestUtils.setField(writer, "modules", modules); ReflectionTestUtils.setField(writer, "ontologies", definitions);
            ReflectionTestUtils.setField(writer, "ontologyDependencies", dependencies); ReflectionTestUtils.setField(writer, "gate", gate);
            ReflectionTestUtils.setField(writer, "ontologyDrafts", ontologyDrafts);
            transaction.executeWithoutResult(status -> documentManager.saveSingletonDocument("app", "workspace", JSONObject.of("workspaceSync", JSONObject.of("mode", "v2", "revision", "0"), "fileTree", JSONObject.of("nodes", new JSONArray(), "tombstones", new JSONArray())).toJSONString(), "author"));
        }

        private void seed() {
            for (int version : List.of(1, 3, 5)) {
                JSONObject body = body(version); body.getJSONObject("definitionJson").put("description", "baseline-" + version);
                definitions.saveDefine(body.toJavaObject(OntologyDefine.class));
            }
            JSONObject other = body(8); other.put("ontologyId", "unrelated"); definitions.saveDefine(other.toJavaObject(OntologyDefine.class));
            dependencies.saveIndexBatch(List.of(dependency(ID, 5, "old-table").toJavaObject(OntologyDependency.class), dependency("unrelated", 8, "other-table").toJavaObject(OntologyDependency.class)));
            JSONArray nodes = new JSONArray();
            for (String group : List.of("", "old-group")) {
                ApplicationDocument draft = new ApplicationDocument(); draft.setDocId(group.isEmpty() ? "draft-root" : "draft-group");
                draft.setApplicationId("app"); draft.setModuleId("module"); draft.setDocType("ontology"); draft.setDocName(group.isEmpty() ? "My existing model" : "Old group");
                draft.setDocContent(JSONObject.of("ontologyId", "orders", "x-ontology-group", group, "description", "original-draft").toJSONString()); documents.saveDocument(draft);
                nodes.add(JSONObject.of("id", draft.getDocId(), "remoteId", draft.getDocId(), "type", "file", "docType", "ontology", "name", draft.getDocName(), "parentId", null, "createdAt", 1000L, "updatedAt", 1000L));
            }
            JSONObject workspace = workspaceBody(); workspace.getJSONObject("fileTree").put("nodes", nodes);
            jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_TYPE='workspace'", workspace.toJSONString());
        }

        private void write(ConvertedDefinition definition, Decision decision) {
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                transaction.executeWithoutResult(status -> gate.execute("app", applications.getObjectById("app").getGeneration().toString(), user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                    writer.write(app, definition, decision, decision == Decision.UPDATE ? "a".repeat(64) : null, user); return null;
                }));
            }
        }

        private JSONObject workspaceBody() { return JSON.parseObject(jdbc.queryForObject("select DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE='workspace'", String.class)); }

        @Override public void close() { dataSource.destroy(); }
    }
}
