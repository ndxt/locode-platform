package net.locode.installation;

import com.alibaba.fastjson2.JSON;
import jakarta.persistence.Column;
import jakarta.persistence.Table;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.service.TenantManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.HashMap;
import java.util.Map;
import java.util.HashSet;
import java.util.Locale;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

/** Opt-in dedicated MySQL container only. Never points at the configured application database. */
@EnabledIfEnvironmentVariable(named = "LOCODE_BOOTSTRAP_TEST_MYSQL", matches = "jdbc:mysql://127\\.0\\.0\\.1:[0-9]+/")
class OfflineInstallerMySqlTest {
    @TempDir Path temporary;

    @Test
    void mysqlFirstInstallCreatesLatestSchemaAccountsAndNeverOverwritesOnRetry() throws Exception {
        withDatabase((context, jdbc) -> {
            OfflineInstaller installer = context.getBean(OfflineInstaller.class);
            installer.install();
            assertEveryPlatformEntityIsMapped(jdbc);
            for (String ruleId : new String[]{"idCard", "telephone", "mobile"}) {
                var rule = new net.locode.platform.resource.po.DataCheckRule();
                rule.setRuleFormula(jdbc.queryForObject("SELECT RULE_FORMULA FROM f_data_check_rule WHERE RULE_ID=?", String.class, ruleId));
                rule.setFaultMessage("invalid");
                String valid = "idCard".equals(ruleId) ? "11010519491231002X" : "13800138000";
                assertTrue(net.locode.platform.resource.utils.DataCheckResult.create().checkData(
                        Map.of("value", valid), rule, Map.of("checkValue", "value"), true, false), ruleId);
                assertFalse(net.locode.platform.resource.utils.DataCheckResult.create().checkData(
                        Map.of("value", "invalid"), rule, Map.of("checkValue", "value"), true, false), ruleId);
            }
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_data_check_rule WHERE RULE_PARAM_SUM <> JSON_LENGTH(RULE_PARAM_DESC)", Integer.class));
            assertEquals("inDictionary(param1, checkValue)", jdbc.queryForObject("SELECT RULE_FORMULA FROM f_data_check_rule WHERE RULE_ID='isInDictionary'", String.class));

            assertEquals("COMPLETE", jdbc.queryForObject("SELECT STAGE FROM f_installation_bootstrap", String.class));
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM f_user_info", Integer.class));
            assertEquals(10, jdbc.queryForObject("SELECT COUNT(*) FROM f_data_catalog WHERE TOP_UNIT IN ('system','jituo') AND CATALOG_CODE REGEXP '^(system|jituo)-(DT|PR|RT|ST|RL)$'", Integer.class));
            assertEquals(1000L, jdbc.queryForObject("SELECT user_number_limit FROM f_tenant_info WHERE top_unit='jituo'", Long.class));
            assertEquals(100L, jdbc.queryForObject("SELECT app_number_limit FROM f_tenant_info WHERE top_unit='jituo'", Long.class));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_application_info WHERE PROJECT_IDENTITY IS NULL", Integer.class));
            Path credentials = Path.of(context.getBean(OfflineInstallationProperties.class).getCredentialsFile());
            byte[] before = Files.readAllBytes(credentials);
            Map<String, Object> hashes = jdbc.queryForMap("SELECT USER_PIN FROM f_user_info WHERE LOGIN_NAME='admin'");
            assertTrue(hashes.get("USER_PIN").toString().startsWith("$2a$"));
            installer.install();
            assertArrayEquals(before, Files.readAllBytes(credentials));
            assertEquals(hashes, jdbc.queryForMap("SELECT USER_PIN FROM f_user_info WHERE LOGIN_NAME='admin'"));
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM f_tenant_info", Integer.class));
            // A customer may change the password after installation. A replay must preserve that change.
            jdbc.update("UPDATE f_user_info SET USER_PIN=? WHERE LOGIN_NAME='admin'", "$2a$10$customerChangedPasswordPlaceholder");
            installer.install();
            assertEquals("$2a$10$customerChangedPasswordPlaceholder", jdbc.queryForObject("SELECT USER_PIN FROM f_user_info WHERE LOGIN_NAME='admin'", String.class));
            assertArrayEquals(before, Files.readAllBytes(credentials));
            assertEquals("admin", JSON.parseObject(Files.readString(credentials)).getString("platformLogin"));
        });
    }

