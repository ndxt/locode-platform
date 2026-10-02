package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.po.ApplicationInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

class ApplicationConfigurationDaoH2Test {
    @Test
    void actualSqlReadsHiddenCredentialsAndKeepsTwoCasDomainsSeparate() throws Exception {
        SingleConnectionDataSource platform = new SingleConnectionDataSource(
                "jdbc:h2:mem:configuration_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        try {
            JdbcTemplate jdbc = schema(platform);
            ApplicationInfoDao dao = new ApplicationInfoDao(); dao.setDataSource(platform);
            ApplicationInfo application = dao.getApplicationForUpdate("app");
            Assertions.assertNotNull(application);
            Assertions.assertEquals("secret-ciphertext", application.getGitConfig().getString("tokenCiphertext"),
                    "Hidden HTTP serialization must not disable ORM reads of the stored credential");
            Assertions.assertFalse(JSON.toJSONString(application).contains("secret-ciphertext"));
            JSONObject newGit = JSONObject.of("tokenCiphertext", "new-ciphertext", "enabled", true);
            Assertions.assertEquals(1, dao.updateGitConfiguration("app", 7L, newGit, "git-admin"));
            Assertions.assertEquals(0, dao.updateGitConfiguration("app", 7L, JSONObject.of("enabled", false), "stale-admin"));
            ApplicationInfo afterGit = dao.getObjectById("app");
            Assertions.assertEquals(8L, afterGit.getGitConfigRevision());
            Assertions.assertEquals(5L, afterGit.getProjectRevision()); Assertions.assertEquals(3L, afterGit.getGeneration());
            Assertions.assertEquals("old", afterGit.getAppSetUp().getJSONObject("im").getString("extension"));
            afterGit.setAppName("Renamed"); afterGit.setAppSetUp(JSONObject.of("useCss", true, "im", JSONObject.of("extension", "old")));
            afterGit.setLastUpdator("developer"); afterGit.setLastUpdateTime(new java.util.Date());
            Assertions.assertEquals(1, dao.updateApplicationInfoFields(afterGit, List.of("appName", "appSetUp"), 5L));
            Assertions.assertEquals(5L, dao.getObjectById("app").getProjectRevision(), "The field writer leaves counting to the shared project scope");
            Assertions.assertEquals(1, dao.advanceContentCounters("app", "AAAAAAAAAAAAAAAAAAAAAA", 5L, 3L, false, "developer"));
            Assertions.assertEquals(0, dao.updateApplicationInfoFields(afterGit, List.of("appName"), 5L));
            ApplicationInfo afterRuntime = dao.getObjectById("app");
            Assertions.assertEquals("Renamed", afterRuntime.getAppName());
            Assertions.assertEquals(6L, afterRuntime.getProjectRevision()); Assertions.assertEquals(8L, afterRuntime.getGitConfigRevision());
            Assertions.assertEquals(3L, afterRuntime.getGeneration());
            Assertions.assertEquals("new-ciphertext", afterRuntime.getGitConfig().getString("tokenCiphertext"));
            Assertions.assertEquals("AAAAAAAAAAAAAAAAAAAAAA", afterRuntime.getProjectIdentity());
            Assertions.assertThrows(IllegalArgumentException.class,
                    () -> dao.updateApplicationInfoFields(afterRuntime, List.of("gitConfig"), 6L));
            Assertions.assertEquals(8L, jdbc.queryForObject("select git_config_revision from f_application_info where application_id='app'", Long.class));
        } finally {
            platform.destroy();
        }
    }

    @Test
    void migrationRequiresAllThreeOriginalCountersInOneAtomicSqlStatement() throws Exception {
        SingleConnectionDataSource platform = new SingleConnectionDataSource(
                "jdbc:h2:mem:migration_cas_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        try {
            schema(platform);
            ApplicationInfoDao dao = new ApplicationInfoDao(); dao.setDataSource(platform);
            ApplicationInfo application = dao.getApplicationForUpdate("app");
            application.setGitConfig(null); application.setAppSetUp(JSONObject.of("useCss", true));
            application.setGitConfigRevision(8L); application.setProjectRevision(6L); application.setGeneration(4L);
            application.setLastUpdator("admin"); application.setLastUpdateTime(new java.util.Date());
            Assertions.assertEquals(0, dao.applyConfigurationMigration(application, 7L, 5L, 2L));
            Assertions.assertEquals("secret-ciphertext", dao.getObjectById("app").getGitConfig().getString("tokenCiphertext"));
            Assertions.assertEquals(1, dao.applyConfigurationMigration(application, 7L, 5L, 3L));
            ApplicationInfo migrated = dao.getObjectById("app");
            Assertions.assertNull(migrated.getGitConfig()); Assertions.assertTrue(migrated.getAppSetUp().getBooleanValue("useCss"));
            Assertions.assertEquals(8L, migrated.getGitConfigRevision()); Assertions.assertEquals(6L, migrated.getProjectRevision());
            Assertions.assertEquals(4L, migrated.getGeneration());
            Assertions.assertEquals(0, dao.applyConfigurationMigration(application, 7L, 5L, 3L));
        } finally {
            platform.destroy();
        }
    }

    private static JdbcTemplate schema(SingleConnectionDataSource platform) {
        JdbcTemplate jdbc = new JdbcTemplate(platform);
        List<String> columns = new ArrayList<>();
        for (Field field : ApplicationInfo.class.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String type = field.getType() == JSONObject.class ? "clob"
                    : field.getType() == java.util.Date.class ? "timestamp"
                    : field.getType() == Long.class ? "bigint" : "varchar(2000)";
            columns.add(column.name() + " " + type + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        jdbc.execute("create table F_APPLICATION_INFO (" + String.join(",", columns) + ")");
        jdbc.update("insert into f_application_info(application_id,top_unit,app_name,app_status,project_identity,git_config_revision,project_revision,generation,git_config,app_set_up) values(?,?,?,?,?,?,?,?,?,?)",
                "app", "tenant", "Original", "T", "AAAAAAAAAAAAAAAAAAAAAA", 7L, 5L, 3L,
                JSONObject.of("tokenCiphertext", "secret-ciphertext").toJSONString(),
                JSONObject.of("im", JSONObject.of("extension", "old")).toJSONString());
        return jdbc;
    }
}
