package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assertions;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.List;
import java.util.UUID;

class OptApiPermissionInventoryTest {
    @Test
    void includesUnfiledAndPublishedOnlyApisWithoutDuplicatingDrafts() {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:inventory_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            for (String table : List.of("f_opt_api_draft", "f_opt_api_info")) {
                jdbc.execute("create table " + table + " (opt_api_id varchar(32) primary key, " +
                    "application_id varchar(32), module_id varchar(32), opt_name varchar(100), " +
                    "task_type varchar(1), route_url varchar(100), opt_desc varchar(100), is_deleted varchar(1))");
            }
            jdbc.update("insert into f_opt_api_draft values ('both','app','draft-module','draft','G','/a','','T')");
            jdbc.update("insert into f_opt_api_info values ('both','app','published-module','published','G','/a','','F')");
            jdbc.update("insert into f_opt_api_info values ('published','app','menu','published','G','/b','','F')");
            jdbc.update("insert into f_opt_api_draft values ('unfiled','app','common','unfiled','G','/c','','F')");
            jdbc.update("insert into f_opt_api_draft values ('deleted','app','common','deleted','G','/d','','T')");
            jdbc.update("insert into f_opt_api_info values ('foreign','other','menu','foreign','G','/e','','F')");
            OptApiDraftDao dao = new OptApiDraftDao();
            dao.setDataSource(source);
            JSONArray rows = dao.listPermissionInventory("app");
            Assertions.assertEquals(3, rows.size());
            Assertions.assertEquals("both", rows.getJSONObject(0).getString("optApiId"));
            Assertions.assertEquals("draft-module", rows.getJSONObject(0).getString("moduleId"));
            Assertions.assertEquals("published-module", rows.getJSONObject(0).getString("publishedModuleId"));
            Assertions.assertEquals("T", rows.getJSONObject(0).getString("draftDeleted"));
            Assertions.assertEquals("published", rows.getJSONObject(1).getString("optApiId"));
            Assertions.assertEquals("unfiled", rows.getJSONObject(2).getString("optApiId"));
        } finally {
            source.destroy();
        }
    }
}