    @Test
    void failedAccountTransactionRollsBackAndResumesWithSameCredentials() throws Exception {
        withDatabase((context, jdbc) -> {
            TenantManager failingManager = mock(TenantManager.class);
            doThrow(new IllegalStateException("injected account transaction failure")).when(failingManager).createTenant(any());
            OfflineInstaller failing = new OfflineInstaller(context.getBean(DataSource.class), context.getBean(PlatformTransactionManager.class),
                    context.getBean(ApplicationProperties.class), context.getBean(OfflineInstallationProperties.class), context.getBean(PasswordEncoder.class),
                    context.getBean(UserInfoDao.class), context.getBean(TenantInfoDao.class), context.getBean(UnitInfoDao.class),
                    context.getBean(UserUnitDao.class), context.getBean(WorkGroupDao.class), failingManager);
            assertThrows(IllegalStateException.class, failing::install);
            assertEquals("SCHEMA_READY", jdbc.queryForObject("SELECT STAGE FROM f_installation_bootstrap", String.class));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_user_info", Integer.class));
            assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_data_catalog", Integer.class));
            Path credentials = Path.of(context.getBean(OfflineInstallationProperties.class).getCredentialsFile());
            byte[] original = Files.readAllBytes(credentials);
            context.getBean(OfflineInstaller.class).install();
            assertEquals("COMPLETE", jdbc.queryForObject("SELECT STAGE FROM f_installation_bootstrap", String.class));
            assertArrayEquals(original, Files.readAllBytes(credentials));
        });
    }

    @Test
    void partialSchemaAndNonemptySchemaReadyStateRequireManualReview() throws Exception {
        withDatabase((context, jdbc) -> {
            OfflineInstaller installer = context.getBean(OfflineInstaller.class);
            installer.install();
            Path credentials = Path.of(context.getBean(OfflineInstallationProperties.class).getCredentialsFile());
            byte[] original = Files.readAllBytes(credentials);
            jdbc.update("UPDATE f_installation_bootstrap SET STAGE='SCHEMA_FAILED'");
            assertThrows(IllegalStateException.class, installer::install);
            assertEquals("SCHEMA_FAILED", jdbc.queryForObject("SELECT STAGE FROM f_installation_bootstrap", String.class));
            jdbc.update("UPDATE f_installation_bootstrap SET STAGE='SCHEMA_READY'");
            assertThrows(IllegalStateException.class, installer::install);
            assertEquals("SCHEMA_READY", jdbc.queryForObject("SELECT STAGE FROM f_installation_bootstrap", String.class));
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM f_user_info", Integer.class));
            assertArrayEquals(original, Files.readAllBytes(credentials));
        });
    }

    @Test
    void refusesExistingDatabaseAndNeverCreatesCredentialsOrModifiesUserData() throws Exception {
        withDatabase((context, jdbc) -> {
            jdbc.execute("CREATE TABLE customer_marker (id INT PRIMARY KEY)");
            jdbc.execute("INSERT INTO customer_marker VALUES (7)");
            assertThrows(IllegalStateException.class, () -> context.getBean(OfflineInstaller.class).install());
            assertEquals(7, jdbc.queryForObject("SELECT id FROM customer_marker", Integer.class));
            assertFalse(Files.exists(Path.of(context.getBean(OfflineInstallationProperties.class).getCredentialsFile())));
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE()", Integer.class));
        });
    }

