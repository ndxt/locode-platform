package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.page.controller.PageMetaController;
import net.locode.platform.page.dao.PageDefineDao;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

class PageMetaManagerTest {
    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private PageMetaManagerImpl manager;
    private ApplicationInfo app;

    @BeforeEach void setup() {
        source = new SingleConnectionDataSource("jdbc:h2:mem:" + UUID.randomUUID()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE f_page_define (page_id VARCHAR PRIMARY KEY, application_id VARCHAR,"
            + " top_unit VARCHAR, is_deleted VARCHAR, page_name VARCHAR, model_comment VARCHAR,"
            + " page_definition CLOB, app_page_definition CLOB, data_structure CLOB)");
        PageDefineDao dao = new PageDefineDao(); dao.setDataSource(source);
        app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setAppStatus("T");
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        Mockito.when(applications.getApplicationInfoById("app")).thenReturn(app);
        manager = new PageMetaManagerImpl();
        ReflectionTestUtils.setField(manager, "pageDefineDao", dao);
        ReflectionTestUtils.setField(manager, "applicationManager", applications);
    }

    @AfterEach void close() { source.destroy(); }

    private void insert(String id, String application, String tenant, String deleted, String definition) {
        jdbc.update("INSERT INTO f_page_define VALUES (?, ?, ?, ?, ?, 'Business page', ?, NULL, ?)",
            id, application, tenant, deleted, id, definition, "{\"params\":{\"projectId\":\"P100\"},\"state\":{\"secret\":1}}");
    }

    @Test void readsPublishedPagesWithoutMenusAndExcludesOtherApplicationsAndDeletedOrMalformedRows() {
        insert("good", "app", null, "F", "{\"body\":{}}");
        insert("other", "elsewhere", "tenant", "F", "{\"body\":{}}");
        insert("wrong-tenant", "app", "elsewhere", "F", "{\"body\":{}}");
        insert("deleted", "app", "tenant", "T", "{\"body\":{}}");
        insert("malformed", "app", "tenant", "F", "bad json");
        insert("empty", "app", "tenant", "F", "{}");
        var entries = manager.listEntries("app", null, 1, 50).getJSONArray("entries");
        Assertions.assertEquals(1, entries.size());
        Assertions.assertEquals("good", entries.getJSONObject(0).getString("pageId"));
        for (String id : new String[]{"other", "wrong-tenant", "deleted", "malformed", "empty", "draft-only"})
            Assertions.assertThrows(ObjectException.class, () -> manager.getEntry("app", id));
    }

    @Test void metadataOmitsSourceAndStateAndKeepsNativeParameterContractAndAuthoritativeDefaults() {
        insert("detail", "app", "tenant", "F", """
            {"description":"Project details", "aliases":["Project dossier"], "params":{"projectId":"old"},
             "paramsSchema":{"kind":"object","properties":{"projectId":{"kind":"string","required":true}}},
             "body":{}, "actions":{"script":"private source"}}
            """);
        JSONObject summary = manager.listEntries("app", "dossier", 1, 50).getJSONArray("entries").getJSONObject(0);
        Assertions.assertFalse(summary.containsKey("paramsSchema"));
        JSONObject detail = manager.getEntry("app", "detail");
        Assertions.assertEquals("P100", detail.getJSONObject("params").getString("projectId"));
        Assertions.assertEquals("object", detail.getJSONObject("paramsSchema").getString("kind"));
        Assertions.assertFalse(detail.toJSONString().contains("private source"));
        Assertions.assertFalse(detail.toJSONString().contains("secret"));
        String digest = detail.getString("definitionDigest");
        jdbc.update("UPDATE f_page_define SET data_structure=? WHERE page_id='detail'", "{\"params\":{}}");
        Assertions.assertNotEquals(digest, manager.getEntry("app", "detail").getString("definitionDigest"));
    }

    @Test void paginatesDatabaseRowsEvenWhenOnePageContainsOnlyInvalidDefinitions() {
        insert("a", "app", "tenant", "F", "bad");
        insert("b", "app", "tenant", "F", "{\"body\":{}}");
        JSONObject first = manager.listEntries("app", null, 1, 1);
        Assertions.assertTrue(first.getJSONArray("entries").isEmpty());
        Assertions.assertTrue(first.getBooleanValue("hasMore"));
        Assertions.assertEquals(2, first.getIntValue("nextPage"));
        JSONObject second = manager.listEntries("app", null, 2, 1);
        Assertions.assertEquals("b", second.getJSONArray("entries").getJSONObject(0).getString("pageId"));
        Assertions.assertFalse(second.getBooleanValue("hasMore"));
    }

    @Test void searchEscapesWildcardsAndDoesNotTreatScriptTextAsPurpose() {
        insert("a", "app", "tenant", "F", "{\"description\":\"Rate 10%\",\"body\":{\"text\":\"hidden match\"}}");
        Assertions.assertEquals(1, manager.listEntries("app", "10%", 1, 50).getJSONArray("entries").size());
        Assertions.assertTrue(manager.listEntries("app", "10_", 1, 50).getJSONArray("entries").isEmpty());
        Assertions.assertTrue(manager.listEntries("app", "hidden match", 1, 50).getJSONArray("entries").isEmpty());
        Assertions.assertTrue(manager.listEntries("app", "' OR 1=1 --", 1, 50).getJSONArray("entries").isEmpty());
    }

    @Test void rejectsInvalidPagingMissingOrDeletedApplicationAndAnonymousDiscovery() {
        Assertions.assertThrows(ObjectException.class, () -> manager.listEntries("app", null, 0, 50));
        Assertions.assertThrows(ObjectException.class, () -> manager.listEntries("app", null, 1, 101));
        Assertions.assertThrows(ObjectException.class, () -> manager.listEntries("missing", null, 1, 50));
        app.setAppStatus("F");
        Assertions.assertThrows(ObjectException.class, () -> manager.listEntries("app", null, 1, 50));
        PageMetaController controller = new PageMetaController();
        Assertions.assertThrows(ObjectException.class, () -> controller.listEntries("app", null, 1, 50,
            new MockHttpServletRequest(), new MockHttpServletResponse()));
    }
}
