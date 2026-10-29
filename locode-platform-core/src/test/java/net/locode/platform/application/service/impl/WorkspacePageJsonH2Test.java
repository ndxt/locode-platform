package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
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

/** Real workspace/project locks, page DAOs and receipts for controller and client save paths. */
class WorkspacePageJsonH2Test {
    private static final String SOURCE = "export default function Page() {\r\n  return '页面 \\\\ \"内容\"';\r\n}\r\n";

    @Test
    void controllerArtifactCreateUpdateAndPublicationPreserveAllThreeJsonObjects() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            PageDraft draft = page("server-page");
            PageDraft created = environment.artifact("create", draft, false);
            assertFields(draft, created);
            assertRawFields(environment, created);

            created.getPageDefinition().getJSONObject("body").put("newNull", null);
            created.getAppPageDefinition().getJSONObject("body").put("newNull", null);
            created.getDataStructure().getJSONObject("state").put("newNull", null);
            PageDraft saved = environment.artifact("update", created, true);
            assertFields(created, saved);
            assertRawFields(environment, saved);
            PageDefine formal = environment.definitions.getObjectById(saved.getPageId());
            Assertions.assertEquals(saved.getPageDefinition(), formal.getPageDefinition());
            Assertions.assertEquals(saved.getAppPageDefinition(), formal.getAppPageDefinition());
            Assertions.assertEquals(saved.getDataStructure(), formal.getDataStructure());
            Assertions.assertTrue(formal.getPageDefinition().getJSONObject("body").containsKey("newNull"));
            Assertions.assertNotNull(formal.getPublishTime());

