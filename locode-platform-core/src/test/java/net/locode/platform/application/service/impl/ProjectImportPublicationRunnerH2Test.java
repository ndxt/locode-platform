package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationImportSessionDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationImportSession;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowDefine;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

class ProjectImportPublicationRunnerH2Test {
    @Test
    void onlyWrittenDraftsAreQueuedAndDependenciesPublishBeforePages() {
        JSONObject plan = plan(); JSONArray queue = ProjectImportPublicationRunner.candidates(plan);
        Assertions.assertEquals(List.of("flow", "api", "page"), queue.stream().map(value -> ((JSONObject) value).getString("kind")).toList());
        Assertions.assertEquals(List.of("flow-new", "api-new", "page-new"), queue.stream().map(value -> ((JSONObject) value).getString("targetId")).toList());
    }

    @Test
    void failureRollsBackOnlyItsPublicationAndRetryPublishesRepairedDraftWithoutRepeatingSuccesses() {
        Environment env = new Environment();
        Mockito.doAnswer(call -> {
            env.base.jdbc.update("insert into TEST_PUBLICATIONS(TARGET_ID) values (?)", call.getArgument(0, String.class));
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "invalid API definition");
        }).when(env.apiPublisher).publishOptApiDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.runner.run(env.operation, env.base.user, false);
            JSONObject report = env.report();
            Assertions.assertEquals("PARTIAL", report.getString("state"));
            Assertions.assertEquals(2, report.getJSONObject("counts").getIntValue("succeeded"));
            Assertions.assertEquals(1, report.getJSONObject("counts").getIntValue("failed"));
            Assertions.assertEquals(List.of("flow-new", "page-new"), env.base.jdbc.queryForList("select TARGET_ID from TEST_PUBLICATIONS order by TARGET_ID", String.class));
            Assertions.assertEquals("invalid API definition", report.getJSONArray("results").getJSONObject(1).getString("message"));
            Assertions.assertEquals("SUCCEEDED", env.operation.getOperationState(), "Publication failure cannot alter the successful import receipt");
            env.base.assertCounters(5, 7);

