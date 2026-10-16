package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.dde.service.impl.ApiMetaDataServiceImpl;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;

/** Real DTO, workspace transaction and API draft/formal persistence; no business resources. */
class WorkspaceApiJsonH2Test {
    private static JSONObject example() {
        return JSON.parseObject("{\"value\":\"sample\",\"optional\":null,\"nested\":{\"child\":null},"
                + "\"items\":[null,{\"item\":null}]}");
    }

    @Test
    void objectAndArrayExamplesKeepExplicitNullWhenDeserializedIntoDraftAndFormalDtos() {
        for (Object value : List.of(example(), JSONArray.of(null, example()))) {
            JSONObject payload = JSONObject.of("fakeData", value);
            String source = JSON.toJSONString(payload, JSONWriter.Feature.WriteMapNullValue);
            Assertions.assertEquals(value, JSON.parse(JSON.parseObject(source, OptApiDraft.class).getFakeData()));
            Assertions.assertEquals(value, JSON.parse(JSON.parseObject(source, OptApiInfo.class).getFakeData()));
        }
    }

    @Test
    void textExamplesAreNeverParsedOrReformattedAndEmptyTextStillClears() {
        for (String text : List.of("  {\"optional\": null}\r\n", "${response}", "plain text", "")) {
            JSONObject payload = JSONObject.of("fakeData", text);
            Assertions.assertEquals(text, payload.toJavaObject(OptApiDraft.class).getFakeData());
            Assertions.assertEquals(text, payload.toJavaObject(OptApiInfo.class).getFakeData());
        }
        Assertions.assertNull(JSONObject.of("fakeData", null).toJavaObject(OptApiDraft.class).getFakeData());
    }

    @Test
    void workspaceObjectSaveReadbackAndFormalPublicationKeepNestedNullMembers() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject draft = draft("workspace-api");
            WorkspaceSyncCommitCommand command = command(draft);
            environment.workspace.commit("app", command, environment.user);
            Assertions.assertTrue(environment.workspace.commit("app", command, environment.user)
                    .getBooleanValue("idempotentReplay"));
            assertStored(environment, "F_OPT_API_DRAFT", "workspace-api");
            OptApiDraft saved = environment.drafts.getObjectById("workspace-api");
            Assertions.assertEquals(example(), JSON.parse(saved.getFakeData()));
            JSONObject readback = environment.workspace.getContents("app", JSONArray.of(
                    JSONObject.of("remoteId", "workspace-api", "fileType", "api")))
                    .getJSONArray("items").getJSONObject(0).getJSONObject("draft");
            Assertions.assertEquals(example(), readback.getJSONObject("schemaProps")
                    .getJSONObject("gatewayEditorDocument").getJSONObject("meta").get("fakeData"));

