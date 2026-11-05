package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Actual native domain tables and indexed SQL; auth seam tests authorize the actual project rather than trusting package flags. */
class ProjectImportBindingVerifierH2Test {
    private SingleConnectionDataSource raw;
    private CountingDataSource platform;
    private JdbcTemplate jdbc;
    private ProjectImportBindingVerifierImpl verifier;
    private ProjectImportNativeTargetLoader nativeTargets;
    private static final String DIGEST = "a".repeat(64);

    @BeforeEach
    void setup() {
        raw = new SingleConnectionDataSource("jdbc:h2:mem:import_binding_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        platform = new CountingDataSource(raw); jdbc = new JdbcTemplate(platform);
        createEntityTable(ApplicationInfo.class, "F_APPLICATION_INFO", null);
        createEntityTable(ModuleInfo.class, "F_MODULE_INFO", "MODULE_ID");
        createEntityTable(ApplicationResources.class, "F_APPLICATION_RESOURCES", null);
        createEntityTable(DataService.class, "F_DATA_SERVICE", null);
        createEntityTable(DataCatalog.class, "F_DATA_CATALOG", null);
        createEntityTable(DataDictionary.class, "F_DATA_DICTIONARY", null);
        createEntityTable(RoleFormula.class, "F_ROLE_FORMULA", null);
        createEntityTable(net.locode.platform.page.po.PageDraft.class, "F_PAGE_DRAFT", null);
        createEntityTable(net.locode.platform.page.po.PageDefine.class, "F_PAGE_DEFINE", null);
        createEntityTable(net.locode.platform.application.po.ApplicationDocument.class, "F_APPLICATION_DOCUMENT", "DOC_ID");
        createEntityTable(net.locode.platform.system.po.RoleInfo.class, "F_ROLE_INFO", "ROLE_CODE");
        createEntityTable(TableStruct.class, "F_TABLE_STRUCT", "TABLE_ID");
        createEntityTable(MetaTable.class, "F_META_TABLE", "TABLE_ID");
        createEntityTable(MetaColumn.class, "F_META_COLUMN", null);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY) values ('B','tenant','T',?)", "B".repeat(22));
        verifier = new ProjectImportBindingVerifierImpl();
        nativeTargets = new ProjectImportNativeTargetLoader(); ReflectionTestUtils.setField(verifier, "nativeTargets", nativeTargets);
        net.locode.platform.page.dao.PageDraftDao pageDrafts = new net.locode.platform.page.dao.PageDraftDao(); pageDrafts.setDataSource(platform); ReflectionTestUtils.setField(nativeTargets, "pageDrafts", pageDrafts);
        net.locode.platform.page.dao.PageDefineDao pages = new net.locode.platform.page.dao.PageDefineDao(); pages.setDataSource(platform); ReflectionTestUtils.setField(nativeTargets, "pages", pages);
        inject("applications", new ApplicationInfoDao()); inject("modules", new ModuleInfoDao()); inject("resources", new ApplicationResourcesDao());
        inject("services", new DataServiceDao()); inject("formulas", new RoleFormulaDao());
        inject("catalogs", new DataCatalogDao()); inject("dictionaries", new DataDictionaryDao());
        injectNative("tableDrafts", new TableStructDao()); injectNative("tables", new MetaTableDao()); injectNative("columns", new MetaColumnDao());
        injectNative("documents", new net.locode.platform.application.dao.ApplicationDocumentDao());
        injectNative("roles", new net.locode.platform.system.dao.RoleInfoDao());
    }