            env.runner.run(env.operation, env.base.user, false);
            Mockito.verify(env.apiPublisher).publishOptApiDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
            env.currentDigest = "b".repeat(64); // The developer repaired the failed draft before explicitly retrying.
            Mockito.doAnswer(call -> {
                env.base.jdbc.update("insert into TEST_PUBLICATIONS(TARGET_ID) values (?)", call.getArgument(0, String.class)); return null;
            }).when(env.apiPublisher).publishOptApiDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
            env.runner.run(env.operation, env.base.user, true);
            Assertions.assertEquals("COMPLETED", env.report().getString("state"));
            Assertions.assertEquals(3, env.base.jdbc.queryForObject("select count(*) from TEST_PUBLICATIONS", Integer.class));
            Mockito.verify(env.flowPublisher).publishFlowDef(Mockito.anyString(), Mockito.anyString());
            Mockito.verify(env.pagePublisher).publishPageDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
            env.base.assertCounters(6, 7);
            env.runner.run(env.operation, env.base.user, true);
            env.base.assertCounters(6, 7);
        }
    }

    @Test
    void automaticPublicationRejectsInterveningDraftChangesButExplicitRetryCanContinue() {
        Environment env = new Environment(); env.currentDigest = "b".repeat(64);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.runner.run(env.operation, env.base.user, false);
            Assertions.assertEquals(3, env.report().getJSONObject("counts").getIntValue("failed"));
            Mockito.verifyNoInteractions(env.pagePublisher, env.apiPublisher, env.flowPublisher);
            env.base.assertCounters(3, 7);
            env.runner.run(env.operation, env.base.user, true);
            Assertions.assertEquals(3, env.report().getJSONObject("counts").getIntValue("succeeded"));
            env.base.assertCounters(6, 7);
        }
    }

    @Test
    void laterProjectReplacementCannotBePublishedFromAnOldSession() {
        Environment env = new Environment();
        env.base.jdbc.update("update F_APPLICATION_INFO set GENERATION=8 where APPLICATION_ID='app'");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.runner.run(env.operation, env.base.user, true);
            Assertions.assertEquals(3, env.report().getJSONObject("counts").getIntValue("failed"));
            Mockito.verifyNoInteractions(env.pagePublisher, env.apiPublisher, env.flowPublisher);
        }
    }

    @Test
    void publicationQueueSharesTheDraftImportCommitAndSurvivesInterruptedPostCommitExecution() {
        Environment env = new Environment(false);
        TransactionTemplate transaction = new TransactionTemplate(env.base.transactions);
        Assertions.assertThrows(IllegalStateException.class, () -> transaction.executeWithoutResult(status -> {
            env.runner.prepare(env.operation, env.base.user);
            throw new IllegalStateException("rollback draft import");
        }));
        Assertions.assertNull(env.report());
        Assertions.assertEquals(0L, env.sessions.getObjectById("session").getSessionRevision());
        transaction.executeWithoutResult(status -> env.runner.prepare(env.operation, env.base.user));
        Assertions.assertEquals(3, env.report().getJSONObject("counts").getIntValue("pending"));
        Mockito.verifyNoInteractions(env.pagePublisher, env.apiPublisher, env.flowPublisher);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            env.runner.run(env.operation, env.base.user, false);
            Assertions.assertEquals(3, env.report().getJSONObject("counts").getIntValue("succeeded"));
        }
    }

    @Test
    void readingOrResumingAnOperationWithoutAPublicationQueueDoesNotCreateOne() {
        Environment env = new Environment(false);
        env.runner.run(env.operation, env.base.user, false);
        Assertions.assertNull(env.report());
        Mockito.verifyNoInteractions(env.pagePublisher, env.apiPublisher, env.flowPublisher);
        Assertions.assertEquals(0L, env.sessions.getObjectById("session").getSessionRevision());
    }

    private static JSONObject plan() {
        JSONArray actions = new JSONArray(), bindings = new JSONArray();
        for (String kind : List.of("page", "api", "flow", "ontology", "table")) {
            String field = switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; case "ontology" -> "ontologyId"; default -> "tableId"; };
            JSONObject source = JSONObject.of("kind", kind, "key", JSONObject.of(field, kind + "-source"));
            JSONObject target = JSONObject.of("kind", kind, "key", JSONObject.of(field, kind + "-new"));
            actions.add(JSONObject.of("sourceKey", source, "decision", "api".equals(kind) ? "UPDATE" : "CREATE"));
            bindings.add(JSONObject.of("source", source, "target", target));
        }
        for (String decision : List.of("REUSE", "KEEP_TARGET", "SKIP")) {
            JSONObject source = JSONObject.of("kind", "page", "key", JSONObject.of("pageId", decision));
            actions.add(JSONObject.of("sourceKey", source, "decision", decision));
            bindings.add(JSONObject.of("source", source, "target", source));
        }
        return JSONObject.of("actions", actions, "bindings", bindings);
    }

    private static final class Environment {
        final ProjectWriteGateManagerH2Test.Environment base = new ProjectWriteGateManagerH2Test.Environment();
        final ApplicationImportSessionDao sessions = new ApplicationImportSessionDao();
        final ProjectImportPublicationRunner runner = new ProjectImportPublicationRunner();
        final PageDefineManager pagePublisher = Mockito.mock(PageDefineManager.class);
        final OptApiInfoManager apiPublisher = Mockito.mock(OptApiInfoManager.class);
        final FlowDefine flowPublisher = Mockito.mock(FlowDefine.class);
        final ApplicationVersionOperation operation = new ApplicationVersionOperation();
        String currentDigest = "a".repeat(64);
        Environment() { this(true); }
        Environment(boolean prepareQueue) {
            ProjectWriteGateManagerH2Test.schema(base.jdbc, ApplicationImportSession.class);
            base.jdbc.execute("create table TEST_PUBLICATIONS(TARGET_ID varchar(64) primary key)");
            sessions.setDataSource(base.applications.getDataSource());
            ApplicationInfo app = base.applications.getObjectById("app");
            ApplicationImportSession session = new ApplicationImportSession(); session.setSessionId("session"); session.setApplicationId("app");
            session.setTopUnit(app.getTopUnit()); session.setProjectIdentity(app.getProjectIdentity()); session.setCreator(base.user.getUserCode());
            session.setSessionState("METADATA_VERIFIED"); session.setSessionRevision(0L); session.setContextJson(JSONObject.of("activeOperationId", "operation", "activeStage", "IMPORT_CONTENT"));
            session.setPlanJson(new JSONObject()); session.setResultJson(new JSONObject()); session.setCreateTime(new Date()); session.setLastUpdateTime(new Date());
            sessions.saveNewObject(session);
            operation.setOperationId("operation"); operation.setApplicationId("app"); operation.setProjectIdentity(app.getProjectIdentity());
            operation.setOperationState("SUCCEEDED"); operation.setOperationPhase("COMPLETED");
            operation.setFrozenInputJson(JSONObject.of("sessionId", "session", "stage", "IMPORT_CONTENT", "applyPlan", plan(), "sourceProjectIdentity", "S".repeat(22)));
            operation.setResultJson(JSONObject.of("generation", "7", "projectRevision", "3"));
            ApplicationImportMappingDao mappings = Mockito.mock(ApplicationImportMappingDao.class);
            List<ApplicationImportMapping> rows = new ArrayList<>();
            for (Object value : ProjectImportPublicationRunner.candidates(plan())) {
                JSONObject row = (JSONObject) value; ApplicationImportMapping mapping = new ApplicationImportMapping();
                mapping.setObjectKind(row.getString("kind")); mapping.setSourceKeyJson(row.getJSONObject("sourceKey").getJSONObject("key").toJSONString());
                mapping.setTargetKeyJson(row.getJSONObject("targetKey").getJSONObject("key").toJSONString()); mapping.setLastOperationId("operation");
                mapping.setLastImportedTargetDigest(currentDigest); rows.add(mapping);
            }
            Mockito.when(mappings.listMappingsBySource(Mockito.any(), Mockito.anyString(), Mockito.anyList())).thenReturn(rows);
            ProjectImportNativeTargetLoader targets = Mockito.mock(ProjectImportNativeTargetLoader.class);
            Mockito.when(targets.loadNativeTargets(Mockito.any(), Mockito.anyList(), Mockito.eq(true))).thenAnswer(call -> {
                TypedKey key = ((List<TypedKey>) call.getArgument(1)).get(0);
                return Map.of(key, new ProjectImportNativeTargetLoader.NativeTarget(key, true, true, true, false, "W", currentDigest, List.of(), false));
            });
            PageDraftDao pages = Mockito.mock(PageDraftDao.class); PageDraft page = new PageDraft(); page.setApplicationId("app"); page.setPageId("page-new"); page.setPageName("Imported page");
            Mockito.when(pages.getObjectById("page-new")).thenReturn(page);
            OptApiDraftDao apis = Mockito.mock(OptApiDraftDao.class); OptApiDraft api = new OptApiDraft(); api.setApplicationId("app"); api.setOptApiId("api-new"); api.setOptName("Imported API");
            Mockito.when(apis.getObjectById("api-new")).thenReturn(api);
            FlowInfo flow = new FlowInfo(); flow.setApplicationId("app"); flow.setFlowCode("flow-new"); flow.setFlowVersion(0); flow.setFlowName("Imported flow");
            Mockito.when(flowPublisher.getFlowInfo("flow-new", 0)).thenReturn(flow);
            Mockito.when(flowPublisher.publishFlowDef(Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
                base.jdbc.update("insert into TEST_PUBLICATIONS(TARGET_ID) values (?)", call.getArgument(0, String.class)); return 1;
            });
            Mockito.when(pagePublisher.publishPageDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
                base.jdbc.update("insert into TEST_PUBLICATIONS(TARGET_ID) values (?)", call.getArgument(0, String.class)); return null;
            });
            Mockito.when(apiPublisher.publishOptApiDraft(Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
                base.jdbc.update("insert into TEST_PUBLICATIONS(TARGET_ID) values (?)", call.getArgument(0, String.class)); return null;
            });
            Map.ofEntries(Map.entry("applications", base.applications), Map.entry("sessions", sessions), Map.entry("transactions", base.transactions), Map.entry("gate", base.gate),
                    Map.entry("mappings", mappings), Map.entry("targets", targets), Map.entry("pages", pages), Map.entry("apis", apis),
                    Map.entry("pagePublisher", pagePublisher), Map.entry("apiPublisher", apiPublisher), Map.entry("flowPublisher", flowPublisher))
                    .forEach((field, value) -> ReflectionTestUtils.setField(runner, field, value));
            if (prepareQueue) new TransactionTemplate(base.transactions).executeWithoutResult(status -> runner.prepare(operation, base.user));
        }
        JSONObject report() { return sessions.getObjectById("session").getResultJson().getJSONObject("publication"); }
    }
}
