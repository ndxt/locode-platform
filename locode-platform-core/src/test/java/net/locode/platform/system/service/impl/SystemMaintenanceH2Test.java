package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.dde.engine.bizopt.system.UnitManagerOperation;
import net.locode.platform.dde.engine.bizopt.system.UserManagerOperation;
import net.locode.platform.dde.engine.bizopt.system.UserRoleManagerOperation;
import net.locode.platform.dde.engine.bizopt.system.UserRoleQueryOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.system.service.RolePowerManager;
import net.locode.platform.system.service.UserInfoManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.lang.reflect.Field;
import java.sql.Timestamp;
import java.util.*;

class SystemMaintenanceH2Test {
    @Test
    void userUpdateWritesOnlySubmittedNonNullFieldsAndTheCurrentUpdater() throws Exception {
        Environment environment = new Environment();
        environment.jdbc.update("insert into F_USER_INFO (USER_CODE,USER_NAME,USER_ORDER,EMAIL_ID,USER_PIN) values ('user','Original',77,'kept@example.test','stored')");

        environment.updateUser(JSONObject.of("userCode", "user", "userName", "Renamed", "userPin", "not-a-password-update",
                "displayMetadata", JSONObject.of("label", "Ignored non-persistent data")));
        Assertions.assertEquals("Renamed", environment.userField("USER_NAME", String.class));
        Assertions.assertEquals(77, environment.userField("USER_ORDER", Integer.class));
        Assertions.assertEquals("kept@example.test", environment.userField("EMAIL_ID", String.class));
        Assertions.assertEquals("stored", environment.userField("USER_PIN", String.class));
        Assertions.assertEquals("actor", environment.userField("LAST_UPDATOR", String.class));

        environment.updateUser(JSONObject.of("userCode", "user", "userOrder", null, "emailId", null));
        Assertions.assertEquals(77, environment.userField("USER_ORDER", Integer.class));
        Assertions.assertEquals("kept@example.test", environment.userField("EMAIL_ID", String.class));

        environment.updateUser(JSONObject.of("userCode", "user", "userOrder", 12));
        Assertions.assertEquals(12, environment.userField("USER_ORDER", Integer.class));
        Assertions.assertEquals("Renamed", environment.userField("USER_NAME", String.class));
    }

    @Test
    void emptyNullAndNonPersistentUserFieldsDoNotFallBackToAFullEntityUpdate() throws Exception {
        Environment environment = new Environment();
        environment.jdbc.update("insert into F_USER_INFO (USER_CODE,USER_NAME,USER_ORDER,EMAIL_ID,LAST_UPDATOR) values ('user','Original',77,'kept@example.test','previous')");
        Mockito.when(environment.context.getCurrentUserCode()).thenReturn(null);
        for (JSONObject changes : List.of(JSONObject.of("userCode", "user"),
                JSONObject.of("userCode", "user", "userName", null, "userOrder", null, "emailId", null),
                JSONObject.of("userCode", "user", "displayMetadata", "Ignored", "USER_ORDER", 3))) {
            environment.updateUser(changes);
            Assertions.assertEquals("Original", environment.userField("USER_NAME", String.class));
            Assertions.assertEquals(77, environment.userField("USER_ORDER", Integer.class));
            Assertions.assertEquals("kept@example.test", environment.userField("EMAIL_ID", String.class));
            Assertions.assertEquals("previous", environment.userField("LAST_UPDATOR", String.class));
        }
    }

    @Test
    void reparentingUpdatesTheWholeSubtreeWithoutChangingTheNewParentOrOtherBranches() throws Exception {
        Environment environment = new Environment();
        environment.updateUnit(JSONObject.of("unitCode", "node", "parentUnit", "b", "unitName", "Renamed"));

        Assertions.assertEquals("b", environment.unitField("node", "PARENT_UNIT"));
        Assertions.assertEquals("/b/node", environment.unitField("node", "UNIT_PATH"));
        Assertions.assertEquals("/b/node/child", environment.unitField("child", "UNIT_PATH"));
        Assertions.assertEquals("/b/node/child/grandchild", environment.unitField("grandchild", "UNIT_PATH"));
        Assertions.assertEquals("/a/node2", environment.unitField("sibling", "UNIT_PATH"));
        Assertions.assertEquals("/a/node/foreign", environment.unitField("foreign", "UNIT_PATH"));
        Assertions.assertEquals("Renamed", environment.unitField("node", "UNIT_NAME"));
        Assertions.assertEquals("b", environment.unitField("b", "UNIT_NAME"));
        Assertions.assertNull(environment.jdbc.queryForObject("select LAST_UPDATE_TIME from F_UNIT_INFO where UNIT_CODE='b'", Timestamp.class));
    }

