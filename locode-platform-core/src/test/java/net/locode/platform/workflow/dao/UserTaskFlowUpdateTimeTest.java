package net.locode.platform.workflow.dao;

import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import net.locode.platform.workflow.dto.UserTask;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.lang.reflect.Method;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

class UserTaskFlowUpdateTimeTest {
    @Test
    void flowUpdateProjectionAndPagingSortUseFlowTimeRatherThanNodeTime() throws Exception {
        Method select = UserTaskListDao.class.getDeclaredMethod("taskSelectColumns", String.class, String.class, String.class);
        select.setAccessible(true);
        String projection = (String) select.invoke(null, "b.USER_CODE", "'engine' as AUTH_DESC", "b.GRANTOR");
        Method sort = UserTaskListDao.class.getDeclaredMethod("buildSortSql", Map.class, boolean.class);
        sort.setAccessible(true);
        UserTaskListDao dao = new UserTaskListDao();
        SingleConnectionDataSource source = new SingleConnectionDataSource(
            "jdbc:h2:mem:task_flow_time_" + UUID.randomUUID(), "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(source);
            dao.setDataSource(source);
            for (String alias : new String[]{"a", "b", "c"}) {
                Set<String> columns = new LinkedHashSet<>();
                Matcher fields = Pattern.compile("\\b" + alias + "\\.([A-Za-z_]+)").matcher(projection);
                while (fields.find()) {
                    columns.add(fields.group(1).toUpperCase());
                }
                columns.add("FLOW_INST_ID");
                String ddl = columns.stream().map(c -> c + (c.endsWith("TIME") ? " timestamp" : " varchar(64)"))
                    .collect(java.util.stream.Collectors.joining(","));
                jdbc.execute("create table " + alias + " (" + ddl + ")");
            }
            jdbc.update("insert into a (FLOW_INST_ID,CREATE_TIME,LAST_UPDATE_TIME) values ('updated','2026-10-10 09:00:00','2026-10-15 10:00:00')");
            jdbc.update("insert into a (FLOW_INST_ID,CREATE_TIME,LAST_UPDATE_TIME) values ('new','2026-10-14 09:00:00',null)");
            jdbc.update("insert into b (FLOW_INST_ID,NODE_INST_ID,CREATE_TIME,LAST_UPDATE_TIME) values ('updated','node1','2026-10-10 09:00:00',null)");
            jdbc.update("insert into b (FLOW_INST_ID,NODE_INST_ID,CREATE_TIME,LAST_UPDATE_TIME) values ('new','node2','2026-10-14 09:00:00','2026-10-16 09:00:00')");
            jdbc.update("insert into c (FLOW_INST_ID) values ('updated'),('new')");
            String query = projection + " from a join b on a.FLOW_INST_ID=b.FLOW_INST_ID join c on c.FLOW_INST_ID=a.FLOW_INST_ID";
            for (boolean alias : new boolean[]{true, false}) {
                for (String direction : new String[]{"asc", "desc"}) {
                    String order = (String) sort.invoke(dao, Map.of("orderBy", "flowLastUpdateTime " + direction), alias);
                    Assertions.assertEquals(order, sort.invoke(dao,
                        Map.of(GeneralJsonObjectDao.TABLE_SORT_FIELD, "flowLastUpdateTime",
                            GeneralJsonObjectDao.TABLE_SORT_ORDER, direction), alias));
                    String sql = (alias ? query : "select * from (" + query + ") t") + " order by " + order + " limit 1";
                    Map<String, Object> row = jdbc.queryForMap(sql);
                    Assertions.assertEquals("desc".equals(direction) ? "updated" : "new", row.get("FLOW_INST_ID"));
                    UserTask task = DatabaseOptUtils.getObjectBySqlAsJson(dao, sql, new Object[0])
                        .toJavaObject(UserTask.class);
                    Assertions.assertNotNull(task.getFlowLastUpdateTime());
                    Assertions.assertEquals("asc".equals(direction), task.getLastUpdateTime() != null);
                    UserTask copy = new UserTask();
                    copy.copy(task);
                    Assertions.assertEquals(task.getFlowLastUpdateTime(), copy.getFlowLastUpdateTime());
                }
            }
        } finally {
            source.destroy();
        }
    }
}
