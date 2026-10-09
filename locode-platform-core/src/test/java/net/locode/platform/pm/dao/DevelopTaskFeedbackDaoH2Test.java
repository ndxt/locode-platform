package net.locode.platform.pm.dao;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.UUID;

class DevelopTaskFeedbackDaoH2Test {
    @Test
    void deleteWriteCannotRemoveAssignedClosedForeignReporterOrForeignApplicationRows() {
        SingleConnectionDataSource dataSource = new SingleConnectionDataSource(
            "jdbc:h2:mem:feedback_delete_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(dataSource);
            jdbc.execute("create table f_develop_task_info (TASK_ID varchar(32) primary key, TOP_UNIT varchar(32),"
                + " APPLICATION_ID varchar(32), TASK_REPORTER varchar(32), TASK_STATE varchar(1), TASK_OFFICER varchar(32))");
            jdbc.execute("create table f_develop_task_log (LOG_ID varchar(32) primary key, TASK_ID varchar(32),"
                + " TOP_UNIT varchar(32), APPLICATION_ID varchar(32))");
            jdbc.update("insert into f_develop_task_info values('own','tenant','app','user','O',null)");
            jdbc.update("insert into f_develop_task_info values('assigned','tenant','app','user','O','dev')");
            jdbc.update("insert into f_develop_task_info values('closed','tenant','app','user','C',null)");
            jdbc.update("insert into f_develop_task_info values('other','tenant','app','other-user','O',null)");
            jdbc.update("insert into f_develop_task_info values('foreign-app','tenant','other-app','user','O',null)");
            jdbc.update("insert into f_develop_task_info values('foreign-tenant','other-tenant','app','user','O',null)");
            jdbc.update("insert into f_develop_task_log values('meta','own','tenant','app')");
            jdbc.update("insert into f_develop_task_log values('foreign-log','other','tenant','app')");
            DevelopTaskInfoDao tasks = new DevelopTaskInfoDao();
            tasks.setDataSource(dataSource);
            DevelopTaskLogDao logs = new DevelopTaskLogDao();
            logs.setDataSource(dataSource);

            for (String id : new String[]{"assigned", "closed", "other", "foreign-app", "foreign-tenant"}) {
                Assertions.assertEquals(0, tasks.deleteOwnUnassignedFeedback(id, "tenant", "app", "user"), id);
            }
            Assertions.assertEquals(1, tasks.deleteOwnUnassignedFeedback("own", "tenant", "app", "user"));
            logs.deleteIssueLogs("own", "tenant", "app");
            Assertions.assertEquals(5, jdbc.queryForObject("select count(*) from f_develop_task_info", Integer.class));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from f_develop_task_log", Integer.class));
            Assertions.assertEquals("foreign-log", jdbc.queryForObject("select LOG_ID from f_develop_task_log", String.class));
        } finally {
            dataSource.destroy();
        }
    }
}