    @Test
    void explicitlyNullParentMovesTheSubtreeToTheRoot() throws Exception {
        Environment environment = new Environment();
        environment.updateUnit(JSONObject.of("unitCode", "node", "parentUnit", null));

        Assertions.assertNull(environment.unitField("node", "PARENT_UNIT"));
        Assertions.assertEquals("/node", environment.unitField("node", "UNIT_PATH"));
        Assertions.assertEquals("/node/child", environment.unitField("child", "UNIT_PATH"));
        Assertions.assertEquals("/node/child/grandchild", environment.unitField("grandchild", "UNIT_PATH"));
    }

    @Test
    void updatingAnOrdinaryAttributeLeavesTheParentAndSubtreePathsIntact() throws Exception {
        Environment environment = new Environment();
        environment.updateUnit(JSONObject.of("unitCode", "node", "unitName", "Only name"));

        Assertions.assertEquals("a", environment.unitField("node", "PARENT_UNIT"));
        Assertions.assertEquals("/a/node", environment.unitField("node", "UNIT_PATH"));
        Assertions.assertEquals("/a/node/child", environment.unitField("child", "UNIT_PATH"));
        Assertions.assertEquals("Only name", environment.unitField("node", "UNIT_NAME"));
    }

    @Test
    void invalidParentsAreRejectedBeforeAnySubtreeOrAttributeWrite() {
        Environment environment = new Environment();
        for (String parent : List.of("missing", "foreign", "node", "grandchild")) {
            Assertions.assertThrows(ObjectException.class, () -> environment.updateUnit(
                    JSONObject.of("unitCode", "node", "parentUnit", parent, "unitName", "Must not persist")));
            Assertions.assertEquals("a", environment.unitField("node", "PARENT_UNIT"));
            Assertions.assertEquals("/a/node", environment.unitField("node", "UNIT_PATH"));
            Assertions.assertEquals("/a/node/child", environment.unitField("child", "UNIT_PATH"));
            Assertions.assertEquals("node", environment.unitField("node", "UNIT_NAME"));
        }
    }

    @Test
    void aDescendantWriteFailureRollsBackTheParentAndEveryEarlierWrite() {
        Environment environment = new Environment();
        environment.jdbc.execute("alter table F_UNIT_INFO add constraint TEST_CHILD_PATH check (UNIT_CODE <> 'child' or UNIT_PATH not like '/b/%')");

        Assertions.assertThrows(RuntimeException.class, () -> environment.updateUnit(
                JSONObject.of("unitCode", "node", "parentUnit", "b", "unitName", "Must roll back")));

        Assertions.assertEquals("a", environment.unitField("node", "PARENT_UNIT"));
        Assertions.assertEquals("/a/node", environment.unitField("node", "UNIT_PATH"));
        Assertions.assertEquals("node", environment.unitField("node", "UNIT_NAME"));
        Assertions.assertEquals("/a/node/child", environment.unitField("child", "UNIT_PATH"));
        Assertions.assertEquals("/a/node/child/grandchild", environment.unitField("grandchild", "UNIT_PATH"));
        Assertions.assertNull(environment.jdbc.queryForObject("select LAST_UPDATE_TIME from F_UNIT_INFO where UNIT_CODE='node'", Timestamp.class));
    }

    @Test
    void savingAnExistingRoleMembershipKeepsCreationMetadataAndStillUpdatesItsDescription() {
        Environment environment = new Environment();
        Date createdAt = new Date(1000000L);
        environment.jdbc.update("insert into F_USER_ROLE (USER_CODE,ROLE_CODE,TOP_UNIT,CREATOR,CREATE_TIME,CHANGE_DESC) values ('user','reader','tenant','original',?,'Before')", createdAt);
        environment.jdbc.update("insert into F_USER_ROLE (USER_CODE,ROLE_CODE,TOP_UNIT,CREATOR,CHANGE_DESC) values ('user','other','tenant','other-author','Other role')");
        UserRole membership = new UserRole();
        membership.setUserCode("user"); membership.setRoleCode("reader"); membership.setTopUnit("tenant");
        membership.setCreator("replacement"); membership.setCreateTime(new Date()); membership.setChangeDesc("After");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.roles.saveUserRole(membership);
        }

