package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.migration.service.MigrationNativeAdapter;
import net.locode.platform.migration.service.MigrationPlatformSql;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.migration.service.MigrationSqlRegistry;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.*;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/** Executes the shipped editable SQL against real JDBC transactions and real native entity columns. */
class MigrationPlatformSqlTest {
    JdbcDataSource ds; JdbcTemplate jdbc; TransactionTemplate tx; MigrationPlatformSql sql; Map<String, JSONObject> nodes;
    static final Map<String, Class<?>> ENTITIES = Map.of("UNIT", UnitInfo.class, "USER", UserInfo.class, "ROLE", RoleInfo.class,
            "USER_UNIT", UserUnit.class, "USER_ROLE", UserRole.class, "CATALOG", DataCatalog.class, "DICTIONARY", DataDictionary.class);
    @BeforeEach void prepare() throws Exception {
        ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_UPPER=false;DB_CLOSE_DELAY=-1");
        jdbc = new JdbcTemplate(ds); tx = new TransactionTemplate(new DataSourceTransactionManager(ds)); nodes = new HashMap<>();
        try (var paths = Files.list(Path.of("src/test/resources/migration/workbench/基础数据迁移"))) {
            for (Path path : paths.filter(p -> p.toString().endsWith("SQL.api.json")).toList()) {
                for (JSONObject node : JSONObject.parseObject(Files.readString(path)).getJSONArray("nodes").toJavaList(JSONObject.class)) {
                    nodes.put(node.getString("id"), node.getJSONObject("config"));
                }
            }
        }
        for (Class<?> entity : ENTITIES.values()) {
            List<String> columns = new ArrayList<>(), ids = new ArrayList<>();
            for (var field : entity.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class); if (column == null) { continue; }
                String type = Date.class.isAssignableFrom(field.getType()) ? "timestamp" : Number.class.isAssignableFrom(field.getType()) ? "decimal(20,0)" : "varchar(4000)";
                columns.add(column.name().toUpperCase(Locale.ROOT) + " " + type); if (field.isAnnotationPresent(Id.class)) { ids.add(column.name().toUpperCase(Locale.ROOT)); }
            }
            jdbc.execute("create table " + entity.getAnnotation(Table.class).name().toUpperCase(Locale.ROOT) + " (" + String.join(",", columns) + ",primary key(" + String.join(",", ids) + "))");
        }
        MigrationSqlRegistry registry = Mockito.mock(MigrationSqlRegistry.class);
        Mockito.when(registry.load()).thenReturn(new MigrationSqlRegistry.Definition("test", nodes, new JSONObject(), List.of()));
        sql = new MigrationPlatformSql(registry, ds);
    }
    JSONObject row(String model) {
        JSONObject r = JSONObject.of("topUnit", MigrationPolicy.TENANT, "applicationId", MigrationPolicy.APPLICATION, "creator", "admin", "lastUpdator", "admin", "createTime", new Date(), "lastUpdateTime", new Date());
        for (var field : ENTITIES.get(model).getDeclaredFields()) { if (field.isAnnotationPresent(Id.class)) { r.put(field.getName(), "legacy-" + field.getName()); } }
        if (model.equals("USER_UNIT")) { r.put("userCode", "legacy-userCode"); r.put("unitCode", "legacy-unitCode"); }
        r.put("roleType", "S"); r.put("catalogStyle", "D"); return r;
    }
    @Test void everyShippedInsertAndSelectUsesRealNativeColumnsAndAcceptsNullableFields() {
        tx.executeWithoutResult(status -> { for (String model : ENTITIES.keySet()) { sql.write(model, ENTITIES.get(model), row(model), true, List.of()); } });
        for (String model : ENTITIES.keySet()) { Assertions.assertDoesNotThrow(() -> sql.query(model)); }
        Assertions.assertEquals("legacy-unitCode", sql.query("UNIT").get(0).getString("unitCode"));
        Assertions.assertEquals(1, sql.query("USER").size());
    }
    @Test void updateIsScopedAndProtectsPasswordAndTransactionRollback() {
        JSONObject role = row("ROLE"); role.put("roleName", "before");
        tx.executeWithoutResult(status -> sql.write("ROLE", RoleInfo.class, role, true, List.of()));
        role.put("roleName", "after"); role.put("topUnit", "foreign");
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> sql.write("ROLE", RoleInfo.class, role, false, List.of("roleName"))));
        role.put("topUnit", MigrationPolicy.TENANT);
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> { sql.write("ROLE", RoleInfo.class, role, false, List.of("roleName")); throw new IllegalStateException("rollback"); }));
        Assertions.assertEquals("before", sql.query("ROLE").get(0).getString("roleName"));
        JSONObject user = row("USER"); user.put("userPin", "must-not-change");
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> sql.write("USER", UserInfo.class, user, false, List.of("userPin"))));
        Assertions.assertThrows(RuntimeException.class, () -> sql.write("ROLE", RoleInfo.class, role, true, List.of()));
    }
    @Test void modifiedSqlCannotExpandWriteScopeOrDeleteRows() {
        JSONObject role = row("ROLE");
        nodes.get("insert_ROLE").put("runSql", "delete from F_ROLE_INFO");
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> sql.write("ROLE", RoleInfo.class, role, true, List.of())));
        nodes.get("update_ROLE_roleName").put("runSql", "update F_ROLE_INFO set ROLE_NAME=:roleName");
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> sql.write("ROLE", RoleInfo.class, role, false, List.of("roleName"))));
    }
    @Test void newUserAndFirstMembershipCommitTogetherAndKeepLegacyCode() {
        assertInitialMembership(false);
    }
    @Test void missingPositionRollsBackNewUserAndFirstMembershipTogether() {
        assertInitialMembership(true);
    }
    void assertInitialMembership(boolean missingPosition) {
        var users = Mockito.mock(net.locode.platform.system.service.UserInfoManager.class);
        var units = Mockito.mock(net.locode.platform.system.service.OrganizeManager.class);
        var relations = Mockito.mock(net.locode.platform.system.dao.UserUnitDao.class);
        var dictionary = Mockito.mock(net.locode.platform.resource.service.DictionaryManager.class);
        Mockito.when(users.getUserByCode(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0); if (jdbc.queryForObject("select count(*) from F_USER_INFO where USER_CODE=?", Integer.class, id) == 0) { return null; }
            UserInfo user = new UserInfo(); user.setUserCode(id); user.setLoginName("legacy-login"); user.setUserType("M"); return user;
        });
        UnitInfo unit = new UnitInfo(); unit.setUnitCode("unit"); unit.setTopUnit(MigrationPolicy.TENANT);
        Mockito.when(units.getUnitByCode("unit")).thenReturn(unit);
        Mockito.when(dictionary.listDataDictionaries(Mockito.anyMap())).thenReturn(missingPosition ? List.of() : List.of(new DataDictionary()));
        var adapter = new MigrationNativeAdapter(users, units, Mockito.mock(net.locode.platform.system.service.RolePowerManager.class), dictionary, relations,
                Mockito.mock(net.locode.platform.application.service.ApplicationResourcesManager.class), ds);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "platformSql", sql);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "tenantManager", Mockito.mock(net.locode.platform.system.service.TenantManager.class));
        var properties = new net.locode.platform.config.ApplicationProperties(); properties.setApp(new net.locode.platform.config.ApplicationProperties.AppConfig());
        properties.getApp().setPswValidityPeriod(90); org.springframework.test.util.ReflectionTestUtils.setField(adapter, "properties", properties);
        JSONObject user = JSONObject.of("loginName", "legacy-login", "userName", "旧账号", "userStatus", "T");
        JSONObject initial = JSONObject.of("unitCode", "unit", "userStation", "station", "userRank", "rank", "relType", "T", "rankMemo", "");
        try (var cache = Mockito.mockStatic(net.locode.platform.framework.dictionary.CodeRepositoryCache.class)) {
            if (missingPosition) {
                Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.USER, "old-user", user, "admin", initial)));
                Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_USER_INFO", Integer.class));
                Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_USER_UNIT", Integer.class));
            } else {
                tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.USER, "old-user", user, "admin", initial));
                Assertions.assertEquals("old-user", jdbc.queryForObject("select USER_CODE from F_USER_INFO", String.class));
                Assertions.assertEquals("old-user", jdbc.queryForObject("select USER_CODE from F_USER_UNIT", String.class));
                Assertions.assertEquals(MigrationPolicy.TENANT, jdbc.queryForObject("select TOP_UNIT from F_USER_UNIT", String.class));
            }
        }
    }

    @Test void explicitTopLevelRootAndChildrenUseNativePathsAndRejectInvalidParents() {
        var units = Mockito.mock(net.locode.platform.system.service.OrganizeManager.class);
        Mockito.when(units.getUnitByCode(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            if ("foreign".equals(id)) { UnitInfo foreign = new UnitInfo(); foreign.setUnitCode(id); foreign.setTopUnit("another-tenant"); foreign.setUnitPath("/foreign"); return foreign; }
            return sql.query("UNIT").stream().filter(r -> id.equals(r.getString("unitCode"))).findFirst().map(r -> { UnitInfo value = r.toJavaObject(UnitInfo.class); value.setTopUnit(MigrationPolicy.TENANT); return value; }).orElse(null);
        });
        var adapter = new MigrationNativeAdapter(Mockito.mock(net.locode.platform.system.service.UserInfoManager.class), units,
                Mockito.mock(net.locode.platform.system.service.RolePowerManager.class), Mockito.mock(net.locode.platform.resource.service.DictionaryManager.class),
                Mockito.mock(net.locode.platform.system.dao.UserUnitDao.class), Mockito.mock(net.locode.platform.application.service.ApplicationResourcesManager.class), ds);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "platformSql", sql);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "tenantManager", Mockito.mock(net.locode.platform.system.service.TenantManager.class));
        try (var cache = Mockito.mockStatic(net.locode.platform.framework.dictionary.CodeRepositoryCache.class)) {
            JSONObject root = JSONObject.of("unitName", "江苏省商务厅", "unitStatus", "T", "parentUnit", null);
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.UNIT, "1", root, "admin", null));
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.UNIT, "child", JSONObject.of("unitName", "处室", "parentUnit", "1", "unitStatus", "T"), "admin", null));
            Assertions.assertNull(jdbc.queryForObject("select PARENT_UNIT from F_UNIT_INFO where UNIT_CODE='1'", String.class));
            Assertions.assertEquals("/1", jdbc.queryForObject("select UNIT_PATH from F_UNIT_INFO where UNIT_CODE='1'", String.class));
            Assertions.assertEquals("/1/child", jdbc.queryForObject("select UNIT_PATH from F_UNIT_INFO where UNIT_CODE='child'", String.class));
            Assertions.assertEquals(MigrationPolicy.TENANT, jdbc.queryForObject("select TOP_UNIT from F_UNIT_INFO where UNIT_CODE='1'", String.class));
            for (JSONObject invalid : List.of(JSONObject.of("unitName", "missing field"), JSONObject.of("parentUnit", "missing"), JSONObject.of("parentUnit", "foreign"), JSONObject.of("parentUnit", ""))) {
                Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.UNIT, "bad", invalid, "admin", null)));
            }
            Assertions.assertEquals(2, sql.query("UNIT").size());
        }
    }
    @Test void sixStagesKeepNativeCodesPathsAndMembershipsInRealSql() {
        var users = Mockito.mock(net.locode.platform.system.service.UserInfoManager.class);
        var units = Mockito.mock(net.locode.platform.system.service.OrganizeManager.class);
        var roles = Mockito.mock(net.locode.platform.system.service.RolePowerManager.class);
        var relations = Mockito.mock(net.locode.platform.system.dao.UserUnitDao.class);
        var dictionary = Mockito.mock(net.locode.platform.resource.service.DictionaryManager.class);
        Mockito.when(units.getUnitByCode(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            return sql.query("UNIT").stream().filter(r -> id.equals(r.getString("unitCode"))).map(r -> { UnitInfo value = r.to(UnitInfo.class); value.setTopUnit(MigrationPolicy.TENANT); return value; }).findFirst().orElse(null);
        });
        Mockito.when(users.getUserByCode(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            if (jdbc.queryForObject("select count(*) from F_USER_INFO where USER_CODE=?", Integer.class, id) == 0) { return null; }
            UserInfo value = new UserInfo(); value.setUserCode(id); value.setLoginName("legacy-login"); value.setUserType("M"); return value;
        });
        Mockito.when(roles.getRoleByCode(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            return sql.query("ROLE").stream().filter(r -> id.equals(r.getString("roleCode"))).map(r -> { RoleInfo value = r.to(RoleInfo.class); value.setRoleType("S"); value.setTopUnit(MigrationPolicy.TENANT); value.setApplicationId(MigrationPolicy.APPLICATION); return value; }).findFirst().orElse(null);
        });
        Mockito.when(dictionary.getDataCatalog(Mockito.anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            return sql.query("CATALOG").stream().filter(r -> id.equals(r.getString("catalogCode"))).map(r -> { DataCatalog value = r.to(DataCatalog.class); value.setTopUnit(MigrationPolicy.TENANT); return value; }).findFirst().orElse(null);
        });
        Mockito.when(dictionary.listDataDictionaries(Mockito.anyMap())).thenAnswer(call -> {
            Map<String, Object> filter = call.getArgument(0);
            return sql.query("DICTIONARY").stream().filter(r -> filter.entrySet().stream().allMatch(e -> Objects.equals(r.get(e.getKey()), e.getValue()))).map(r -> r.to(DataDictionary.class)).toList();
        });
        Mockito.when(relations.isInTenant(Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> jdbc.queryForObject("select count(*) from F_USER_UNIT where TOP_UNIT=? and USER_CODE=?", Integer.class, call.getArgument(0), call.getArgument(1)) > 0);
        Mockito.when(relations.listUserTenantCodes(Mockito.anyString())).thenAnswer(call -> jdbc.queryForList("select distinct TOP_UNIT from F_USER_UNIT where USER_CODE=?", String.class, call.getArgument(0, String.class)));
        Mockito.when(units.listUserUnits(Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> sql.query("USER_UNIT").stream().filter(r -> Objects.equals(r.getString("userCode"), call.getArgument(1))).map(r -> r.to(UserUnit.class)).toList());
        var adapter = new MigrationNativeAdapter(users, units, roles, dictionary, relations, Mockito.mock(net.locode.platform.application.service.ApplicationResourcesManager.class), ds);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "platformSql", sql);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "tenantManager", Mockito.mock(net.locode.platform.system.service.TenantManager.class));
        var properties = new net.locode.platform.config.ApplicationProperties(); properties.setApp(new net.locode.platform.config.ApplicationProperties.AppConfig()); properties.getApp().setPswValidityPeriod(90);
        org.springframework.test.util.ReflectionTestUtils.setField(adapter, "properties", properties);
        JSONObject root = row("UNIT"); root.putAll(JSONObject.of("unitCode", "root", "unitPath", "/root", "unitName", "目标厅机关", "unitStatus", "T"));
        tx.executeWithoutResult(status -> sql.write("UNIT", UnitInfo.class, root, true, List.of()));
        try (var cache = Mockito.mockStatic(net.locode.platform.framework.dictionary.CodeRepositoryCache.class); var security = Mockito.mockStatic(net.locode.platform.framework.certification.SecurityMetadata.class)) {
            for (String type : List.of("ST", "RT", "DT")) {
                String catalog = MigrationPolicy.TENANT + "-" + type;
                tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.POSITION, MigrationNativeAdapter.key(catalog), JSONObject.of("catalogName", type, "catalogType", "L"), "admin", null));
                tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.POSITION, MigrationNativeAdapter.key(catalog, type), JSONObject.of("dataValue", "原生" + type, "dataStatus", "T"), "admin", null));
            }
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.UNIT, "old-child", JSONObject.of("parentUnit", "root", "unitName", "下级机构", "unitType", "DT", "unitStatus", "T"), "admin", null));
            JSONObject initial = JSONObject.of("unitCode", "old-child", "userStation", "ST", "userRank", "RT", "relType", "T", "rankMemo", "");
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.USER, "old-user", JSONObject.of("loginName", "legacy-login", "userName", "测试人员", "userStatus", "T"), "admin", initial));
            Assertions.assertFalse(initial.containsKey("userCode"), "writing the first membership must not mutate its input");
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.ROLE, "old-role", JSONObject.of("roleName", "审批员", "roleDesc", "仅业务角色"), "admin", null));
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.USER_UNIT, "other-membership", JSONObject.of("userCode", "old-user", "unitCode", "root", "userStation", "ST", "userRank", "RT", "relType", "F", "rankMemo", "兼职"), "admin", null));
            tx.executeWithoutResult(status -> adapter.apply(net.locode.platform.migration.dto.MigrationObjectType.USER_ROLE, MigrationNativeAdapter.key("old-user", "old-role"), new JSONObject(), "admin", null));
            Assertions.assertEquals("/root/old-child", jdbc.queryForObject("select UNIT_PATH from F_UNIT_INFO where UNIT_CODE='old-child'", String.class));
            Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_USER_UNIT where USER_CODE='old-user'", Integer.class));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_USER_UNIT where USER_CODE='old-user' and REL_TYPE='T'", Integer.class));
            Assertions.assertEquals(1, sql.query("USER_ROLE").size());
            Assertions.assertEquals(1, adapter.read(net.locode.platform.migration.dto.MigrationObjectType.USER).size());
            Assertions.assertEquals(MigrationPolicy.APPLICATION, jdbc.queryForObject("select APPLICATION_ID from F_ROLE_INFO where ROLE_CODE='old-role'", String.class));
            Assertions.assertEquals(3, sql.query("DICTIONARY").size());
        }
    }

}