            JSONObject content = environment.workspace.getContents("app", JSONArray.of(
                    JSONObject.of("remoteId", saved.getPageId(), "docType", "page")))
                    .getJSONArray("items").getJSONObject(0).getJSONObject("draft");
            Assertions.assertEquals(saved.getPageDefinition(), content.getJSONObject("pageDefinition"));
            Assertions.assertEquals(saved.getAppPageDefinition(), content.getJSONObject("appPageDefinition"));
            Assertions.assertEquals(saved.getDataStructure(), content.getJSONObject("dataStructure"));
        }
    }

    @Test
    void clientSaveReplayDistinguishesNestedNullFromMissingForEveryPageField() {
        try (Environment environment = new Environment(); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            WorkspaceSyncCommitCommand command = clientCommand(page("client-page"));
            JSONObject committed = environment.workspace.commit("app", command, environment.user);
            Assertions.assertEquals("1", committed.getString("revision"));
            Assertions.assertTrue(environment.workspace.commit("app", command, environment.user)
                    .getBooleanValue("idempotentReplay"));
            PageDraft stored = environment.drafts.getObjectById("client-page");
            assertRawFields(environment, stored);
            String storedDesktop = environment.raw("page_definition", "client-page");

            for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
                JSONObject object = command.getOperations().get(0).getDraft().getJSONObject(field);
                String nestedField = "dataStructure".equals(field) ? "state" : "body";
                JSONObject nested = object.getJSONObject(nestedField);
                JSONObject original = JSON.parseObject(JSON.toJSONString(nested, JSONWriter.Feature.WriteMapNullValue));
                Assertions.assertTrue(nested.containsKey("nullable"));
                nested.remove("nullable");
                ObjectException mismatch = Assertions.assertThrows(ObjectException.class,
                        () -> environment.workspace.commit("app", command, environment.user));
                Assertions.assertEquals("WORKSPACE_IDEMPOTENCY_MISMATCH",
                        ((JSONObject) mismatch.getObjectData()).getString("code"));
                object.put(nestedField, original);
                Assertions.assertTrue(environment.workspace.commit("app", command, environment.user)
                        .getBooleanValue("idempotentReplay"));
            }
            Assertions.assertEquals(storedDesktop, environment.raw("page_definition", "client-page"));
            Assertions.assertEquals(1, environment.jdbc.queryForObject("select count(*) from F_PAGE_DRAFT", Integer.class));
            Assertions.assertEquals(1L, environment.applications.getObjectById("app").getProjectRevision());
            Assertions.assertEquals("1", environment.documents.getDocumentJson("app", null, "workspace", null)
                    .getJSONObject("workspaceSync").getString("revision"));
        }
    }

    private static PageDraft page(String id) {
        PageDraft draft = new PageDraft();
        draft.setPageId(id);
        draft.setApplicationId("app");
        draft.setTopUnit("tenant");
        draft.setPageName("页面");
        draft.setPageDefinition(JSONObject.of("body", JSONObject.of("nullable", null), "config",
                JSONObject.of("type", "react-page", "source", SOURCE, "modules",
                        JSONObject.of("labels.ts", "export const label = '内容';\r\n"))));
        draft.setAppPageDefinition(JSONObject.of("body", JSONObject.of("nullable", null, "text", "移动")));
        draft.setDataStructure(JSONObject.of("state", JSONObject.of("nullable", null), "methods",
                JSONObject.of("run", "return '你好';\r\n")));
        return draft;
    }

    private static WorkspaceSyncCommitCommand clientCommand(PageDraft page) {
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("upsert", "page", page.getPageId(), "页面", page);
        operation.setNodeId(page.getPageId());
        operation.setNode(JSONObject.of("id", page.getPageId(), "remoteId", page.getPageId(), "type", "file",
                "docType", "page", "name", "page.page.json", "createdAt", 1, "updatedAt", 1));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId("client-operation");
        command.setTransactionId("client-transaction");
        command.setClientId("client");
        command.setBaseRevision("0");
        command.setExpectedGeneration("0");
        command.setOperations(List.of(operation));
        return command;
    }

    private static void assertFields(PageDraft expected, PageDraft actual) {
        Assertions.assertEquals(expected.getPageDefinition(), actual.getPageDefinition());
        Assertions.assertEquals(expected.getAppPageDefinition(), actual.getAppPageDefinition());
        Assertions.assertEquals(expected.getDataStructure(), actual.getDataStructure());
        Assertions.assertEquals(SOURCE, actual.getPageDefinition().getJSONObject("config").getString("source"));
    }

    private static void assertRawFields(Environment environment, PageDraft actual) {
        for (String field : List.of("page_definition", "app_page_definition", "data_structure")) {
            JSONObject object = JSON.parseObject(environment.raw(field, actual.getPageId()));
            JSONObject nested = object.getJSONObject("data_structure".equals(field) ? "state" : "body");
            Assertions.assertTrue(nested.containsKey("nullable"), field);
            Assertions.assertNull(nested.get("nullable"));
        }
    }

    private static final class Environment implements AutoCloseable {
        private final SingleConnectionDataSource source;
        private final JdbcTemplate jdbc;
        private final ApplicationInfoDao applications;
        private final ApplicationDocumentManager documents;
        private final PageDraftDao drafts;
        private final PageDefineDao definitions;
        private final ProjectWriteGateManager gate;
        private final WorkspaceSyncManager workspace;
        private final TransactionTemplate transaction;
        private final UserInfo user = new UserInfo();

        private Environment() {
            source = new SingleConnectionDataSource("jdbc:h2:mem:workspace_page_" + UUID.randomUUID()
                    + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "", true);
            jdbc = new JdbcTemplate(source);
            for (Class<?> type : List.of(ApplicationInfo.class, ApplicationDocument.class, PageDraft.class, PageDefine.class)) {
                ProjectWriteGateManagerH2Test.schema(jdbc, type);
            }
            jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
            jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION)"
                    + " values('app','tenant','T','ABCDEFGHIJKLMNOPQRSTUV',0,0)");
            applications = new ApplicationInfoDao(); applications.setDataSource(source);
            ApplicationDocumentDao documentDao = new ApplicationDocumentDao(); documentDao.setDataSource(source);
            drafts = new PageDraftDao(); drafts.setDataSource(source);
            definitions = new PageDefineDao(); definitions.setDataSource(source);
            DataSourceTransactionManager transactions = new DataSourceTransactionManager(source);
            transaction = new TransactionTemplate(transactions);
            ApplicationDocumentManagerImpl documentManager = new ApplicationDocumentManagerImpl();
            ReflectionTestUtils.setField(documentManager, "applicationDocumentDao", documentDao);
            documents = proxy(documentManager, ApplicationDocumentManager.class, transactions);
            PageDefineManagerImpl pages = new PageDefineManagerImpl();
            ReflectionTestUtils.setField(pages, "pageDraftDao", drafts);
            ReflectionTestUtils.setField(pages, "pageDefineDao", definitions);
            ReflectionTestUtils.setField(pages, "applicationDocumentManager", documents);
            ReflectionTestUtils.setField(pages, "applicationInfoDao", applications);
            ProjectWriteGateManagerImpl writeGate = new ProjectWriteGateManagerImpl();
            ReflectionTestUtils.setField(writeGate, "applicationInfoDao", applications);
            gate = proxy(writeGate, ProjectWriteGateManager.class, transactions);
            WorkspaceSyncManagerImpl sync = new WorkspaceSyncManagerImpl();
            ReflectionTestUtils.setField(sync, "applicationDocumentManager", documents);
            ReflectionTestUtils.setField(sync, "applicationInfoDao", applications);
            ReflectionTestUtils.setField(sync, "projectWriteGateManager", gate);
            ReflectionTestUtils.setField(sync, "pageDefineManager", proxy(pages, PageDefineManager.class, transactions));
            workspace = proxy(sync, WorkspaceSyncManager.class, transactions);
            user.setUserCode("author");
            documents.saveSingletonDocument("app", "workspace",
                    "{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[],\"tombstones\":[]}}", "author");
        }

        private PageDraft artifact(String action, PageDraft page, boolean publish) {
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact(action, "page", page.getPageId(), "页面", page);
            operation.setPublish(publish);
            return transaction.execute(status -> gate.execute("app", "0", user, ProjectWriteGateManager.WriteMode.CONTENT,
                    () -> (PageDraft) workspace.commitArtifact("app", operation, user)));
        }

        private String raw(String column, String pageId) {
            return jdbc.queryForObject("select " + column + " from F_PAGE_DRAFT where PAGE_ID=?", String.class, pageId);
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
