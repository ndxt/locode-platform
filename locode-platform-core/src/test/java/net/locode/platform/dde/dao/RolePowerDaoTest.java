package net.locode.platform.dde.dao;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.dde.po.RolePower;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** 默认使用隔离的 H2；指定环境变量时在专用 MySQL test 库的会话临时表运行同一组 DAO 测试。 */
class RolePowerDaoTest {
    private SingleConnectionDataSource dataSource;
    private JdbcTemplate jdbc;
    private RolePowerDao dao;
    private ModuleInfoDao modules;

    @BeforeEach
    void setUp() {
        String url = System.getenv("LOCODE_REFACTOR_TEST_URL");
        boolean mysql = url != null && !url.isBlank();
        if (mysql && !url.matches("jdbc:mysql://[^/]+/test(?:\\?.*)?")) {
            throw new IllegalArgumentException("数据库集成测试仅允许专用 test 库");
        }
        dataSource = new SingleConnectionDataSource(mysql ? url
            : "jdbc:h2:mem:role_power_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE",
            mysql ? System.getenv("LOCODE_REFACTOR_TEST_USER") : "sa",
            mysql ? System.getenv("LOCODE_REFACTOR_TEST_PASSWORD") : "", true);
        jdbc = new JdbcTemplate(dataSource);
        String create = mysql ? "create temporary table " : "create table ";
        jdbc.execute(create + "f_role_power (role_code varchar(32), opt_api_id varchar(32), power_type varchar(1) not null, "
            + "opt_scope_codes varchar(1000), last_updator varchar(32), last_update_time timestamp, primary key(role_code,opt_api_id))");
        for (String table : List.of("f_opt_api_info", "f_opt_api_draft")) {
            jdbc.execute(create + table + " (opt_api_id varchar(32) primary key, application_id varchar(32), "
                + "module_id varchar(32), route_url varchar(128), is_deleted varchar(1))");
        }
        jdbc.execute(create + "f_module_info (module_id varchar(32) primary key, application_id varchar(32), "
            + "pre_module_id varchar(32), module_name varchar(100), module_type varchar(1), page_code varchar(32), "
            + "is_in_toolbar varchar(1), order_ind bigint, icon_uri varchar(100), module_config varchar(1000), "
            + "module_desc varchar(1000), create_time timestamp, creator varchar(32), last_updator varchar(32), "
            + "last_update_time timestamp, source_id varchar(32))");
        dao = new RolePowerDao();
        dao.setDataSource(dataSource);
        modules = new ModuleInfoDao();
        modules.setDataSource(dataSource);
        jdbc.update("insert into f_opt_api_info(opt_api_id,application_id,module_id) values ('published','app','menu')");
        jdbc.update("insert into f_opt_api_draft(opt_api_id,application_id,module_id) values ('draft','app','menu')");
        jdbc.update("insert into f_opt_api_info(opt_api_id,application_id) values ('foreign','other-app')");
        jdbc.update("insert into f_module_info(module_id,application_id,module_type,is_in_toolbar) values ('menu','app','O','T')");
        jdbc.update("insert into f_module_info(module_id,application_id,module_type) values ('foreign-menu','other-app','O')");
        grant("published", "A", "all");
        grant("draft", "A", null);
        grant("menu", "M", null);
        grant("foreign", "A", null);
        grant("foreign-menu", "M", null);
    }

    private void grant(String id, String type, String scope) {
        jdbc.update("insert into f_role_power(role_code,opt_api_id,power_type,opt_scope_codes) values ('reader',?,?,?)", id, type, scope);
    }

    @AfterEach
    void tearDown() {
        if (dataSource != null) {
            dataSource.destroy();
        }
    }

    @Test
    void applicationSnapshotIncludesBothTypesAndDraftOnlyApis() {
        List<RolePower> powers = dao.listRolePowersByRoleAndApplication("reader", "app");
        assertEquals(Set.of("published", "draft", "menu"),
            new java.util.HashSet<>(powers.stream().map(RolePower::getOptApiId).toList()));
        assertEquals("M", powers.stream().filter(p -> p.getOptApiId().equals("menu")).findFirst().orElseThrow().getPowerType());
        assertEquals(Set.of("draft"), dao.filterApiIdsByApplication(List.of("draft", "menu", "foreign"), "app"));
        assertEquals(Set.of("menu"), dao.filterModuleIdsByApplication(List.of("menu", "foreign-menu"), "app"));
        assertEquals(3, dao.listPermissionTopology("app").size());
    }

    @Test
    void apiExecutionAndMenusUseIndependentTypes() {
        assertEquals(Set.of("published"), dao.listApiIdsByRoleCodesAndAppId(List.of("reader"), "app"));
        List<String> apiRoles = dao.listRoleCodesByApiId("menu");
        assertTrue(apiRoles == null || apiRoles.isEmpty());
        assertFalse(dao.apiHasDataScopeConfigured("menu"));
        assertEquals(List.of("menu"), modules.listUserOptModules("app", List.of("reader")).stream()
            .map(net.locode.platform.application.po.ModuleInfo::getModuleId).toList());
        dao.deleteTargetPower("M", "menu");
        assertTrue(modules.listUserOptModules("app", List.of("reader")).isEmpty());
        assertEquals(List.of("reader"), dao.listRoleCodesByApiId("published"));
    }

    @Test
    void applicationCleanupDeletesBothTypesAndPreservesOtherApplications() {
        dao.deleteRolePowersByApp("app");
        assertEquals(List.of("foreign", "foreign-menu"), jdbc.queryForList(
            "select opt_api_id from f_role_power order by opt_api_id", String.class));
    }

    @Test
    void typedTargetResolutionSupportsModulesAndDraftOnlyApis() {
        assertEquals("app", dao.findTargetApplicationId("M", "menu"));
        assertEquals("app", dao.findTargetApplicationId("A", "draft"));
        assertNull(dao.findTargetApplicationId("A", "menu"));
    }
}
