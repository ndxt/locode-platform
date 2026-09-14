package net.locode.platform.page.dao;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.UUID;

class PageRecycleReadTest {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void pcAndMobileReadsExcludeRecycledPagesAndResumeAfterRestore(boolean draft) {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:page_read_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE",
            "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            String table = draft ? "f_page_draft" : "f_page_define";
            jdbc.execute("create table " + table + " (page_id varchar(32) primary key, "
                + "page_definition clob, app_page_definition clob, data_structure clob, is_deleted varchar(1), publish_time timestamp)");
            jdbc.update("insert into " + table + " values ('page','{\"kind\":\"pc\"}',"
                + "'{\"kind\":\"mobile\"}','{}','F',null)");
            PageDefineDao published = new PageDefineDao();
            published.setDataSource(source);
            PageDraftDao drafts = new PageDraftDao();
            drafts.setDataSource(source);
            for (String state : new String[]{"F", "T", "F"}) {
                if ("T".equals(state)) {
                    if (draft) drafts.moveToRecycleBin("page");
                    else published.moveToRecycleBin("page");
                } else {
                    if (draft) drafts.recoverFromRecycleBin("page");
                    else published.recoverFromRecycleBin("page");
                }
                var pc = draft ? drafts.getPcPageDefJson("page") : published.getPcPageDefJson("page");
                var mobile = draft ? drafts.getAppPageDefJson("page") : published.getAppPageDefJson("page");
                if ("T".equals(state)) {
                    Assertions.assertNull(pc);
                    Assertions.assertNull(mobile);
                } else {
                    Assertions.assertEquals("pc", pc.getJSONObject("page").getString("kind"));
                    Assertions.assertEquals("mobile", mobile.getJSONObject("page").getString("kind"));
                }
            }
        } finally {
            source.destroy();
        }
    }
}
