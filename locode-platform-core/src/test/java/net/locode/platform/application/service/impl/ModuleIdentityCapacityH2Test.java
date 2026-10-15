package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.regex.Pattern;

class ModuleIdentityCapacityH2Test {
    @ParameterizedTest
    @ValueSource(strings = {"locode-background-apis/src/main/resources/db/bootstrap/createTables.sql",
            "locode-background-apis/src/test/resources/schema.sql"})
    void actualSchemaPersistsFullApplicationIdAndBoundedCommonIdentity(String schemaPath) throws Exception {
        Path repository = Path.of("").toAbsolutePath();
        while (!Files.exists(repository.resolve("locode-background-apis/src/main/resources/db/bootstrap/createTables.sql"))) {
            repository = repository.getParent();
            Assertions.assertNotNull(repository, "Repository schema must be available");
        }
        String schema = Files.readString(repository.resolve(schemaPath));
        var table = Pattern.compile("(?is)CREATE TABLE `f_module_info`\\s*\\((.*?)\\)\\s*(?:ENGINE[^;]*)?;").matcher(schema);
        Assertions.assertTrue(table.find(), "The real module table definition must be tested");
        String columns = table.group(1).replaceAll("(?i)CHARACTER SET \\w+", "")
                .replaceAll("(?i)COLLATE \\w+", "");
        SingleConnectionDataSource dataSource = new SingleConnectionDataSource(
                "jdbc:h2:mem:module_capacity_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(dataSource);
            jdbc.execute("CREATE TABLE F_MODULE_INFO (" + columns + ")");
            ModuleInfoDao modules = new ModuleInfoDao(); modules.setDataSource(dataSource);
            ApplicationManagerImpl applications = new ApplicationManagerImpl();
            ReflectionTestUtils.setField(applications, "moduleInfoDao", modules);
            UserInfo user = new UserInfo(); user.setUserCode("fixture");
            String applicationId = "A".repeat(32);
            ReflectionTestUtils.invokeMethod(applications, "createDefaultModules", applicationId, user);
            ModuleInfo common = modules.getCommonModule(applicationId);
            Assertions.assertNotNull(common);
            Assertions.assertEquals(applicationId, common.getApplicationId());
            Assertions.assertEquals(ModuleInfo.commonModuleId(applicationId), common.getModuleId());
            Assertions.assertEquals(32, common.getModuleId().length());
            jdbc.update("INSERT INTO F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE,MODULE_NAME) VALUES(?,?,'C','Existing common')",
                    "existing_actual_common", "existing");
            Assertions.assertEquals("existing_actual_common", modules.requireCommonModuleId("existing"));
            Assertions.assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM F_MODULE_INFO", Integer.class));
            for (String suffix : java.util.List.of("_db", "_files", "_flow")) {
                jdbc.update("INSERT INTO F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_TYPE,MODULE_NAME) VALUES(?,?,'C','Retired storage')",
                        "existing" + suffix, "existing");
            }
            var beforeLookup = jdbc.queryForList("SELECT * FROM F_MODULE_INFO ORDER BY MODULE_ID");
            Assertions.assertEquals("existing_actual_common", modules.requireCommonModuleId("existing"));
            Assertions.assertEquals(beforeLookup, jdbc.queryForList("SELECT * FROM F_MODULE_INFO ORDER BY MODULE_ID"));
        } finally {
            dataSource.destroy();
        }
    }
}
