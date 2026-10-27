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
        createEntityTable(TableStruct.class, "F_TABLE_STRUCT", "TABLE_ID");
        createEntityTable(MetaTable.class, "F_META_TABLE", "TABLE_ID");
        createEntityTable(MetaColumn.class, "F_META_COLUMN", null);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY) values ('B','tenant','T',?)", "B".repeat(22));
        verifier = new ProjectImportBindingVerifierImpl();
        nativeTargets = new ProjectImportNativeTargetLoader(); ReflectionTestUtils.setField(verifier, "nativeTargets", nativeTargets);
        ReflectionTestUtils.setField(verifier, "nativeReceipts", new ProjectImportNativeReceiptVerifier());
        net.locode.platform.page.dao.PageDraftDao pageDrafts = new net.locode.platform.page.dao.PageDraftDao(); pageDrafts.setDataSource(platform); ReflectionTestUtils.setField(nativeTargets, "pageDrafts", pageDrafts);
        net.locode.platform.page.dao.PageDefineDao pages = new net.locode.platform.page.dao.PageDefineDao(); pages.setDataSource(platform); ReflectionTestUtils.setField(nativeTargets, "pages", pages);
        inject("applications", new ApplicationInfoDao()); inject("modules", new ModuleInfoDao()); inject("resources", new ApplicationResourcesDao());
        inject("services", new DataServiceDao()); inject("formulas", new RoleFormulaDao());
        inject("catalogs", new DataCatalogDao()); inject("dictionaries", new DataDictionaryDao());
        injectNative("tableDrafts", new TableStructDao()); injectNative("tables", new MetaTableDao()); injectNative("columns", new MetaColumnDao());
    }

    @AfterEach
    void close() { if (raw != null) raw.destroy(); }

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
        Binding bound = new Binding(TypedKey.of("page", JSONObject.of("pageId", "source-external")), TypedKey.of("page", JSONObject.of("pageId", "target-page")), "EXISTING", "R", DIGEST, Map.of());
        BindingProof proof = verifier.proveAuthorized(application(), List.of(), List.of(bound)).get(bound.source());
        Assertions.assertTrue(proof.existing(), "Actual target must exist"); Assertions.assertTrue(proof.authorized(), "Actual tenant and application must authorize the target"); Assertions.assertTrue(proof.compatible(), "Only the explicit existing target is compatible without a packaged source definition");
        Binding foreign = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "foreign-page")), "EXISTING", "R", DIGEST, Map.of());
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(foreign)).get(bound.source()).authorized());
        Binding missing = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "missing-page")), "EXISTING", "R", DIGEST, Map.of());
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(missing)).get(bound.source()).existing());
        Binding invented = new Binding(bound.source(), TypedKey.of("page", JSONObject.of("pageId", "new-page")), "NEW", "W", null, Map.of());
        Assertions.assertFalse(verifier.proveAuthorized(application(), List.of(), List.of(invented)).get(bound.source()).compatible());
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
        Binding page = new Binding(TypedKey.of("page", JSONObject.of("pageId", "source-page")), TypedKey.of("page", JSONObject.of("pageId", "target-page")), "NEW", "W", null, Map.of());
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
    void importedTableDraftCanBeCreatedAndImportedAgainWithoutAFormalTarget() {
        associateTableService();
        Binding service = resource("service", "serviceId", "source-db", "target-db");
        Binding freshTable = new Binding(TypedKey.of("table", JSONObject.of("tableId", "source-table")),
                TypedKey.of("table", JSONObject.of("tableId", "target-table")), "NEW", "W", null, Map.of());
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
        Binding existingTable = new Binding(freshTable.source(), freshTable.target(), "EXISTING", "W", DIGEST, Map.of());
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
                TypedKey.of("table", JSONObject.of("tableId", "target-table")), "EXISTING", "R", DIGEST, Map.of());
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
    private static Binding fresh(String source, String target) { return new Binding(TypedKey.of("module", JSONObject.of("moduleId", source)), TypedKey.of("module", JSONObject.of("moduleId", target)), "NEW", "W", null, Map.of()); }
    private static Binding existing(String kind, String field, String source, String target) { return new Binding(TypedKey.of(kind, JSONObject.of(field, source)), TypedKey.of(kind, JSONObject.of(field, target)), "EXISTING", "R", DIGEST, Map.of()); }
    private static Binding resource(String kind, String field, String source, String target) { return new Binding(TypedKey.of(kind, JSONObject.of(field, source)), TypedKey.of(kind, JSONObject.of(field, target)), "RESOURCE", "R", DIGEST, Map.of()); }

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
