package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class ApplicationImportSessionListTest {
    @Test void largeFactsRetainStableOrderingAndProjectTenantScope() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:session_list_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_APPLICATION_IMPORT_SESSION(SESSION_ID varchar(22) primary key,APPLICATION_ID varchar(32),PROJECT_IDENTITY varchar(32),TOP_UNIT varchar(32),CREATOR varchar(32),CREATE_TIME timestamp,CONTEXT_JSON clob)");
        String body = JSONObject.of("payload", "synthetic".repeat(65536)).toJSONString();
        for (String id : List.of("late_b", "early", "late_a", "other_app", "other_tenant", "other_identity"))
            jdbc.update("insert into F_APPLICATION_IMPORT_SESSION values(?,?,?,?,?,?,?)", id,
                    id.equals("other_app") ? "different" : "app", id.equals("other_identity") ? "different" : "identity",
                    id.equals("other_tenant") ? "different" : "tenant", "writer",
                    Timestamp.valueOf(id.equals("early") ? "2026-11-02 12:00:00" : "2026-11-02 13:00:00"), body);
        var dao = new ApplicationImportSessionDao(); dao.setDataSource(source);
        var rows = dao.listForProject("app", "identity", "tenant");
        assertEquals(List.of("late_a", "late_b", "early"), rows.stream().map(row -> row.getSessionId()).toList());
        assertEquals("synthetic".repeat(65536), rows.get(0).getContextJson().getString("payload"));
        assertTrue(dao.listForProject("absent", "identity", "tenant").isEmpty());
    }
}
