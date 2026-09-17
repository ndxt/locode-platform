package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import net.locode.platform.dde.po.OptApiDraft;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;

class OptApiDraftPersistenceTest {
    @Test
    void nullIsIgnoredButNonNullJsonReplacesTheColumn() {
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:draft_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            List<String> columns = new ArrayList<>();
            for (Field field : OptApiDraft.class.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class);
                if (column == null) continue;
                Class<?> type = field.getType();
                String sqlType = Date.class.isAssignableFrom(type) ? "timestamp"
                    : (type == int.class || type == Long.class) ? "bigint" : "varchar(10000)";
                columns.add(column.name() + " " + sqlType);
            }
            jdbc.execute("create table F_OPT_API_DRAFT (" + String.join(",", columns) + ")");
            JSONObject original = JSONObject.of("params", JSONObject.of("requestId", ""),
                "responses", List.of(JSONObject.of("statusCode", "200")),
                "x-agent", JSONObject.of("execution", JSONObject.of("effect", "read")));
            jdbc.update("insert into F_OPT_API_DRAFT (OPT_API_ID, EXT_PROPS) values (?, ?)", "pilot", original.toJSONString());
            OptApiDraftDao dao = new OptApiDraftDao();
            dao.setDataSource(source);
            OptApiDraft update = new OptApiDraft();
            update.setOptApiId("pilot");
            dao.updateObject(update);
            Assertions.assertEquals(original, JSONObject.parseObject(jdbc.queryForObject(
                "select EXT_PROPS from F_OPT_API_DRAFT where OPT_API_ID='pilot'", String.class)));

            JSONObject incomplete = JSONObject.of("params", JSONObject.of("requestId", "debug"));
            update.setExtProps(incomplete);
            dao.updateObject(update);
            Assertions.assertEquals(incomplete, JSONObject.parseObject(jdbc.queryForObject(
                "select EXT_PROPS from F_OPT_API_DRAFT where OPT_API_ID='pilot'", String.class)));
        } finally {
            source.destroy();
        }
    }
}