            saved.getSchemaProps().getJSONObject("gatewayEditorDocument").put("updatedNull", null);
            environment.artifact("update", saved, true);
            assertStored(environment, "F_OPT_API_DRAFT", "workspace-api");
            assertStored(environment, "F_OPT_API_INFO", "workspace-api");
            Assertions.assertTrue(environment.definitions.getObjectById("workspace-api").getSchemaProps()
                    .getJSONObject("gatewayEditorDocument").containsKey("updatedNull"));
            Assertions.assertEquals(1, environment.jdbc.queryForObject("select count(*) from F_OPT_API_DRAFT", Integer.class));
        }
    }

    @Test
    void overlongWorkspaceAndNativeSavesReadBackTheSameSafeDescriptionAndPublishWithoutDrift() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject source = draft("long-description");
            String full = "a".repeat(255) + "😀more details";
            source.put("optDesc", full);
            JSONObject schema = source.getJSONObject("schemaProps");
            schema.put("meta", JSONObject.of("optDesc", full));
            schema.getJSONObject("gatewayEditorDocument").getJSONObject("meta").put("optDesc", full);
            String executableBefore = source.getJSONObject("dataOptDescJson").toJSONString();
            String metadataBefore = source.getJSONObject("extProps").toJSONString();
            WorkspaceSyncCommitCommand command = command(source);
            environment.workspace.commit("app", command, environment.user);
            Assertions.assertEquals(full, command.getOperations().get(0).getDraft().getString("optDesc"));
            OptApiDraft saved = environment.drafts.getObjectById("long-description");
            assertDescription(saved, "a".repeat(255));
            Assertions.assertEquals(executableBefore, saved.getDataOptDescJson().toJSONString());
            Assertions.assertEquals(metadataBefore, saved.getExtProps().toJSONString());
            JSONObject readback = environment.workspace.getContents("app", JSONArray.of(
                    JSONObject.of("remoteId", "long-description", "fileType", "api")))
                    .getJSONArray("items").getJSONObject(0).getJSONObject("draft");
            assertDescription(readback.toJavaObject(OptApiDraft.class), "a".repeat(255));
            saved.setOptDesc("😀".repeat(129));
            environment.artifact("update", saved, true);
            OptApiDraft after = environment.drafts.getObjectById("long-description");
            assertDescription(after, "😀".repeat(128));
            Assertions.assertEquals(ApiPublicationDigest.digest(after),
                    ApiPublicationDigest.digest(environment.definitions.getObjectById("long-description")));
            Assertions.assertEquals("😀".repeat(128), environment.raw("F_OPT_API_INFO", "opt_desc", "long-description"));
            Assertions.assertEquals(executableBefore, after.getDataOptDescJson().toJSONString());
            Assertions.assertEquals(metadataBefore, after.getExtProps().toJSONString());
        }
    }

    @Test
    void nativeCreateAndPublishNormalizeDescriptionInDraftAndFormalStorage() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            OptApiDraft source = draft("native-long").toJavaObject(OptApiDraft.class);
            source.setOptDesc("说".repeat(300));
            environment.artifact("create", source, true);
            assertDescription(environment.drafts.getObjectById("native-long"), "说".repeat(256));
            Assertions.assertEquals("说".repeat(256), environment.definitions.getObjectById("native-long").getOptDesc());
        }
    }

    private static void assertDescription(OptApiDraft draft, String expected) {
        Assertions.assertEquals(expected, draft.getOptDesc());
        JSONObject schema = draft.getSchemaProps();
        Assertions.assertEquals(expected, schema.getJSONObject("gatewayEditorDocument").getJSONObject("meta").getString("optDesc"));
        if (schema.containsKey("meta")) Assertions.assertEquals(expected, schema.getJSONObject("meta").getString("optDesc"));
    }

    @Test
    void nativeMetadataObjectAndArraySavesPreserveNullAndStringBytes() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            OptApiDraft draft = draft("metadata-api").toJavaObject(OptApiDraft.class);
            environment.artifact("create", draft, true);
            for (Object value : List.of(example(), JSONArray.of(null, example()), "  {\"optional\": null}\r\n", "")) {
                environment.metadata.updateApiDocument("metadata-api", JSONObject.of("example", example()), value);
                String expected = value instanceof String text ? text
                        : JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue);
                for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO")) {
                    Assertions.assertEquals(expected, environment.raw(table, "fake_data", "metadata-api"));
                    Assertions.assertEquals(example(), JSON.parseObject(environment.raw(table, "ext_props", "metadata-api"))
                            .getJSONObject("example"));
                }
            }
        }
    }

    @Test
    void selectedFieldUpdatesKeepJsonAndExplicitlyClearOnlySelectedColumns() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            OptApiDraft draft = draft("selected-api").toJavaObject(OptApiDraft.class);
            draft.setFakeData("{\"optional\":null}");
            environment.artifact("create", draft, true);
            OptApiInfo formal = environment.definitions.getObjectById("selected-api");
            formal.setExtProps(null);
            formal.setFakeData(null);
            environment.definitions.updateObject(new String[]{"extProps", "fakeData"}, formal);
            Assertions.assertNull(environment.raw("F_OPT_API_INFO", "ext_props", "selected-api"));
            Assertions.assertNull(environment.raw("F_OPT_API_INFO", "fake_data", "selected-api"));
            Assertions.assertTrue(JSON.parseObject(environment.raw("F_OPT_API_INFO", "schema_props", "selected-api"))
                    .getJSONObject("gatewayEditorDocument").getJSONObject("meta")
                    .getJSONObject("fakeData").containsKey("optional"));
        }
    }

    private static JSONObject draft(String id) {
        return JSONObject.of("optApiId", id, "optName", "API sample", "applicationId", "app", "moduleId", "module",
                "taskType", "G", "routeUrl", "/sample", "fakeData", example(),
                "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "sample", "config", example()))),
                "extProps", JSONObject.of("example", example()),
                "schemaProps", JSONObject.of("gatewayEditorDocument", JSONObject.of("meta", JSONObject.of("fakeData", example()))));
    }

    private static WorkspaceSyncCommitCommand command(JSONObject draft) {
        String id = draft.getString("optApiId");
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("upsert", "api", id, "API sample", draft);
        operation.setNodeId(id);
        operation.setNode(JSONObject.of("id", id, "remoteId", id, "type", "file", "fileType", "api",
                "name", "sample.api.json", "apiTaskType", "G", "createdAt", 1, "updatedAt", 1));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId("client-operation"); command.setTransactionId("client-transaction");
        command.setClientId("client"); command.setBaseRevision("0"); command.setExpectedGeneration("0");
        command.setOperations(List.of(operation));
        return command;
    }

    private static void assertStored(Environment environment, String table, String id) {
        Assertions.assertEquals(example(), JSON.parse(environment.raw(table, "fake_data", id)));
        Assertions.assertEquals(example(), JSON.parseObject(environment.raw(table, "ext_props", id)).getJSONObject("example"));
        Assertions.assertEquals(example(), JSON.parseObject(environment.raw(table, "data_opt_desc_json", id))
                .getJSONArray("nodes").getJSONObject(0).getJSONObject("config"));
        Assertions.assertEquals(example(), JSON.parseObject(environment.raw(table, "schema_props", id))
                .getJSONObject("gatewayEditorDocument").getJSONObject("meta").getJSONObject("fakeData"));
    }

    private static final class Environment implements AutoCloseable {
        private final SingleConnectionDataSource source;
        private final JdbcTemplate jdbc;
        private final OptApiDraftDao drafts;
        private final OptApiInfoDao definitions;
        private final WorkspaceSyncManager workspace;
        private final ProjectWriteGateManager gate;
        private final TransactionTemplate transaction;
        private final ApiMetaDataServiceImpl metadata;
        private final UserInfo user = new UserInfo();

        private Environment() {
            source = new SingleConnectionDataSource("jdbc:h2:mem:workspace_api_" + UUID.randomUUID()
                    + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
            jdbc = new JdbcTemplate(source);
            for (Class<?> type : List.of(ApplicationInfo.class, ApplicationDocument.class, OptApiDraft.class, OptApiInfo.class)) {
                ProjectWriteGateManagerH2Test.schema(jdbc, type);
            }
            for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO")) {
                jdbc.execute("alter table " + table + " alter column OPT_DESC varchar(256)");
            }
            jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION)"
                    + " values('app','tenant','T','ABCDEFGHIJKLMNOPQRSTUV',0,0)");
            ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(source);
            ApplicationDocumentDao documentDao = new ApplicationDocumentDao(); documentDao.setDataSource(source);
            drafts = new OptApiDraftDao(); drafts.setDataSource(source);
            definitions = new OptApiInfoDao(); definitions.setDataSource(source);
            DataSourceTransactionManager transactions = new DataSourceTransactionManager(source);
            transaction = new TransactionTemplate(transactions);
            ApplicationDocumentManagerImpl documentManager = new ApplicationDocumentManagerImpl();
            ReflectionTestUtils.setField(documentManager, "applicationDocumentDao", documentDao);
            ApplicationDocumentManager documents = proxy(documentManager, ApplicationDocumentManager.class, transactions);
            ArtifactModuleResolver modules = Mockito.mock(ArtifactModuleResolver.class);
            Mockito.when(modules.resolveApiModule(Mockito.anyString(), Mockito.any())).thenReturn("module");
            Mockito.when(modules.resolveApiModule(Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn("module");
            OptApiInfoCache cache = Mockito.mock(OptApiInfoCache.class);
            OptApiInfoManagerImpl apis = new OptApiInfoManagerImpl();
            ReflectionTestUtils.setField(apis, "optApiDraftDao", drafts);
            ReflectionTestUtils.setField(apis, "optApiInfoDao", definitions);
            ReflectionTestUtils.setField(apis, "artifactModuleResolver", modules);
            ReflectionTestUtils.setField(apis, "applicationDocumentManager", documents);
            ReflectionTestUtils.setField(apis, "optApiInfoCache", cache);
            ReflectionTestUtils.setField(apis, "routeMetadata", Mockito.mock(RouteMetadata.class));
            ProjectWriteGateManagerImpl writeGate = new ProjectWriteGateManagerImpl();
            ReflectionTestUtils.setField(writeGate, "applicationInfoDao", applications);
            gate = proxy(writeGate, ProjectWriteGateManager.class, transactions);
            WorkspaceSyncManagerImpl sync = new WorkspaceSyncManagerImpl();
            ReflectionTestUtils.setField(sync, "applicationDocumentManager", documents);
            ReflectionTestUtils.setField(sync, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(sync, "projectWriteGateManager", gate);
            ReflectionTestUtils.setField(sync, "optApiDraftDao", drafts);
            ReflectionTestUtils.setField(sync, "optApiInfoManager", proxy(apis, OptApiInfoManager.class, transactions));
            workspace = proxy(sync, WorkspaceSyncManager.class, transactions);
            metadata = new ApiMetaDataServiceImpl();
            ReflectionTestUtils.setField(metadata, "optApiDraftDao", drafts);
            ReflectionTestUtils.setField(metadata, "optApiInfoDao", definitions);
            ReflectionTestUtils.setField(metadata, "optApiInfoCache", cache);
            user.setUserCode("author");
            documents.saveSingletonDocument("app", "workspace",
                    "{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[],\"tombstones\":[]}}", "author");
        }

        private void artifact(String action, OptApiDraft draft, boolean publish) {
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact(action, "api", draft.getOptApiId(), "API sample", draft);
            operation.setPublish(publish);
            transaction.executeWithoutResult(status -> gate.execute("app", "0", user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> workspace.commitArtifact("app", operation, user)));
        }

        private String raw(String table, String column, String id) {
            return jdbc.queryForObject("select " + column + " from " + table + " where OPT_API_ID=?", String.class, id);
        }

        @Override
        public void close() { source.destroy(); }
    }

    private static <T> T proxy(Object target, Class<T> type, DataSourceTransactionManager transactions) {
        ProxyFactory factory = new ProxyFactory(target);
        factory.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        return type.cast(factory.getProxy());
    }
}
