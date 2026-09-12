package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.binding.*;
import net.locode.platform.ontology.dao.*;
import net.locode.platform.ontology.service.*;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.validation.*;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.resource.dao.*;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;
import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** Stage5 DDE source templates -> ontology cycle. Isolated source/auth stubs; real validators and persistence. */
class OntologyStage5IntegrationTest {
    private static final List<String> TABLES = List.of("F_ONTOLOGY_DEPENDENCY", "F_ONTOLOGY_ACTION_INDEX",
            "F_ONTOLOGY_OBJECT_INDEX", "F_ONTOLOGY_DEFINE", "F_APPLICATION_DOCUMENT", "F_MODULE_INFO");
    private static void wire(Object target, String name, Object value) { ReflectionTestUtils.setField(target, name, value); }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void stage5CandidatePublishContextDriftAndImpact(boolean mysql) throws Exception {
        String url = System.getenv("ONTOLOGY_TEST_MYSQL_URL");
        Assumptions.assumeTrue(!mysql || (url != null && url.matches("jdbc:mysql://[^/]+/test(?:\\?.*)?")));
        JSONObject fixture;
        try (var input = getClass().getResourceAsStream("/ontology/stage5-integration-pilot.json")) {
            fixture = JSONObject.parseObject(new String(Objects.requireNonNull(input).readAllBytes(), StandardCharsets.UTF_8));
        }
        Path stage5 = Path.of("../document/BestPractice/阶段5-流程业务集成");
        for (JSONObject source : fixture.getJSONArray("sourceManifest").toJavaList(JSONObject.class)) {
            byte[] bytes = Files.readAllBytes(stage5.resolve(source.getString("path")));
            String hash = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));
            Assertions.assertEquals(source.getString("sha256"), hash, "Stage5 source changed; review fixture mappings");
        }
        JSONObject candidate = fixture.getJSONObject("candidate");
        String appId = fixture.getString("applicationId"), module = fixture.getString("moduleId");
        String tenant = candidate.getJSONObject("scope").getString("topUnit");
        String user = "automated-test-only";
        try (HikariDataSource pool = new HikariDataSource()) {
            pool.setJdbcUrl(mysql ? url : "jdbc:h2:mem:business_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
            pool.setUsername(mysql ? System.getenv("ONTOLOGY_TEST_MYSQL_USER") : "sa");
            pool.setPassword(mysql ? System.getenv("ONTOLOGY_TEST_MYSQL_PASSWORD") : "");
            pool.setMaximumPoolSize(2); pool.setMinimumIdle(0);
            DataSource ds = OntologyPersistenceIntegrationTest.prefixed(pool,
                    "ont_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8) + "_");
            JdbcTemplate jdbc = new JdbcTemplate(ds);
            try {
                jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(64) primary key)");
                jdbc.update("insert into F_MODULE_INFO values (?)", module);
                jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), MODULE_ID varchar(64), DOC_TYPE varchar(32), DOC_NAME varchar(64), DOC_SUMMARY varchar(200), DOC_CONTENT longtext, IS_DELETED char(1) default 'F', CREATOR varchar(32), CREATE_TIME timestamp, LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
                String ddl = Files.readString(Path.of("../document/sql/p10_create_f_ontology.sql")).replaceAll("(?m)^--.*$", "");
                for (String sql : ddl.split(";")) { if (!sql.isBlank()) { jdbc.execute(sql); } }
                var docs = new ApplicationDocumentManagerImpl();
                wire(docs, "applicationDocumentDao", OntologyPersistenceIntegrationTest.dao(new ApplicationDocumentDao(), ds));
                var store = new OntologyDraftStore(); wire(store, "documentManager", OntologyWorkspaceFixture.store(docs));
                var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
                tx.execute(s -> OntologyWorkspaceFixture.saveSource(docs, appId, module, fixture.getJSONObject("sourceDesign").toJSONString(), user));

                // Only external persistence/auth is stubbed: adapters, all validators and drift run real code.
                Map<String, OptApiInfo> apiFacts = new HashMap<>();
                for (Object value : fixture.getJSONObject("sources").getJSONArray("apis")) {
                    JSONObject fact = (JSONObject) value;
                    OptApiInfo api = new OptApiInfo(); api.setOptApiId(fact.getString("id"));
                    api.setOptName(fact.getString("name")); api.setApplicationId(appId); api.setModuleId(appId + "_common");
                    api.setTaskType(fact.getString("taskType")); api.setOptStatus("N"); api.setDeleted(false);
                    api.setPublishTime(new Date(fact.getLongValue("publishTime"))); api.setExtProps(fact.getJSONObject("contract"));
                    api.setDataOptDescJson(JSONObject.parseObject(Files.readString(stage5.resolve(fact.getString("template")))));
                    apiFacts.put(api.getOptApiId(), api);
                }
                var apiDao = Mockito.mock(OptApiInfoDao.class);
                Mockito.when(apiDao.getObjectById(Mockito.anyString())).thenAnswer(c -> apiFacts.get(c.getArgument(0)));
                Mockito.when(apiDao.getApiPublishTime(Mockito.anyString())).thenAnswer(c -> {
                    OptApiInfo api = apiFacts.get(c.getArgument(0)); return api == null ? null : api.getPublishTime();
                });
                var dde = new DdeOntologyBindingAdapter(); wire(dde, "optApiInfoDao", apiDao); wire(dde, "contractMapper", new DdeActionContractMapper());
                var pageDao = Mockito.mock(PageDefineDao.class);
                for (Object value : fixture.getJSONObject("sources").getJSONArray("pages")) {
                    JSONObject fact = (JSONObject) value; PageDefine page = new PageDefine();
                    page.setPageId(fact.getString("id")); page.setApplicationId(appId); page.setDeleted(false);
                    Mockito.when(pageDao.getObjectById(page.getPageId())).thenReturn(page);
                }
                var pages = new PageOntologyBindingAdapter(); wire(pages, "pageDefineDao", pageDao);
                var flowDao = Mockito.mock(FlowInfoDao.class);
                var workflows = new WorkflowOntologyBindingAdapter(); wire(workflows, "flowInfoDao", flowDao);
                var access = Mockito.mock(OntologyAccess.class);
                ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(appId); app.setTopUnit(tenant);
                Mockito.when(access.requireModule(appId, module, true)).thenReturn(app);
                Mockito.when(access.requireModule(appId, module)).thenReturn(app);
                Mockito.when(access.currentUser()).thenReturn(user);
                var scope = new OntologySourceScope(); wire(scope, "documents", docs); wire(scope, "apis", apiDao);
                wire(scope, "pages", pageDao); wire(scope, "flows", flowDao); wire(scope, "access", access);
                var implementation = new ImplementationValidator(); wire(implementation, "ddeOntologyBindingAdapter", dde);
                wire(implementation, "pageOntologyBindingAdapter", pages); wire(implementation, "workflowOntologyBindingAdapter", workflows);
                var validation = new OntologyValidationService(); wire(validation, "definitionSchemaValidator", new DefinitionSchemaValidator());
                wire(validation, "referenceValidator", new ReferenceValidator()); wire(validation, "semanticGraphValidator", new SemanticGraphValidator());
                wire(validation, "crossArtifactValidator", new CrossArtifactValidator()); wire(validation, "implementationValidator", implementation);
                wire(validation, "policyValidator", new PolicyValidator()); wire(validation, "sourceScope", scope);
                var drift = new OntologyDriftDetector(); wire(drift, "documentManager", docs);
                wire(drift, "metaTableDao", Mockito.mock(MetaTableDao.class)); wire(drift, "metaColumnDao", Mockito.mock(MetaColumnDao.class));
                wire(drift, "metaRelationDao", Mockito.mock(MetaRelationDao.class)); wire(drift, "ddeAdapter", dde); wire(drift, "workflowAdapter", workflows);
                var definitions = OntologyPersistenceIntegrationTest.dao(new OntologyDefineDao(), ds);
                var dependencies = OntologyPersistenceIntegrationTest.dao(new OntologyDependencyDao(), ds);
                var manager = new OntologyManagerImpl(); wire(manager, "draftStore", store); wire(manager, "ontologyDefineDao", definitions);
                wire(manager, "objectIndexDao", OntologyPersistenceIntegrationTest.dao(new OntologyObjectIndexDao(), ds));
                wire(manager, "actionIndexDao", OntologyPersistenceIntegrationTest.dao(new OntologyActionIndexDao(), ds));
                wire(manager, "dependencyDao", dependencies); wire(manager, "access", access); wire(manager, "ontologyValidationService", validation); wire(manager, "driftDetector", drift);

                var reverse = new MetaTableOntologyBindingAdapter(); wire(reverse, "documentManager", docs);
                wire(reverse, "metaTableDao", Mockito.mock(MetaTableDao.class)); wire(reverse, "metaColumnDao", Mockito.mock(MetaColumnDao.class));
                wire(reverse, "dataDictionaryDao", Mockito.mock(DataDictionaryDao.class));
                JSONObject inferred = reverse.buildTableCandidates(appId, module, "stage5TestDb");
                Assertions.assertEquals(3, inferred.getJSONArray("objects").size());
                Assertions.assertTrue(inferred.getJSONObject("provenance").toJSONString().contains("inferred"));
                // Candidate mappings are pending business review in the committed fixture.
                tx.execute(s -> manager.saveDraft(appId, module, null, candidate, 0, user));
                Assertions.assertThrows(ObjectException.class, () -> tx.execute(s -> manager.publishOntology(appId, module, user)));

                JSONObject reviewed = JSONObject.parseObject(candidate.toJSONString());
                for (Object category : reviewed.getJSONObject("provenance").values()) {
                    for (Object item : ((JSONObject) category).values()) {
                        ((JSONObject) item).put("status", "verified"); ((JSONObject) item).put("verifiedBy", user);
                    }
                }
                // This template suite has no confirmed business lifecycle or Agent-executable commands.
                Assertions.assertNull(reviewed.getJSONArray("lifecycles"));
                JSONObject invalidRead = JSONObject.parseObject(reviewed.toJSONString());
                invalidRead.getJSONArray("actions").getJSONObject(0).put("kind", "query");
                invalidRead.getJSONArray("actions").getJSONObject(0).put("effects", new JSONArray().fluentAdd(
                        new JSONObject().fluentPut("kind", "property").fluentPut("property", "instState")));
                Assertions.assertTrue(implementation.validate(invalidRead).stream()
                        .anyMatch(d -> "ONT-IMPL-403".equals(d.getCode())));
                JSONObject group = new JSONObject().fluentPut("actions", reviewed.remove("actions"));
                tx.execute(s -> manager.saveDraft(appId, module, null, reviewed, 1, user));
                tx.execute(s -> manager.saveDraft(appId, module, "commands", group, 0, user));
                var diagnostics = validation.validate(store.getMergedDraft(appId, module));
                Assertions.assertFalse(validation.hasBlockingError(diagnostics), () -> JSONObject.toJSONString(diagnostics));
                var stage = tx.execute(s -> manager.stageDraft(appId, module, store.getRevisions(appId, module)));
                tx.execute(s -> manager.approveDraft(appId, module, stage.getString("reviewId"),
                        stage.getString("contentHash"), "Integration fixture design reviewed; not a business sign-off"));
                ObjectException warning = Assertions.assertThrows(ObjectException.class,
                        () -> tx.execute(s -> manager.publishOntology(appId, module, user)));
                JSONObject receipt = (JSONObject) warning.getObjectData();
                String token = receipt.getString("confirmationToken"); Assertions.assertNotNull(token);
                var published = tx.execute(s -> manager.publishOntology(appId, module, user, token));
                Assertions.assertEquals(1, published.getVersion());
                var impact = new OntologyImpactService(); wire(impact, "ontologyDefineDao", definitions);
                wire(impact, "dependencyDao", dependencies); wire(impact, "access", access);
                Assertions.assertTrue(impact.impactOfSource(published.getOntologyId(), "dde-api", "stage5.appendLog").toJSONString().contains("appendLog"));
                Assertions.assertFalse(impact.impactOfSource(published.getOntologyId(), "column", "stage5TestDb:biz_flow_info.INST_STATE").isEmpty());
                var contextPolicy = new OntologyContextPolicy(); wire(contextPolicy, "access", access);
                var context = new OntologyContextService(); wire(context, "ontologyManager", manager); wire(context, "contextPolicy", contextPolicy);
                try (var roles = Mockito.mockStatic(SecurityMetadata.class)) {
                    roles.when(() -> SecurityMetadata.getUserRolesByTopUnit(tenant, user)).thenReturn(List.of("stage5-reader"));
                    JSONObject full = context.full(published.getOntologyId(), "flowInfo"); Assertions.assertNotNull(full);
                    Assertions.assertFalse(full.toJSONString().contains("appendLog"));
                    JSONObject taskContext = context.full(published.getOntologyId(), "flowTask");
                    Assertions.assertNotNull(taskContext);
                    Assertions.assertFalse(taskContext.toJSONString().contains("optParams"), "Hidden properties must not reach context");
                    roles.when(() -> SecurityMetadata.getUserRolesByTopUnit(tenant, user)).thenReturn(List.of());
                    Assertions.assertNull(context.full(published.getOntologyId(), "flowInfo"));
                }
                OptApiInfo savedApi = apiFacts.remove("stage5.appendLog");
                Assertions.assertTrue(validation.hasBlockingError(validation.validate(store.getMergedDraft(appId, module))));
                Assertions.assertThrows(ObjectException.class, () -> tx.execute(s -> manager.publishOntology(appId, module, user)));
                apiFacts.put(savedApi.getOptApiId(), savedApi);
                JSONObject changedDesign = JSONObject.parseObject(fixture.getJSONObject("sourceDesign").toJSONString());
                for (Object t : changedDesign.getJSONArray("tables")) {
                    JSONObject table = (JSONObject) t;
                    if ("biz_flow_info".equals(table.getString("tableName"))) {
                        table.getJSONObject("sources").getJSONObject("physical").getJSONArray("columns")
                                .removeIf(c -> "INST_STATE".equals(((JSONObject) c).getString("name")));
                    }
                }
                tx.execute(s -> OntologyWorkspaceFixture.saveSource(docs, appId, module, changedDesign.toJSONString(), user));
                var broken = drift.detectSnapshot(appId, module, store.getMergedDraft(appId, module));
                Assertions.assertTrue(broken.stream().anyMatch(d -> "error".equals(d.getSeverity()) && d.getPath().contains("instState")));
                Assertions.assertThrows(ObjectException.class, () -> tx.execute(s -> manager.publishOntology(appId, module, user)));
                Assertions.assertEquals(1, definitions.getLatestPublished(published.getOntologyId()).getVersion());

            } finally { for (String table : TABLES) { jdbc.execute("drop table if exists " + table); } }
        }
    }
}