    @AfterEach
    void close() { if (raw != null) raw.destroy(); }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void existingSystemTenantAndProjectRolesAreProvedWithoutCreatingExternalRoles(boolean currentRead) {
        jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('public','F','system',null),('anonymous','F','system',null),('tenant-role','D','tenant',null),('project-role','S','tenant','B')");
        List<ProjectImportDefinition> definitions = roleSources();
        List<Binding> bindings = List.of(roleBinding("public", "public", false), roleBinding("source-tenant-role", "tenant-role", false),
                roleBinding("source-project-role", "project-role", false), roleBinding("anonymous", "anonymous", false));
        Map<TypedKey, BindingProof> proofs = nativeProofs(definitions, bindings, currentRead);
        Assertions.assertTrue(proofs.values().stream().allMatch(value -> value.authorized() && value.compatible() && value.existing()));
        Assertions.assertTrue(bindings.stream().allMatch(value -> "EXISTING".equals(value.mode()) && "R".equals(value.requiredAccess())));
        var result = new ProjectImportReferenceManagerImpl().convert(application(), definitions,
                new net.locode.platform.application.dto.ProjectImportBindingIndex(bindings),
                (app, user, source, selected) -> proofs, null);
        Assertions.assertTrue(result.canExecute());
        Assertions.assertEquals(1, result.definitions().size(), "Only the project S role is a writable candidate; F/D remain external bindings");
        Assertions.assertEquals("source-project-role", result.definitions().get(0).sourceKey().key().getString("roleCode"));
        Assertions.assertEquals(4, jdbc.queryForObject("select count(*) from F_ROLE_INFO", Integer.class));

        List<Binding> fresh = List.of(roleBinding("public", "new-system-role", true),
                roleBinding("source-tenant-role", "new-tenant-role", true), roleBinding("source-project-role", "new-project-role", true));
        Map<TypedKey, BindingProof> creation = nativeProofs(definitions, fresh, currentRead);
        Assertions.assertFalse(creation.get(fresh.get(0).source()).compatible());
        Assertions.assertFalse(creation.get(fresh.get(1).source()).compatible());
        Assertions.assertTrue(creation.get(fresh.get(2).source()).compatible(), "Normal project-role creation remains valid");
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void foreignOrMissingNativeRolesCannotBeMadeExecutableByAnExistingBinding(boolean currentRead) {
        jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('wrong-system','F','tenant',null),('wrong-tenant','D','other',null),('wrong-project','S','tenant','C')");
        List<ProjectImportDefinition> definitions = roleSources();
        List<Binding> bindings = List.of(roleBinding("public", "wrong-system", false), roleBinding("source-tenant-role", "wrong-tenant", false),
                roleBinding("source-project-role", "wrong-project", false));
        Map<TypedKey, BindingProof> proofs = nativeProofs(definitions, bindings, currentRead);
        Assertions.assertTrue(proofs.values().stream().noneMatch(BindingProof::authorized));
        Assertions.assertFalse(new ProjectImportReferenceManagerImpl().convert(application(), definitions,
                new net.locode.platform.application.dto.ProjectImportBindingIndex(bindings),
                (app, user, source, selected) -> proofs, null).canExecute());
        Binding missing = roleBinding("public", "public", false);
        Map<TypedKey, BindingProof> absent = nativeProofs(List.of(definitions.get(0)), List.of(missing), currentRead);
        Assertions.assertFalse(absent.get(missing.source()).existing());
        Assertions.assertFalse(new ProjectImportReferenceManagerImpl().convert(application(), List.of(definitions.get(0)),
                new net.locode.platform.application.dto.ProjectImportBindingIndex(List.of(missing)),
                (app, user, source, selected) -> absent, null).canExecute());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void explicitRoleBindingAllowsAuthorizedTenantAndCurrentApplicationRoles(boolean currentRead) {
        jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('tenant-role','D','tenant',null),('project-role','S','tenant','B')");
        List<Binding> bindings = List.of(roleBinding("public", "tenant-role", false), roleBinding("source-tenant-role", "project-role", false));
        Map<TypedKey, BindingProof> proofs = nativeProofs(roleSources().subList(0, 2), bindings, currentRead);
        Assertions.assertTrue(proofs.values().stream().allMatch(BindingProof::authorized));
        Assertions.assertTrue(proofs.values().stream().allMatch(BindingProof::compatible), "A bound target keeps its native type; source and target role types need not match");
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void tenantRolesRemainAssignableRegardlessOfApplicationFieldWhileSystemRolesStayRestricted(boolean currentRead) {
        jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values('public','F','system','B'),('anonymous','F','system','C'),('arbitrary-system','F','system',null),('bound-tenant','D','tenant','B'),('bound-other-project','D','tenant','C')");
        List<ProjectImportDefinition> definitions = List.of(roleSource("public", "F"), roleSource("anonymous", "F"),
                roleSource("source-arbitrary", "F"), roleSource("source-tenant-role", "D"), roleSource("source-other-tenant-role", "D"));
        List<Binding> bindings = List.of(roleBinding("public", "public", false), roleBinding("anonymous", "anonymous", false),
                roleBinding("source-arbitrary", "arbitrary-system", false), roleBinding("source-tenant-role", "bound-tenant", false),
                roleBinding("source-other-tenant-role", "bound-other-project", false));
        Map<TypedKey, BindingProof> proofs = nativeProofs(definitions, bindings, currentRead);
        for (Binding binding : bindings.subList(0, 3)) Assertions.assertFalse(proofs.get(binding.source()).authorized());
        for (Binding binding : bindings.subList(3, 5)) Assertions.assertTrue(proofs.get(binding.source()).authorized());
    }

    private static List<ProjectImportDefinition> roleSources() {
        return List.of(roleSource("public", "F"), roleSource("source-tenant-role", "D"), roleSource("source-project-role", "S"), roleSource("anonymous", "F"));
    }
    private static ProjectImportDefinition roleSource(String code, String type) {
        return ProjectImportDefinition.of("role", JSONObject.of("roleCode", code), "CURRENT", null,
                "S".equals(type) ? "PROJECT" : "TENANT", null,
                JSONObject.of("roleCode", code, "roleType", type, "topUnit", "F".equals(type) ? "system" : "source-tenant",
                        "applicationId", "S".equals(type) ? "source-project" : null));
    }
    private Binding roleBinding(String source, String target, boolean fresh) {
        TypedKey key = TypedKey.of("role", JSONObject.of("roleCode", target));
        var actual = nativeTargets.loadNativeTargets(application(), List.of(key)).get(key);
        String digest = actual == null || actual.contentDigest() == null ? DIGEST : actual.contentDigest();
        return new Binding(TypedKey.of("role", JSONObject.of("roleCode", source)), key,
                fresh ? "NEW" : "EXISTING", fresh ? "W" : "R", fresh ? null : digest);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void existingFileBindingsProveTheActualArtifactAndTypeInPreviewAndCurrentRead(boolean currentRead) {
        workspaceDocuments();
        List<Binding> bindings = workspaceBindings("target-er", "target-node", false);
        TypedKey node = TypedKey.of("file-node", JSONObject.of("id", "source-node"));
        Map<TypedKey, BindingProof> correct = workspaceProofs(bindings, currentRead);
        Assertions.assertTrue(correct.get(node).authorized());
        Assertions.assertTrue(correct.get(node).compatible());

        workspaceNode("tableDesign", "other-er", false);
        Assertions.assertFalse(workspaceProofs(bindings, currentRead).get(node).compatible(),
                "Another authorized ER node is not the artifact selected by the document binding");
        workspaceNode("api", "target-er", false);
        Assertions.assertFalse(workspaceProofs(bindings, currentRead).get(node).compatible(),
                "Matching remote text does not prove the same artifact type");
        workspaceNode("tableDesign", "target-er", true);
        BindingProof recycled = workspaceProofs(bindings, currentRead).get(node);
        Assertions.assertTrue(recycled.deleted());
        Assertions.assertTrue(recycled.compatible(), "The same typed artifact remains compatible for an explicit same-ID draft restoration");
        Assertions.assertTrue(recycled.existing());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void newFilesRemainCreatableAndReusedFilesRequireAnArtifactBinding(boolean currentRead) {
        workspaceDocuments();
        List<Binding> fresh = workspaceBindings("fresh-er", "fresh-node", true);
        Map<TypedKey, BindingProof> proofs = workspaceProofs(fresh, currentRead);
        Assertions.assertTrue(proofs.values().stream().allMatch(value -> value.authorized() && value.compatible() && !value.existing()));
        Binding node = workspaceBindings("target-er", "target-node", false).get(1);
        Assertions.assertFalse(workspaceProofs(List.of(node), currentRead).get(node.source()).compatible(),
                "The source remoteId cannot substitute for a proved artifact binding");
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void matchingNodeTextDoesNotAuthorizeAForeignArtifact(boolean currentRead) {
        workspaceDocuments();
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT,IS_DELETED) values('foreign-er','C','foreign','tableDesign','{}',false)");
        workspaceNode("tableDesign", "foreign-er", false);
        List<Binding> bindings = workspaceBindings("foreign-er", "target-node", false);
        Map<TypedKey, BindingProof> proofs = workspaceProofs(bindings, currentRead);
        Assertions.assertFalse(proofs.get(bindings.get(0).source()).authorized());
        Assertions.assertTrue(proofs.get(bindings.get(1).source()).compatible(),
                "Pair identity and actual artifact authorization remain separate proofs");
        ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl();
        var result = references.convert(application(), workspaceSources(),
                new net.locode.platform.application.dto.ProjectImportBindingIndex(bindings),
                (app, user, definitions, selected) -> proofs, null);
        Assertions.assertFalse(result.canExecute(), "A matching file node cannot bypass actual document authorization");
    }

    private void workspaceDocuments() {
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE) values('m','B','O'),('foreign','C','O')");
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT,IS_DELETED) values('target-er','B','m','tableDesign','{}',false),('other-er','B','m','tableDesign','{}',false),('workspace','B',null,'workspace','{}',false)");
        workspaceNode("tableDesign", "target-er", false);
    }

    private void workspaceNode(String docType, String remoteId, boolean deleted) {
        JSONObject node = JSONObject.of("id", "target-node", "type", "file", "name", "Target ER",
                "docType", docType, "remoteId", remoteId);
        JSONObject tree = JSONObject.of("nodes", deleted ? new JSONArray() : JSONArray.of(node),
                "tombstones", deleted ? JSONArray.of(node) : new JSONArray());
        jdbc.update("update F_APPLICATION_DOCUMENT set DOC_CONTENT=? where DOC_ID='workspace'",
                JSONObject.of("fileTree", tree).toJSONString());
    }

    private static List<ProjectImportDefinition> workspaceSources() {
        return List.of(ProjectImportDefinition.of("document", JSONObject.of("docId", "source-er"), "CURRENT", null, "PROJECT", "tableDesign",
                        JSONObject.of("docId", "source-er", "applicationId", "source", "docType", "tableDesign", "docContent", "{\"tables\":[]}")),
                ProjectImportDefinition.of("file-node", JSONObject.of("id", "source-node"), "CURRENT", null, "PROJECT", "tableDesign",
                        JSONObject.of("id", "source-node", "type", "file", "name", "Source ER", "docType", "tableDesign", "remoteId", "source-er")));
    }

    private static List<Binding> workspaceBindings(String document, String node, boolean fresh) {
        return List.of(new Binding(TypedKey.of("document", JSONObject.of("docId", "source-er")),
                        TypedKey.of("document", JSONObject.of("docId", document)), fresh ? "NEW" : "EXISTING", "W", fresh ? null : DIGEST),
                new Binding(TypedKey.of("file-node", JSONObject.of("id", "source-node")),
                        TypedKey.of("file-node", JSONObject.of("id", node)), fresh ? "NEW" : "EXISTING", "W", fresh ? null : DIGEST));
    }

    private Map<TypedKey, BindingProof> workspaceProofs(List<Binding> bindings, boolean currentRead) {
        return nativeProofs(workspaceSources(), bindings, currentRead);
    }
    private Map<TypedKey, BindingProof> nativeProofs(List<ProjectImportDefinition> definitions, List<Binding> bindings, boolean currentRead) {
        if (!currentRead) return verifier.proveAuthorized(application(), definitions, bindings);
        var tx = new org.springframework.transaction.support.TransactionTemplate(
                new org.springframework.jdbc.datasource.DataSourceTransactionManager(platform));
        return tx.execute(status -> ReflectionTestUtils.invokeMethod(verifier, "proveAuthorized", application(),
                definitions, bindings, null, true));
    }

    @Test
    void actualModuleOwnershipCapacityCommonTypeAndCaseCollisionsAreProved() {
        jdbc.update("insert into F_MODULE_INFO (MODULE_ID,APPLICATION_ID,MODULE_TYPE) values ('target','B','O'),('foreign','C','O'),('B_common','B','C'),('CaseKey','B','O')");
        Binding ordinary = existing("module", "moduleId", "source", "target");
        Binding foreign = existing("module", "moduleId", "source-foreign", "foreign");
        Binding common = existing("module", "moduleId", "source-common", "B_common");
        Binding collision = fresh("case-source", "casekey"); Binding longKey = fresh("too-long", "x".repeat(65));
        List<ProjectImportDefinition> definitions = List.of(module("source", "O"), module("source-foreign", "O"), module("source-common", "C"), module("case-source", "O"), module("too-long", "O"));
        Map<TypedKey, BindingProof> proofs = verifier.proveAuthorized(application(), definitions, List.of(ordinary, foreign, common, collision, longKey));
        Assertions.assertTrue(proofs.get(ordinary.source()).authorized()); Assertions.assertTrue(proofs.get(ordinary.source()).compatible());
        Assertions.assertFalse(proofs.get(foreign.source()).authorized()); Assertions.assertTrue(proofs.get(common.source()).compatible());
        Assertions.assertTrue(proofs.get(collision.source()).existing(), "DB collation match is a real collision even when Java strings differ");
        Assertions.assertFalse(proofs.get(longKey.source()).keyCapacityVerified());
        Binding badCommon = existing("module", "moduleId", "source-common", "target");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(module("source-common", "C")), List.of(badCommon)).get(badCommon.source()).compatible());
        Binding exactCase = existing("module", "moduleId", "case-source", "casekey");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(module("case-source", "O")), List.of(exactCase)).containsKey(exactCase.source()));
        Assertions.assertThrows(ObjectException.class, () -> verifier.proveAuthorized(application(), List.of(module("first", "O"), module("second", "O")), List.of(fresh("first", "new-case"), fresh("second", "NEW-CASE"))));
    }

    @Test
    void packageExternalPageBindingRequiresExplicitExistingAuthorizedNativeTarget() {
        jdbc.update("insert into F_PAGE_DRAFT (PAGE_ID,APPLICATION_ID,TOP_UNIT,PAGE_DEFINITION) values ('target-page','B','tenant','{}'),('foreign-page','C','tenant','{}')");
        Binding bound = new Binding(TypedKey.of("page", JSONObject.of("pageId", "source-external")), TypedKey.of("page", JSONObject.of("pageId", "target-page")), "EXISTING", "R", DIGEST);
        BindingProof proof = verifier.proveAuthorized(application(), List.of(), List.of(bound)).get(bound.source());
        Assertions.assertTrue(proof.existing(), "Actual target must exist"); Assertions.assertTrue(proof.authorized(), "Actual tenant and application must authorize the target"); Assertions.assertTrue(proof.compatible(), "Only the explicit existing target is compatible without a packaged source definition");
        Binding foreign = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "foreign-page")), "EXISTING", "R", DIGEST);
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(foreign)).get(bound.source()).authorized());
        Binding missing = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "missing-page")), "EXISTING", "R", DIGEST);
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(missing)).get(bound.source()).existing());
        Binding invented = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "new-page")), "NEW", "W", null);
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(invented)).get(bound.source()).compatible());
    }

    @Test
    void externalOntologyRequirementBindingNeedsAnOwnedRequirementDocument() {
        jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT) values('requirements','B','requirement','text'),('plan','B','plan','text'),('foreign','C','requirement','text')");
        TypedKey source = TypedKey.of("document", JSONObject.of("docId", "source-requirement"));
        for (String id : List.of("requirements", "plan", "foreign")) {
            Binding binding = new Binding(source, TypedKey.of("document", JSONObject.of("docId", id)), "EXISTING", "R", DIGEST);
            BindingProof proof = verifier.proveAuthorized(application(), List.of(), List.of(binding)).get(source);
            Assertions.assertEquals(!"foreign".equals(id), proof.authorized());
            Assertions.assertEquals(!"plan".equals(id), proof.compatible());
        }
    }

    @Test
    void actualProjectIsRereadAndAuthorizationUsesActualTenantAndIdentity() {
        ApplicationInfo expected = application(); UserInfo user = new UserInfo(); user.setUserCode("developer");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertTrue(verifier.proveBindings(expected, user, List.of(), List.of()).isEmpty());
            authorization.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "B", "developer"));
            expected.setTopUnit("forged"); Assertions.assertThrows(ObjectException.class, () -> verifier.proveBindings(expected, user, List.of(), List.of()));
            expected.setTopUnit("tenant"); jdbc.update("update F_APPLICATION_INFO set PROJECT_IDENTITY=? where APPLICATION_ID='B'", "C".repeat(22));
            Assertions.assertThrows(ObjectException.class, () -> verifier.proveBindings(expected, user, List.of(), List.of()));
            jdbc.update("update F_APPLICATION_INFO set PROJECT_IDENTITY=?,APP_STATUS='F' where APPLICATION_ID='B'", "B".repeat(22));
            Assertions.assertThrows(ObjectException.class, () -> verifier.proveBindings(expected, user, List.of(), List.of()));
        }
    }

    @Test
    void servicesRequireActualTenantProjectBindingAndPortableCapabilitiesWithoutReadingSecrets() {
        jdbc.update("insert into F_DATA_SERVICE (SERVICE_ID,TOP_UNIT,SERVICE_NAME,SERVICE_TYPE,SERVICE_URL,USERNAME,PASSWORD,EXT_PROPS) values ('target-db','tenant','DB','D','secret-url','secret-user','secret-token','{\"secret\":true}')");
        jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','W')");
        Binding binding = resource("service", "serviceId", "source-db", "target-db");
        ProjectImportDefinition definition = ProjectImportDefinition.of("service", JSONObject.of("serviceId", "source-db"), "CURRENT", null, "TENANT", null,
                JSONObject.of("serviceId", "source-db", "serviceType", "D"));
        BindingProof proof = verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source());
        Assertions.assertTrue(proof.authorized()); Assertions.assertTrue(proof.compatible()); Assertions.assertEquals("W", proof.allowedAccess());
        JSONObject portable = JSONObject.of("serviceId", "target-db", "topUnit", "tenant", "serviceName", "DB", "serviceType", "D", "serviceDesc", null);
        Assertions.assertEquals(ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(portable)), proof.contentDigest());
        jdbc.update("delete from F_APPLICATION_RESOURCES"); Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).authorized());
        jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','R')");
        Assertions.assertEquals("R", verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).allowedAccess());
        jdbc.update("update F_APPLICATION_RESOURCES set TOP_UNIT='foreign'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).authorized());
        jdbc.update("update F_APPLICATION_RESOURCES set TOP_UNIT='tenant'");
        jdbc.update("update F_DATA_SERVICE set TOP_UNIT='foreign' where SERVICE_ID='target-db'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).authorized());
        jdbc.update("update F_DATA_SERVICE set TOP_UNIT='tenant',SERVICE_TYPE='R' where SERVICE_ID='target-db'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).compatible());
    }

    @Test
    void formulasUseActualExpressionAndTenantAndUncoveredPageProofIsAbsent() {
        jdbc.update("insert into F_ROLE_FORMULA (FORMULA_CODE,TOP_UNIT,ROLE_TYPE,ROLE_FORMULA) values ('target-formula','tenant','U','U(P)')");
        Binding formula = resource("formula", "formulaCode", "source-formula", "target-formula");
        ProjectImportDefinition source = ProjectImportDefinition.of("formula", JSONObject.of("formulaCode", "source-formula"), "CURRENT", null, "TENANT", null,
                JSONObject.of("formulaCode", "source-formula", "roleType", "U", "roleFormula", "U(P)"));
        Binding page = new Binding(TypedKey.of("page", JSONObject.of("pageId", "source-page")), TypedKey.of("page", JSONObject.of("pageId", "target-page")), "NEW", "W", null);
        Map<TypedKey, BindingProof> proofs = verifier.proveAuthorized(application(), List.of(source), List.of(formula, page));
        Assertions.assertTrue(proofs.get(formula.source()).authorized()); Assertions.assertTrue(proofs.get(formula.source()).compatible()); Assertions.assertEquals("R", proofs.get(formula.source()).allowedAccess());
        Assertions.assertFalse(proofs.get(page.source()).compatible(), "No source native page definition means there is no compatible page binding");
        jdbc.update("update F_ROLE_FORMULA set ROLE_FORMULA='U(F)' where FORMULA_CODE='target-formula'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(source), List.of(formula)).get(formula.source()).compatible());
        jdbc.update("update F_ROLE_FORMULA set TOP_UNIT='system' where FORMULA_CODE='target-formula'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(source), List.of(formula)).get(formula.source()).authorized());
    }

    @Test
    void oneHundredAndOneThousandExistingModulesUseThreeBatchQueriesWithoutPerObjectReads() {
        for (int size : List.of(100, 1000)) {
            jdbc.update("delete from F_MODULE_INFO"); List<ProjectImportDefinition> definitions = new ArrayList<>(); List<Binding> bindings = new ArrayList<>();
            for (int i = 0; i < size; i++) {
                String target = "target-" + i; jdbc.update("insert into F_MODULE_INFO (MODULE_ID,APPLICATION_ID,MODULE_TYPE) values (?,'B','O')", target);
                definitions.add(module("source-" + i, "O")); bindings.add(existing("module", "moduleId", "source-" + i, target));
            }
            platform.domainQueries.set(0); Map<TypedKey, BindingProof> result = verifier.proveAuthorized(application(), definitions, bindings);
            Assertions.assertEquals(size, result.size()); Assertions.assertTrue(result.values().stream().allMatch(value -> value.authorized() && value.compatible() && value.keyCapacityVerified()));
            Assertions.assertEquals(3, platform.domainQueries.get());
        }
    }

    @Test
    void dictionaryCompatibilityIgnoresSourceAuditButKeepsValuesAndTreeParentsExact() {
        jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE,FIELD_DESC) values ('target-cat','tenant','L','D','{}')");
        jdbc.update("insert into F_DATA_DICTIONARY (CATALOG_CODE,DATA_CODE,DATA_VALUE,DATA_ORDER,LAST_UPDATE_TIME) values ('target-cat','one','value',1,CURRENT_TIMESTAMP)");
        DataCatalog catalog = new DataCatalog(); catalog.setCatalogCode("source-cat"); catalog.setTopUnit("source-tenant"); catalog.setCatalogType("L"); catalog.setCatalogStyle("D"); catalog.setFieldDesc(new JSONObject());
        DataDictionary dictionary = new DataDictionary(); dictionary.setCatalogCode("source-cat"); dictionary.setDataCode("one"); dictionary.setDataValue("value"); dictionary.setDataOrder(1);
        JSONObject dictionaryBody = ProjectSnapshotDatabaseLoader.entity(dictionary); dictionaryBody.put("lastUpdateTime", "source-audit-only");
        JSONObject body = ProjectSnapshotDatabaseLoader.entity(catalog); body.put("dataDictionaries", List.of(dictionaryBody));
        ProjectImportDefinition definition = ProjectImportDefinition.of("catalog", JSONObject.of("catalogCode", "source-cat"), "CURRENT", null, "TENANT", null, body);
        Binding binding = resource("catalog", "catalogCode", "source-cat", "target-cat");
        Assertions.assertTrue(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).compatible());
        jdbc.update("update F_DATA_DICTIONARY set DATA_VALUE='changed' where CATALOG_CODE='target-cat'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).compatible());
        jdbc.update("update F_DATA_DICTIONARY set DATA_VALUE='value',PARENT_CODE='other-parent' where CATALOG_CODE='target-cat'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(definition), List.of(binding)).get(binding.source()).compatible());
    }

    @Test
    void aSelectedCompleteTenantDictionaryCanBeCreatedOnlyWithActualWritePermission() {
        ProjectImportDefinition source = catalogSource("new-catalog", "D");
        Binding fresh = catalogBinding("new-catalog", "new-catalog", "NEW", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            BindingProof proof = catalogProofs(List.of(source), List.of(fresh), false).get(fresh.source());
            Assertions.assertTrue(proof.authorized()); Assertions.assertTrue(proof.compatible());
            Assertions.assertTrue(proof.keyCapacityVerified()); Assertions.assertFalse(proof.existing());
            Assertions.assertNull(proof.contentDigest()); Assertions.assertEquals("W", proof.allowedAccess());
            authorization.verify(() -> SecurityMetadata.assertResourceAdmin("tenant", "importer"));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_DATA_CATALOG", Integer.class), "Proof must not create a dictionary");

            authorization.when(() -> SecurityMetadata.assertResourceAdmin("tenant", "importer"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "denied"));
            BindingProof denied = catalogProofs(List.of(source), List.of(fresh), false).get(fresh.source());
            Assertions.assertFalse(denied.authorized()); Assertions.assertEquals("R", denied.allowedAccess());
        }
    }

    @Test
    void runtimeOnlyOrIncompleteDictionaryReferencesCannotCreateResources() {
        Binding fresh = catalogBinding("runtime-catalog", "runtime-catalog", "NEW", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertNull(catalogProofs(List.of(), List.of(fresh), false).get(fresh.source()), "No packaged definition is not permission to create an empty dictionary");
            ProjectImportDefinition incomplete = catalogSource("runtime-catalog", "D");
            JSONObject incompleteBody = incomplete.body(); incompleteBody.remove("dataDictionaries");
            incomplete = ProjectImportDefinition.of("catalog", incomplete.sourceKey().key(), "CURRENT", null, "TENANT", null, incompleteBody);
            Assertions.assertNull(catalogProofs(List.of(incomplete), List.of(fresh), false).get(fresh.source()));
            Assertions.assertNull(catalogProofs(List.of(catalogSource("runtime-catalog", "F")), List.of(fresh), false).get(fresh.source()));
            Binding readOnly = catalogBinding("runtime-catalog", "runtime-catalog", "RESOURCE", "R");
            Assertions.assertNull(catalogProofs(List.of(catalogSource("runtime-catalog", "D")), List.of(readOnly), false).get(readOnly.source()));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_DATA_CATALOG", Integer.class));
        }
    }

    @Test
    void newDictionaryProofKeepsNativeKeyCapacityAndCaseCollisionChecks() {
        jdbc.execute("alter table F_DATA_CATALOG alter column CATALOG_CODE varchar_ignorecase(64)");
        jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE) values ('CaseCode','tenant','L','D')");
        Binding collision = catalogBinding("source-case", "casecode", "NEW", "W");
        Binding longKey = catalogBinding("source-long", "x".repeat(65), "NEW", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            Map<TypedKey, BindingProof> proofs = catalogProofs(List.of(catalogSource("source-case", "D"), catalogSource("source-long", "D")), List.of(collision, longKey), false);
            Assertions.assertNull(proofs.get(collision.source()), "A differently cased native match is an occupied key, not a missing dictionary");
            Assertions.assertNull(proofs.get(longKey.source()), "A key exceeding actual column capacity cannot be created");
            Binding first = catalogBinding("source-first", "new-case", "NEW", "W");
            Binding second = catalogBinding("source-second", "NEW-CASE", "NEW", "W");
            Assertions.assertThrows(ObjectException.class, () -> catalogProofs(List.of(catalogSource("source-first", "D"), catalogSource("source-second", "D")), List.of(first, second), false));
        }
    }

    @Test
    void existingDictionaryOverwriteStaysWithinTheActualTargetTenant() {
        jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE,FIELD_DESC) values ('target-catalog','tenant','L','D','{}')");
        ProjectImportDefinition source = catalogSource("source-catalog", "D");
        Binding overwrite = catalogBinding("source-catalog", "target-catalog", "RESOURCE", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            BindingProof own = catalogProofs(List.of(source), List.of(overwrite), false).get(overwrite.source());
            Assertions.assertTrue(own.existing()); Assertions.assertTrue(own.authorized()); Assertions.assertTrue(own.compatible());
            Assertions.assertEquals("W", own.allowedAccess()); Assertions.assertNotNull(own.contentDigest());
            jdbc.update("update F_DATA_CATALOG set TOP_UNIT='other-tenant' where CATALOG_CODE='target-catalog'");
            BindingProof foreign = catalogProofs(List.of(source), List.of(overwrite), false).get(overwrite.source());
            Assertions.assertFalse(foreign.authorized(), "Even an administrator cannot import over another tenant's globally occupied code");
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"-DT", "-PR", "-RT", "-ST", "-RL"})
    void tenantContextDictionariesPermitEntryMergeOnlyAgainstTheirActualTargetIdentity(String suffix) {
        String sourceCode = "source-tenant" + suffix, targetCode = "tenant" + suffix;
        jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE,FIELD_DESC) values (?,'tenant','L','F','{}')", targetCode);
        jdbc.update("insert into F_DATA_DICTIONARY (CATALOG_CODE,DATA_CODE,DATA_VALUE) values (?,'target-entry','Keep target')", targetCode);
        ProjectImportDefinition source = catalogSource(sourceCode, "F");
        Binding binding = catalogBinding(sourceCode, targetCode, "RESOURCE", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            BindingProof proof = catalogProofs(List.of(source), List.of(binding), false).get(binding.source());
            Assertions.assertTrue(proof.authorized()); Assertions.assertTrue(proof.compatible()); Assertions.assertTrue(proof.existing());
            Assertions.assertTrue(proof.contentDigest().matches("[0-9a-f]{64}"));
            Assertions.assertEquals("Keep target", jdbc.queryForObject("select DATA_VALUE from F_DATA_DICTIONARY where CATALOG_CODE=?", String.class, targetCode));
            jdbc.update("update F_DATA_CATALOG set TOP_UNIT='other-tenant' where CATALOG_CODE=?", targetCode);
            BindingProof foreign = catalogProofs(List.of(source), List.of(binding), false).get(binding.source());
            Assertions.assertFalse(foreign.authorized()); Assertions.assertFalse(foreign.compatible());
            jdbc.update("update F_DATA_CATALOG set TOP_UNIT='tenant',CATALOG_STYLE='D' where CATALOG_CODE=?", targetCode);
            Assertions.assertFalse(catalogProofs(List.of(source), List.of(binding), false).get(binding.source()).compatible());
            jdbc.update("update F_DATA_CATALOG set CATALOG_STYLE='F',CATALOG_TYPE='T' where CATALOG_CODE=?", targetCode);
            Assertions.assertFalse(catalogProofs(List.of(source), List.of(binding), false).get(binding.source()).compatible());
        }
    }

    @Test
    void anOrdinarySourceCannotOverwriteAReservedTargetContextDictionary() {
        jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE) values ('tenant-DT','tenant','L','F')");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            for (ProjectImportDefinition source : List.of(catalogSource("ordinary", "D"), catalogSource("unrelated-DT", "F"))) {
                Binding overwrite = catalogBinding(source.sourceKey().key().getString("catalogCode"), "tenant-DT", "RESOURCE", "W");
                BindingProof proof = catalogProofs(List.of(source), List.of(overwrite), false).get(overwrite.source());
                Assertions.assertTrue(!proof.authorized() || !proof.compatible() || !"W".equals(proof.allowedAccess()), "Only the matching tenant context may merge into a reserved dictionary");
            }
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void aNewDictionaryAppearingAfterPreviewInvalidatesTheFrozenCreation(boolean currentRead) {
        ProjectImportDefinition source = catalogSource("new-catalog", "D");
        Binding fresh = catalogBinding("new-catalog", "new-catalog", "NEW", "W");
        try (MockedStatic<SecurityMetadata> authorization = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertFalse(catalogProofs(List.of(source), List.of(fresh), currentRead).get(fresh.source()).existing());
            jdbc.update("insert into F_DATA_CATALOG (CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE) values ('new-catalog','tenant','L','D')");
            Map<TypedKey, BindingProof> proofs = catalogProofs(List.of(source), List.of(fresh), currentRead);
            Assertions.assertTrue(proofs.get(fresh.source()).existing()); Assertions.assertNotNull(proofs.get(fresh.source()).contentDigest());
            var preflight = new ProjectImportReferenceManagerImpl().convert(application(), List.of(source),
                    new net.locode.platform.application.dto.ProjectImportBindingIndex(List.of(fresh)),
                    (app, user, definitions, bindings) -> proofs, null);
            Assertions.assertFalse(preflight.canExecute());
            Assertions.assertTrue(preflight.diagnostics().stream().anyMatch(row -> "import.reference.binding_unverified".equals(row.code())));
        }
    }

    private Map<TypedKey, BindingProof> catalogProofs(List<ProjectImportDefinition> definitions, List<Binding> bindings, boolean currentRead) {
        UserInfo user = new UserInfo(); user.setUserCode("importer");
        if (!currentRead) return verifier.proveBindings(application(), user, definitions, bindings);
        var tx = new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.datasource.DataSourceTransactionManager(platform));
        return tx.execute(status -> ReflectionTestUtils.invokeMethod(verifier, "proveAuthorized", application(), definitions, bindings, user, true));
    }

    private static ProjectImportDefinition catalogSource(String code, String style) {
        return ProjectImportDefinition.of("catalog", JSONObject.of("catalogCode", code), "CURRENT", null, "TENANT", null,
                JSONObject.of("catalogCode", code, "catalogName", "Source dictionary", "topUnit", "source-tenant", "catalogStyle", style,
                        "catalogType", "L", "fieldDesc", JSONObject.of("dataValue", "Source values"), "dataDictionaries", JSONArray.of(
                                JSONObject.of("catalogCode", code, "dataCode", "source-entry", "dataValue", "Source value"))));
    }

    private static Binding catalogBinding(String source, String target, String mode, String access) {
        return new Binding(TypedKey.of("catalog", JSONObject.of("catalogCode", source)), TypedKey.of("catalog", JSONObject.of("catalogCode", target)),
                mode, access, "NEW".equals(mode) ? null : DIGEST);
    }

    @Test
    void importedTableDraftCanBeCreatedAndImportedAgainWithoutAFormalTarget() {
        associateTableService();
        Binding service = resource("service", "serviceId", "source-db", "target-db");
        Binding freshTable = new Binding(TypedKey.of("table", JSONObject.of("tableId", "source-table")),
                TypedKey.of("table", JSONObject.of("tableId", "target-table")), "NEW", "W", null);
        List<ProjectImportDefinition> definitions = List.of(tableService(), tableDraft(), tableBaseline(), apiTableReference());
        Map<TypedKey, BindingProof> proofs = verifier.proveAuthorized(application(), definitions, List.of(service, freshTable));
        BindingProof freshProof = proofs.get(freshTable.source());
        Assertions.assertTrue(proofs.get(service.source()).authorized());
        Assertions.assertEquals("W", proofs.get(service.source()).allowedAccess());
        Assertions.assertTrue(freshProof.authorized()); Assertions.assertTrue(freshProof.compatible());
        Assertions.assertFalse(freshProof.existing()); Assertions.assertTrue(freshProof.keyCapacityVerified());
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(tableService()), List.of(service, freshTable))
                .get(freshTable.source()).compatible(), "An out-of-package table has no draft to create");
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(tableService(), tableBaseline()), List.of(service, freshTable))
                .get(freshTable.source()).compatible(), "A formal-only source cannot create a draft");
        insertTargetTableDraft();
        Binding existingTable = new Binding(freshTable.source(), freshTable.target(), "EXISTING", "W", DIGEST);
        BindingProof repeated = verifier.proveAuthorized(application(), definitions, List.of(service, existingTable)).get(existingTable.source());
        Assertions.assertTrue(repeated.existing()); Assertions.assertTrue(repeated.authorized());
        Assertions.assertTrue(repeated.compatible(), "A source draft updates the actual draft even when its source includes a formal baseline");
        Assertions.assertEquals("W", repeated.allowedAccess()); Assertions.assertNotNull(repeated.contentDigest());
        List<ProjectImportDefinition> explicitFormal = new ArrayList<>(definitions); explicitFormal.add(erMetadataReference());
        Assertions.assertFalse(verifier.proveAuthorized(application(), explicitFormal, List.of(service, existingTable)).get(existingTable.source()).compatible(),
                "An ER metadata reference still requires actual formal metadata when the same key also has an imported draft");
        jdbc.update("delete from F_APPLICATION_RESOURCES where RESOURCE_ID='target-db'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), definitions, List.of(service, existingTable)).get(existingTable.source()).authorized());
        jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','W')");
        jdbc.update("update F_DATA_SERVICE set TOP_UNIT='foreign' where SERVICE_ID='target-db'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), definitions, List.of(service, existingTable)).get(existingTable.source()).authorized());
    }

    @Test
    void formalOnlyTableSourceStillRequiresAnExactActualFormalBaseline() {
        associateTableService(); insertTargetTableDraft();
        Binding service = resource("service", "serviceId", "source-db", "target-db");
        Binding table = new Binding(TypedKey.of("table", JSONObject.of("tableId", "source-table")),
                TypedKey.of("table", JSONObject.of("tableId", "target-table")), "EXISTING", "R", DIGEST);
        List<ProjectImportDefinition> definitions = List.of(tableService(), tableBaseline());
        List<ProjectImportDefinition> mixedWithEr = List.of(tableService(), tableDraft(), tableBaseline(), erMetadataReference());
        BindingProof draftOnly = verifier.proveAuthorized(application(), definitions, List.of(service, table)).get(table.source());
        Assertions.assertTrue(draftOnly.authorized()); Assertions.assertFalse(draftOnly.compatible());
        Assertions.assertFalse(verifier.proveAuthorized(application(), mixedWithEr, List.of(service, table)).get(table.source()).compatible());
        jdbc.update("insert into F_META_TABLE (TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE) values ('target-table','target-db','PHYSICAL_TABLE','T')");
        jdbc.update("insert into F_META_COLUMN (TABLE_ID,COLUMN_NAME,COLUMN_TYPE,FIELD_TYPE,COLUMN_LENGTH,SCALE,PRIMARY_KEY,MANDATORY) values ('target-table','CODE','VARCHAR','string',64,0,?,?)", false, true);
        BindingProof matching = verifier.proveAuthorized(application(), definitions, List.of(service, table)).get(table.source());
        Assertions.assertTrue(matching.authorized()); Assertions.assertTrue(matching.compatible());
        Assertions.assertTrue(verifier.proveAuthorized(application(), mixedWithEr, List.of(service, table)).get(table.source()).compatible());
        jdbc.update("update F_META_COLUMN set COLUMN_LENGTH=32 where TABLE_ID='target-table' and COLUMN_NAME='CODE'");
        Assertions.assertFalse(verifier.proveAuthorized(application(), definitions, List.of(service, table)).get(table.source()).compatible());
        Assertions.assertFalse(verifier.proveAuthorized(application(), mixedWithEr, List.of(service, table)).get(table.source()).compatible());
    }

    private void associateTableService() {
        jdbc.update("insert into F_DATA_SERVICE (SERVICE_ID,TOP_UNIT,SERVICE_TYPE) values ('target-db','tenant','D')");
        jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID,TOP_UNIT,RESOURCE_ID,RESOURCE_TYPE,ASSOCIATION_TYPE) values ('B','tenant','target-db','1','W')");
    }
    private void insertTargetTableDraft() {
        jdbc.update("insert into F_TABLE_STRUCT (TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_TYPE,PUBLISH_STATUS,COLUMN_FIELD_JSON) values ('target-table','target-db','CURRENT_DRAFT','T','N','{}')");
    }
    private static ProjectImportDefinition tableService() {
        return ProjectImportDefinition.of("service", JSONObject.of("serviceId", "source-db"), "CURRENT", null, "TENANT", null,
                JSONObject.of("serviceId", "source-db", "serviceType", "D"));
    }
    private static ProjectImportDefinition tableDraft() {
        return ProjectImportDefinition.of("table", JSONObject.of("tableId", "source-table"), "DRAFT", null, "PROJECT", "table",
                JSONObject.of("tableId", "source-table", "serviceId", "source-db", "tableName", "SOURCE_DRAFT", "tableType", "T", "metadataJson", new JSONObject()));
    }
    private static ProjectImportDefinition tableBaseline() {
        return ProjectImportDefinition.of("table", JSONObject.of("tableId", "source-table"), "FORMAL_BASELINE", null, "PROJECT", "table",
                JSONObject.of("tableId", "source-table", "serviceId", "source-db", "tableName", "PHYSICAL_TABLE", "tableType", "T", "columns", List.of(
                        JSONObject.of("columnName", "CODE", "columnType", "VARCHAR", "fieldType", "string", "columnLength", 64, "scale", 0, "primaryKey", false, "mandatory", true))));
    }
    private static ProjectImportDefinition apiTableReference() {
        return ProjectImportDefinition.of("api", JSONObject.of("optApiId", "source-api"), "DRAFT", null, "PROJECT", "api",
                JSONObject.of("optApiId", "source-api", "applicationId", "source-project", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                        JSONObject.of("id", "query-node", "type", "query", "callParams", JSONObject.of("tableId", "source-table"))))));
    }
    private static ProjectImportDefinition erMetadataReference() {
        JSONObject design = JSONObject.of("format", "unified", "tables", JSONArray.of(JSONObject.of("id", "canvas-table", "sources", JSONObject.of(
                "draft", JSONObject.of("id", "source-table"), "metadata", JSONObject.of("id", "source-table")))));
        return ProjectImportDefinition.of("document", JSONObject.of("docId", "source-er"), "CURRENT", null, "PROJECT", "tableDesign",
                JSONObject.of("docId", "source-er", "docType", "tableDesign", "docContent", design.toJSONString()));
    }

    private void injectNative(String field, BaseDaoImpl<?, ?> dao) { dao.setDataSource(platform); ReflectionTestUtils.setField(nativeTargets, field, dao); }
    private void inject(String field, BaseDaoImpl<?, ?> dao) { dao.setDataSource(platform); if (!"modules".equals(field)) ReflectionTestUtils.setField(verifier, field, dao); if (Set.of("applications", "modules", "resources").contains(field)) ReflectionTestUtils.setField(nativeTargets, field, dao); }
    private static ApplicationInfo application() { ApplicationInfo value = new ApplicationInfo(); value.setApplicationId("B"); value.setTopUnit("tenant"); value.setProjectIdentity("B".repeat(22)); return value; }
    private static ProjectImportDefinition module(String id, String type) { return ProjectImportDefinition.of("module", JSONObject.of("moduleId", id), "CURRENT", null, "PROJECT", null, JSONObject.of("moduleId", id, "moduleType", type)); }
    private static Binding fresh(String source, String target) { return new Binding(TypedKey.of("module", JSONObject.of("moduleId", source)), TypedKey.of("module", JSONObject.of("moduleId", target)), "NEW", "W", null); }
    private static Binding existing(String kind, String field, String source, String target) { return new Binding(TypedKey.of(kind, JSONObject.of(field, source)), TypedKey.of(kind, JSONObject.of(field, target)), "EXISTING", "R", DIGEST); }
    private static Binding resource(String kind, String field, String source, String target) { return new Binding(TypedKey.of(kind, JSONObject.of(field, source)), TypedKey.of(kind, JSONObject.of(field, target)), "RESOURCE", "R", DIGEST); }

    private void createEntityTable(Class<?> type, String table, String insensitiveKey) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == Long.class || field.getType() == long.class ? "BIGINT" : field.getType() == Integer.class ? "INT"
                    : field.getType() == Boolean.class || field.getType() == boolean.class ? "BOOLEAN"
                    : java.util.Date.class.isAssignableFrom(field.getType()) ? "TIMESTAMP" : field.getType() == JSONObject.class ? "CLOB" : "VARCHAR(1024)";
            if (column.name().equalsIgnoreCase(insensitiveKey)) sqlType = "VARCHAR_IGNORECASE(64) PRIMARY KEY";
            columns.add(column.name() + " " + sqlType);
        }
        jdbc.execute("CREATE TABLE " + table + " (" + String.join(",", columns) + ")");
    }
    private static class CountingDataSource extends DelegatingDataSource {
        final AtomicInteger domainQueries = new AtomicInteger();
        CountingDataSource(SingleConnectionDataSource delegate) { super(delegate); }
        @Override public Connection getConnection() throws SQLException { return counted(super.getConnection()); }
        @Override public Connection getConnection(String username, String password) throws SQLException { return counted(super.getConnection(username, password)); }
        private Connection counted(Connection connection) {
            return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(), new Class<?>[]{Connection.class}, (proxy, method, args) -> {
                if ("prepareStatement".equals(method.getName()) && args != null && args[0] instanceof String sql
                        && sql.toLowerCase(java.util.Locale.ROOT).startsWith("select") && (sql.toLowerCase(java.util.Locale.ROOT).contains("f_module_info")
                        || sql.toLowerCase(java.util.Locale.ROOT).contains("planned_collision") || sql.toLowerCase(java.util.Locale.ROOT).contains("having count(*)>1"))) domainQueries.incrementAndGet();
                try { return method.invoke(connection, args); }
                catch (InvocationTargetException error) { throw error.getCause(); }
            });
        }
    }
}