        Assertions.assertEquals("original", environment.jdbc.queryForObject("select CREATOR from F_USER_ROLE where ROLE_CODE='reader'", String.class));
        Assertions.assertEquals(createdAt.getTime(), environment.jdbc.queryForObject("select CREATE_TIME from F_USER_ROLE where ROLE_CODE='reader'", Timestamp.class).getTime());
        Assertions.assertEquals("After", environment.jdbc.queryForObject("select CHANGE_DESC from F_USER_ROLE where ROLE_CODE='reader'", String.class));
        Assertions.assertEquals("Other role", environment.jdbc.queryForObject("select CHANGE_DESC from F_USER_ROLE where ROLE_CODE='other'", String.class));
    }

    @Test
    void creatingAndRepeatedlyRevokingOneRoleDoesNotAffectOtherMemberships() {
        Environment environment = new Environment();
        UserRole membership = new UserRole();
        membership.setUserCode("user"); membership.setRoleCode("reader"); membership.setTopUnit("tenant"); membership.setCreator("actor");
        environment.jdbc.update("insert into F_USER_ROLE (USER_CODE,ROLE_CODE,TOP_UNIT) values ('user','other','tenant')");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            environment.roles.saveUserRole(membership);
            Assertions.assertNotNull(membership.getCreateTime());
            environment.roles.deleteUserRole("user", "reader");
            environment.roles.deleteUserRole("user", "reader");
        }
        Assertions.assertEquals(1, environment.jdbc.queryForObject("select count(*) from F_USER_ROLE", Integer.class));
        Assertions.assertEquals("other", environment.jdbc.queryForObject("select ROLE_CODE from F_USER_ROLE", String.class));
    }

    @Test
    void applicationRoleNodesUseTheExecutingApplicationAndIsolateTheSelectedMembership() throws Exception {
        Environment environment = new Environment();
        environment.roleFixtures();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(ResponseData.RESULT_OK, environment.roleWrite("create", "person", "business").getCode());
            JSONArray rows = environment.roleQuery("person", "application");
            Assertions.assertEquals(1, rows.size());
            Assertions.assertEquals("business", rows.getJSONObject(0).getString("roleCode"));
            Assertions.assertEquals("app", rows.getJSONObject(0).getString("applicationId"));
            Assertions.assertEquals("actor", rows.getJSONObject(0).getString("creator"));
            Assertions.assertTrue(environment.roleQuery("person", "topUnit").size() > 1);
            environment.roleWrite("delete", "person", "business");
            environment.roleWrite("delete", "person", "business");
            Assertions.assertTrue(environment.roleQuery("person", "application").isEmpty());
            Assertions.assertEquals(3, environment.jdbc.queryForObject("select count(*) from F_USER_ROLE", Integer.class));
        }
    }

    @Test
    void roleWritesRejectOtherScopesAndInactiveOrForeignMembersAndPreserveTheirGrants() throws Exception {
        Environment environment = new Environment();
        environment.roleFixtures();
        for (String role : List.of("otherApp", "tenantRole", "otherTenant", "public", "anonymous", "logged", "forbidden", "missing")) {
            for (String action : List.of("create", "delete")) {
                Assertions.assertThrows(ObjectException.class, () -> environment.roleWrite(action, "person", role));
            }
        }
        for (String user : List.of("foreign", "disabled", "missing")) {
            for (String action : List.of("create", "delete")) {
                Assertions.assertThrows(ObjectException.class, () -> environment.roleWrite(action, user, "business"));
            }
            Assertions.assertTrue(environment.roleQuery(user, "application").isEmpty());
        }
        environment.jdbc.update("insert into F_USER_ROLE (USER_CODE,ROLE_CODE,TOP_UNIT) values ('person','business','otherTenant')");
        for (String action : List.of("create", "delete")) {
            Assertions.assertThrows(ObjectException.class, () -> environment.roleWrite(action, "person", "business"));
        }
        Assertions.assertTrue(environment.roleQuery("person", "application").isEmpty());
        Assertions.assertEquals("otherTenant", environment.jdbc.queryForObject(
                "select TOP_UNIT from F_USER_ROLE where USER_CODE='person' and ROLE_CODE='business'", String.class));
        Mockito.when(environment.context.getOptApiInfo()).thenReturn(null);
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, environment.roleWrite("create", "person", "business").getCode());
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                environment.queryOperation.runOpt(new BizModel(), environment.roleQueryNode("person", "application"), environment.context).getCode());
        Assertions.assertEquals(4, environment.jdbc.queryForObject("select count(*) from F_USER_ROLE", Integer.class));
    }

    @Test
    void existingUserUnitUpdatesAndLastRelationshipProtectionArePreserved() {
        Environment environment = new Environment();
        UserUnit first = membership("a"), second = membership("b");
        environment.organizations.saveUserUnit(first);
        environment.organizations.saveUserUnit(second);
        UserUnit changes = new UserUnit(); changes.setUserUnitId(first.getUserUnitId()); changes.setRankMemo("Updated");
        environment.organizations.updateUserUnit(changes);
        Assertions.assertEquals("Updated", environment.jdbc.queryForObject("select RANK_MEMO from F_USER_UNIT where USER_UNIT_ID=?", String.class, first.getUserUnitId()));
        Assertions.assertEquals("a", environment.jdbc.queryForObject("select UNIT_CODE from F_USER_UNIT where USER_UNIT_ID=?", String.class, first.getUserUnitId()));
        environment.organizations.deleteUserUnit(first.getUserUnitId());
        Assertions.assertThrows(ObjectException.class, () -> environment.organizations.deleteUserUnit(second.getUserUnitId()));
        Assertions.assertEquals(1, environment.jdbc.queryForObject("select count(*) from F_USER_UNIT", Integer.class));
    }

    private static UserUnit membership(String unit) {
        UserUnit result = new UserUnit(); result.setTopUnit("tenant"); result.setUserCode("user"); result.setUnitCode(unit);
        result.setUserStation("station"); result.setUserRank("rank"); return result;
    }

    private static final class Environment {
        final JdbcTemplate jdbc;
        final OrganizeManager organizations;
        final RolePowerManager roles;
        final UserManagerOperation userOperation = new UserManagerOperation();
        final UnitManagerOperation unitOperation = new UnitManagerOperation();
        final UserRoleManagerOperation roleOperation = new UserRoleManagerOperation();
        final UserRoleQueryOperation queryOperation = new UserRoleQueryOperation();
        final DataOptContext context = Mockito.mock(DataOptContext.class);

        Environment() {
            var source = new DriverManagerDataSource("jdbc:h2:mem:system_maintenance_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
            jdbc = new JdbcTemplate(source);
            for (Class<?> type : List.of(UserInfo.class, UnitInfo.class, UserRole.class, UserUnit.class, RoleInfo.class)) { schema(jdbc, type); }
            var transactions = new DataSourceTransactionManager(source);
            UnitInfoDao units = new UnitInfoDao(); units.setDataSource(source);
            UserInfoDao users = new UserInfoDao(); users.setDataSource(source);
            UserRoleDao userRoles = new UserRoleDao(); userRoles.setDataSource(source);
            UserUnitDao userUnits = new UserUnitDao(); userUnits.setDataSource(source);
            OrganizeManagerImpl organizeManager = new OrganizeManagerImpl();
            ReflectionTestUtils.setField(organizeManager, "fileLibraryManager", Mockito.mock(FileLibraryManager.class));
            ReflectionTestUtils.setField(organizeManager, "unitInfoDao", units);
            ReflectionTestUtils.setField(organizeManager, "userUnitDao", userUnits);
            organizations = proxy(organizeManager, OrganizeManager.class, transactions);
            RolePowerManagerImpl roleManager = new RolePowerManagerImpl(); ReflectionTestUtils.setField(roleManager, "userRoleDao", userRoles);
            RoleInfoDao roleInfo = new RoleInfoDao();
            roleInfo.setDataSource(source);
            ReflectionTestUtils.setField(roleManager, "roleInfoDao", roleInfo);
            roles = proxy(roleManager, RolePowerManager.class, transactions);
            ReflectionTestUtils.setField(roleOperation, "rolePowerManager", roles);
            ReflectionTestUtils.setField(queryOperation, "rolePowerManager", roles);
            UserInfoManagerImpl userManager = new UserInfoManagerImpl();
            ReflectionTestUtils.setField(userManager, "fileLibraryManager", Mockito.mock(FileLibraryManager.class));
            ReflectionTestUtils.setField(userManager, "userInfoDao", users); ReflectionTestUtils.setField(userManager, "userUnitDao", userUnits);
            ReflectionTestUtils.setField(userOperation, "userInfoManager", proxy(userManager, UserInfoManager.class, transactions));
            ReflectionTestUtils.setField(unitOperation, "organizeManager", organizations);
            ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
            messages.setBasenames("i18n/messages", "i18n/dde"); messages.setDefaultEncoding("UTF-8");
            ReflectionTestUtils.setField(userOperation, "messageSource", messages); ReflectionTestUtils.setField(unitOperation, "messageSource", messages);
            ReflectionTestUtils.setField(roleOperation, "messageSource", messages);
            ReflectionTestUtils.setField(queryOperation, "messageSource", messages);
            Mockito.when(context.fetchTopUnit()).thenReturn("tenant"); Mockito.when(context.getCurrentUserCode()).thenReturn("actor");
            Mockito.when(context.getLocale()).thenReturn(Locale.CHINA);
            unit("a", "tenant", null, "/a"); unit("b", "tenant", null, "/b");
            unit("node", "tenant", "a", "/a/node"); unit("child", "tenant", "node", "/a/node/child");
            unit("grandchild", "tenant", "child", "/a/node/child/grandchild");
            unit("sibling", "tenant", "a", "/a/node2"); unit("foreign", "other", null, "/a/node/foreign");
        }

        void updateUser(JSONObject changes) throws Exception {
            userOperation.runOpt(new BizModel(), node("userManager", "userInfo", changes), context);
        }

        void roleFixtures() {
            OptApiInfo api = new OptApiInfo();
            api.setApplicationId("app");
            Mockito.when(context.getOptApiInfo()).thenReturn(api);
            jdbc.update("insert into F_USER_INFO (USER_CODE,USER_STATUS) values ('person','T'),('foreign','T'),('disabled','F')");
            jdbc.update("insert into F_USER_UNIT (USER_UNIT_ID,USER_CODE,TOP_UNIT) values ('a','person','tenant'),"
                    + "('b','foreign','otherTenant'),('c','disabled','tenant')");
            jdbc.update("insert into F_ROLE_INFO (ROLE_CODE,ROLE_TYPE,APPLICATION_ID,TOP_UNIT) values "
                    + "('business','S','app','tenant'),('otherApp','S','other','tenant'),('otherTenant','S','app','otherTenant'),"
                    + "('tenantRole','D','app','tenant')");
            for (String reserved : List.of("public", "anonymous", "logged", "forbidden")) {
                jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,ROLE_TYPE,APPLICATION_ID,TOP_UNIT) values (?,'S','app','tenant')", reserved);
            }
            jdbc.update("insert into F_USER_ROLE (USER_CODE,ROLE_CODE,TOP_UNIT) values "
                    + "('person','otherApp','tenant'),('person','public','tenant'),('disabled','business','tenant')");
        }

        ResponseData roleWrite(String action, String user, String role) throws Exception {
            JSONObject inputs = JSONObject.of("userCode", user, "roleCode", role, "applicationId", "other",
                    "topUnit", "otherTenant", "creator", "otherActor");
            return roleOperation.runOpt(new BizModel(), new OptNode(JSONObject.of("id", "role", "type", "userRoleM",
                    "callParams", JSONObject.of("optType", action, "userRole", inputs))), context);
        }

        OptNode roleQueryNode(String user, String scope) {
            return new OptNode(JSONObject.of("id", "roles", "type", "userRoleQ",
                    "callParams", JSONObject.of("queryType", scope, "userCode", user)));
        }

        JSONArray roleQuery(String user, String scope) throws Exception {
            BizModel model = new BizModel();
            Assertions.assertEquals(ResponseData.RESULT_OK, queryOperation.runOpt(model, roleQueryNode(user, scope), context).getCode());
            return (JSONArray) model.getDataSet("roles");
        }

        void updateUnit(JSONObject changes) throws Exception {
            unitOperation.runOpt(new BizModel(), node("unitManager", "unitInfo", changes), context);
        }

        void unit(String code, String tenant, String parent, String path) {
            jdbc.update("insert into F_UNIT_INFO (UNIT_CODE,TOP_UNIT,PARENT_UNIT,UNIT_PATH,UNIT_NAME) values (?,?,?,?,?)", code, tenant, parent, path, code);
        }

        String unitField(String code, String column) {
            return jdbc.queryForObject("select " + column + " from F_UNIT_INFO where UNIT_CODE=?", String.class, code);
        }

        <T> T userField(String column, Class<T> type) {
            return jdbc.queryForObject("select " + column + " from F_USER_INFO where USER_CODE='user'", type);
        }
    }

    private static OptNode node(String type, String parameter, JSONObject input) {
        return new OptNode(JSONObject.of("id", "maintenance", "type", type,
                "callParams", JSONObject.of("optType", "update", parameter, input)));
    }

    private static <T> T proxy(Object implementation, Class<T> contract, DataSourceTransactionManager transactions) {
        ProxyFactory factory = new ProxyFactory(implementation); factory.setInterfaces(contract);
        factory.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        return contract.cast(factory.getProxy());
    }

    private static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) { continue; }
            String sqlType = field.getType() == Date.class ? "timestamp" : field.getType() == Long.class ? "bigint"
                    : field.getType() == Integer.class ? "int" : "varchar(4000)";
            columns.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) { keys.add(column.name()); }
        }
        columns.add("primary key (" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