    private void withDatabase(DatabaseTest test) throws Exception {
        String base = System.getenv("LOCODE_BOOTSTRAP_TEST_MYSQL");
        String password = System.getenv("LOCODE_BOOTSTRAP_TEST_PASSWORD");
        String database = "locode_bootstrap_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        try (var connection = DriverManager.getConnection(base + "?allowPublicKeyRetrieval=true&useSSL=false", "root", password);
             var statement = connection.createStatement()) {
            statement.execute("CREATE DATABASE `" + database + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
            try (ConfigurableApplicationContext context = context(base + database, password, temporary.resolve(database + ".json"))) {
                test.run(context, new JdbcTemplate(context.getBean(DataSource.class)));
            } finally {
                // This generated test database exists only in the explicitly supplied localhost test container.
                statement.execute("DROP DATABASE `" + database + "`");
            }
        }
    }

    /** Include all current classpath platform PO mappings, not just the installer's critical release tables. */
    private void assertEveryPlatformEntityIsMapped(JdbcTemplate jdbc) throws Exception {
        var actualColumns = new HashSet<>(jdbc.queryForList("SELECT CONCAT(LOWER(TABLE_NAME),':',LOWER(COLUMN_NAME)) FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()", String.class));
        var actualTables = new HashSet<>(jdbc.queryForList("SELECT LOWER(TABLE_NAME) FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE()", String.class));
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Table.class));
        var entityTables = new HashSet<String>();
        int mappedColumns = 0;
        for (var definition : scanner.findCandidateComponents("net.locode.platform")) {
            Class<?> entity = Class.forName(definition.getBeanClassName(), false, getClass().getClassLoader());
            String table = entity.getAnnotation(Table.class).name().toLowerCase(Locale.ROOT);
            assertTrue(actualTables.contains(table), "Missing platform entity table: " + table);
            entityTables.add(table);
            for (Class<?> current = entity; current != Object.class; current = current.getSuperclass()) {
                for (var field : current.getDeclaredFields()) {
                    Column column = field.getAnnotation(Column.class);
                    if (column != null) {
                        String name = column.name().isBlank() ? field.getName() : column.name();
                        String key = table + ":" + name.toLowerCase(Locale.ROOT);
                        assertTrue(actualColumns.contains(key), "Missing platform entity column: " + key);
                        mappedColumns++;
                    }
                }
            }
        }
        assertTrue(entityTables.size() >= 80, "Entity scan must include current core and adaptor tables");
        assertTrue(mappedColumns >= 1000, "Entity scan must include current core and adaptor column mappings");
    }

    private ConfigurableApplicationContext context(String url, String password, Path credentials) {
        Map<String, Object> settings = new HashMap<>();
        settings.put("framework.jdbc.url", url + "?allowPublicKeyRetrieval=true&useSSL=false&serverTimezone=Asia/Shanghai");
        settings.put("framework.jdbc.username", "root");
        settings.put("framework.jdbc.password", password);
        settings.put("framework.app.psw-encrypt-type", "BCrypt");
        settings.put("framework.cache-redis.enabled", false);
        settings.put("spring.main.banner-mode", "off");
        settings.put("locode.bootstrap.credentials-file", credentials.toString());
        settings.put("locode.bootstrap.tenant-use-limit-days", 3650);
        settings.put("locode.bootstrap.tenant-user-number-limit", 1000);
        settings.put("locode.bootstrap.tenant-unit-number-limit", 100);
        settings.put("locode.bootstrap.tenant-app-number-limit", 100);
        settings.put("locode.bootstrap.tenant-service-number-limit", 100);
        settings.put("locode.bootstrap.tenant-file-space-limit", 107374182400L);
        settings.put("locode.bootstrap.tenant-data-space-limit", 107374182400L);
        SpringApplication application = new SpringApplication(OfflineInstallationApplication.class);
        application.setWebApplicationType(WebApplicationType.NONE);
        application.addInitializers(context -> context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("isolated-mysql-test", settings)));
        return application.run();
    }

    @FunctionalInterface private interface DatabaseTest { void run(ConfigurableApplicationContext context, JdbcTemplate jdbc) throws Exception; }
}
