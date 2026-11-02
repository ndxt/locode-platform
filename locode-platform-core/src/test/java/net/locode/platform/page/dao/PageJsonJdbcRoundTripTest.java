package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

/** Real Centit mapping against isolated text/CLOB columns; no application data is accessed. */
class PageJsonJdbcRoundTripTest {
    private static final String SOURCE = "export default function Page() {\r\n"
            + "  const value = '页面 \\\\ \"内容\"';\r\n  return null;\r\n}\r\n";
    private static final String MODULE = "export const labels = ['一', '二'];\r\n";

    @ParameterizedTest
    @ValueSource(strings = {"LONGTEXT", "CLOB"})
    void existingTextRowsDecodeAsObjectsWithoutChangingStoredBytes(String columnType) {
        try (Database database = new Database(columnType)) {
            String rawDesktop = " \n" + JSON.toJSONString(definition(), JSONWriter.Feature.WriteMapNullValue) + "\n ";
            String rawMobile = "{ \"body\": [], \"optional\": null }";
            String rawStructure = "{ \"state\": { \"nullable\": null }, \"methods\": {} }";
            for (String table : new String[]{"f_page_draft", "f_page_define"}) {
                database.jdbc.update("insert into " + table
                                + " (page_id, application_id, is_deleted, page_definition, app_page_definition, data_structure)"
                                + " values ('existing', 'app', 'F', ?, ?, ?)", rawDesktop, rawMobile, rawStructure);
            }
            PageDraft draft = database.drafts.getObjectById("existing");
            PageDefine formal = database.definitions.getObjectById("existing");
            Assertions.assertEquals(definition(), draft.getPageDefinition());
            Assertions.assertEquals(definition(), formal.getPageDefinition());
            assertDefinition(draft.getPageDefinition());
            Assertions.assertTrue(draft.getAppPageDefinition().containsKey("optional"));
            Assertions.assertTrue(formal.getDataStructure().getJSONObject("state").containsKey("nullable"));
            Assertions.assertEquals(draft.getDataStructure(),
                    database.drafts.getPcPageDefJson("existing").getJSONObject("structure"));
            Assertions.assertEquals(draft.getAppPageDefinition(),
                    database.definitions.getAppPageDefJson("existing").getJSONObject("page"));
            for (String table : new String[]{"f_page_draft", "f_page_define"}) {
                Assertions.assertEquals(rawDesktop, database.raw(table, "page_definition", "existing"));
                Assertions.assertEquals(rawMobile, database.raw(table, "app_page_definition", "existing"));
                Assertions.assertEquals(rawStructure, database.raw(table, "data_structure", "existing"));
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"LONGTEXT", "CLOB"})
    void createUpdateAndPublicationKeepJsonTextNullMembersAndSourceExactly(String columnType) {
        try (Database database = new Database(columnType)) {
            PageDraft draft = new PageDraft();
            draft.setApplicationId("app");
            draft.setTopUnit("tenant");
            draft.setPageName("页面");
            draft.setPageDefinition(definition());
            draft.setAppPageDefinition(JSONObject.of("body", JSON.parseArray("[]"), "nullable", null));
            draft.setDataStructure(JSONObject.of("state", JSONObject.of("nullable", null), "methods",
                    JSONObject.of("run", "return '你好';\r\n")));
            database.drafts.saveNewObject(draft);
            Assertions.assertNotNull(draft.getPageId(), "Centit UUID22 generation still runs");
            assertStored(database, "f_page_draft", draft.getPageId(), draft);

            PageDefineManagerImpl manager = new PageDefineManagerImpl();
            ReflectionTestUtils.setField(manager, "pageDraftDao", database.drafts);
            ReflectionTestUtils.setField(manager, "pageDefineDao", database.definitions);
            ReflectionTestUtils.setField(manager, "applicationDocumentManager",
                    Mockito.mock(ApplicationDocumentManager.class));
            ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
            ApplicationInfo application = new ApplicationInfo(); application.setApplicationId("app"); application.setTopUnit("tenant");
            Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(application);
            ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
            PageDraft updated = database.drafts.getObjectById(draft.getPageId());
            updated.setLastUpdator("editor");
            updated.getPageDefinition().getJSONObject("config").put("extra", null);
            updated.getDataStructure().getJSONObject("state").put("value", 42);
            manager.updatePageDraft(updated);
            Assertions.assertNotNull(updated.getLastUpdateTime());
            Assertions.assertEquals("editor", database.drafts.getObjectById(draft.getPageId()).getLastUpdator());
            assertStored(database, "f_page_draft", draft.getPageId(), updated);
            Assertions.assertTrue(database.drafts.getObjectById(draft.getPageId())
                    .getPageDefinition().getJSONObject("config").containsKey("extra"));

            PageDefine published = manager.publishPageDraft(draft.getPageId(), "publisher",
                    PagePublicationDigest.digest(updated));
            Assertions.assertEquals("publisher", published.getLastUpdator());
            Assertions.assertNotNull(published.getPublishTime());
            Assertions.assertEquals(PagePublicationDigest.digest(updated), PagePublicationDigest.digest(published));
            assertStored(database, "f_page_define", draft.getPageId(), updated);
            updated.getDataStructure().getJSONObject("state").put("value", 99);
            manager.updatePageDraft(updated);
            manager.publishPageDraft(draft.getPageId(), "publisher-2", PagePublicationDigest.digest(updated));
            assertStored(database, "f_page_define", draft.getPageId(), updated);
            Assertions.assertEquals(99, database.definitions.getObjectById(draft.getPageId())
                    .getDataStructure().getJSONObject("state").getIntValue("value"));

            String before = database.raw("f_page_draft", "page_definition", draft.getPageId());
            database.drafts.updateObject(new String[]{"publishTime"}, updated);
            Assertions.assertEquals(before, database.raw("f_page_draft", "page_definition", draft.getPageId()),
                    "Publication metadata writes do not rewrite definitions");
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"LONGTEXT", "CLOB"})
    void explicitNullAndEmptyObjectsRemainDistinctOnInsertAndSelectedUpdates(String columnType) {
        try (Database database = new Database(columnType)) {
            PageDraft draft = new PageDraft();
            draft.setPageDefinition(definition());
            draft.setDataStructure(new JSONObject());
            database.drafts.saveNewObject(draft);
            String pageId = draft.getPageId();
            Assertions.assertNull(database.raw("f_page_draft", "app_page_definition", pageId));
            Assertions.assertEquals("{}", database.raw("f_page_draft", "data_structure", pageId));
            Assertions.assertEquals(draft.getPageDefinition(),
                    database.drafts.getAppPageDefJson(pageId).getJSONObject("page"));
            draft.setAppPageDefinition(new JSONObject());
            draft.setDataStructure(null);
            database.drafts.updateObject(new String[]{"appPageDefinition", "dataStructure"}, draft);
            Assertions.assertEquals("{}", database.raw("f_page_draft", "app_page_definition", pageId));
            Assertions.assertNull(database.raw("f_page_draft", "data_structure", pageId));
            PageDraft loaded = database.drafts.getObjectById(pageId);
            Assertions.assertNotNull(loaded.getAppPageDefinition());
            Assertions.assertTrue(loaded.getAppPageDefinition().isEmpty());
            Assertions.assertNull(loaded.getDataStructure());
        }
    }

    private static JSONObject definition() {
        return JSONObject.of("config", JSONObject.of("type", "react-page", "source", SOURCE,
                "modules", JSONObject.of("labels.ts", MODULE)), "body", JSONObject.of("nullable", null));
    }

    private static void assertDefinition(JSONObject definition) {
        Assertions.assertEquals(SOURCE, definition.getJSONObject("config").getString("source"));
        Assertions.assertEquals(MODULE, definition.getJSONObject("config").getJSONObject("modules").getString("labels.ts"));
        Assertions.assertTrue(definition.getJSONObject("body").containsKey("nullable"));
        Assertions.assertNull(definition.getJSONObject("body").get("nullable"));
    }

    private static void assertStored(Database database, String table, String pageId, PageDraft expected) {
        JSONObject desktop = JSON.parseObject(database.raw(table, "page_definition", pageId));
        assertDefinition(desktop);
        Assertions.assertEquals(expected.getPageDefinition(), desktop);
        Assertions.assertEquals(expected.getAppPageDefinition(),
                JSON.parseObject(database.raw(table, "app_page_definition", pageId)));
        Assertions.assertEquals(expected.getDataStructure(),
                JSON.parseObject(database.raw(table, "data_structure", pageId)));
    }

    private static final class Database implements AutoCloseable {
        private final SingleConnectionDataSource source;
        private final JdbcTemplate jdbc;
        private final PageDraftDao drafts;
        private final PageDefineDao definitions;

        private Database(String columnType) {
            source = new SingleConnectionDataSource("jdbc:h2:mem:page_json_" + UUID.randomUUID()
                    + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
            jdbc = new JdbcTemplate(source);
            for (String table : new String[]{"f_page_draft", "f_page_define"}) {
                jdbc.execute("create table " + table + " (page_id varchar(32) primary key, page_name varchar(100),"
                        + " module_id varchar(32), application_id varchar(32), top_unit varchar(32), model_comment varchar(255),"
                        + " page_definition " + columnType + ", app_page_definition " + columnType + ", data_structure " + columnType
                        + ", publish_time timestamp, page_tag varchar(255), is_deleted varchar(1), source_id varchar(32),"
                        + " last_updator varchar(32), last_update_time timestamp)");
            }
            drafts = new PageDraftDao();
            drafts.setDataSource(source);
            definitions = new PageDefineDao();
            definitions.setDataSource(source);
        }

        private String raw(String table, String column, String pageId) {
            return jdbc.queryForObject("select " + column + " from " + table + " where page_id = ?", String.class, pageId);
        }

        @Override
        public void close() {
            source.destroy();
        }
    }
}
