package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dto.RoleApiPowerItem;
import net.locode.platform.system.dto.RoleApiPowerSyncRequest;
import net.locode.platform.system.dto.RoleApiPowerSyncResult;
import net.locode.platform.system.po.RoleInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class RolePowerManagerImplTest {

    private MemoryRolePowerDao rolePowerDao;
    private RolePowerManagerImpl manager;

    @BeforeEach
    void setUp() {
        RoleInfo role = new RoleInfo();
        role.setRoleCode("reader");
        role.setRoleType("S");
        role.setApplicationId("app-1");
        role.setTopUnit("tenant-1");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-1");
        application.setTopUnit("tenant-1");
        application.setAppStatus("T");

        rolePowerDao = new MemoryRolePowerDao(Set.of("api-1", "api-2", "api-legacy"));
        manager = new RolePowerManagerImpl();
        ReflectionTestUtils.setField(manager, "rolePowerDao", rolePowerDao);
        ReflectionTestUtils.setField(manager, "roleInfoDao", new MemoryRoleInfoDao(role));
        ReflectionTestUtils.setField(manager, "applicationInfoDao",
            new MemoryApplicationInfoDao(application));
        ReflectionTestUtils.setField(manager, "optDataScopeDao",
            new MemoryOptDataScopeDao(Set.of("scope-a", "scope-b")));
    }

    @Test
    void atomicallyReplacesManagedPowersAndPreservesUnmanagedPowers() {
        rolePowerDao.put(power("api-1", "scope-a"));
        rolePowerDao.put(power("menu-1show", ""));
        RoleApiPowerSyncResult before = manager.getRoleApiPowers("reader", "app-1");
        RoleApiPowerSyncRequest request = request(before.getFingerprint(),
            List.of("api-1", "api-2"), item("api-2", "all"));

        RoleApiPowerSyncResult result = manager.syncRoleApiPowers(
            "reader", "app-1", "tester", request);

        assertNull(rolePowerDao.get("api-1"));
        assertEquals("all", rolePowerDao.get("api-2").getOptScopeCodes());
        assertEquals("", rolePowerDao.get("menu-1show").getOptScopeCodes());
        assertEquals(List.of("api-2", "menu-1show"),
            result.getPowers().stream().map(RoleApiPowerItem::getOptApiId).toList());
    }

    @Test
    void rejectsOtherApplicationScopesBeforeAnyDeletionOrMerge() {
        rolePowerDao.put(power("api-1", "all"));
        MemoryOptDataScopeDao scopes = (MemoryOptDataScopeDao) ReflectionTestUtils.getField(manager, "optDataScopeDao");
        scopes.definedScopes.add("scope-other-app");
        scopes.definedScopes.add("scope-other-tenant");
        for (String code : List.of("scope-other-app", "scope-other-tenant")) {
            RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
                    List.of("api-1", "api-2"), item("api-2", "scope-a," + code));
            assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
            assertEquals("all", rolePowerDao.get("api-1").getOptScopeCodes());
            assertNull(rolePowerDao.get("api-2"));
            assertEquals(0, rolePowerDao.writes);
        }
    }

    @Test
    void lockedRoleMustStillMatchTheApplicationCatalogIncludingActualBuiltInShape() {
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
                List.of("api-1"), item("api-1", "all"));
        MemoryRoleInfoDao roles = (MemoryRoleInfoDao) ReflectionTestUtils.getField(manager, "roleInfoDao");
        for (String type : List.of("G", "I", "F")) {
            roles.role.setRoleType(type);
            assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        }
        roles.role.setRoleType("D");
        roles.role.setTopUnit("another-tenant");
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        roles.role.setRoleCode("public");
        roles.role.setRoleType("F");
        roles.role.setApplicationId(null);
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("public", "app-1", "tester", request));
        roles.role.setTopUnit("system");
        roles.role.setApplicationId("other-app");
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("public", "app-1", "tester", request));
        assertEquals(0, rolePowerDao.writes);
        assertEquals(6, roles.lockCalls);
    }

    @Test
    void roleOwnershipChangedAtLockAcquisitionIsRejectedBeforeWriting() {
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
                List.of("api-1"), item("api-1", "all"));
        MemoryRoleInfoDao roles = (MemoryRoleInfoDao) ReflectionTestUtils.getField(manager, "roleInfoDao");
        roles.onLock = () -> roles.role.setApplicationId("another-app");
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        assertEquals(1, roles.lockCalls);
        assertEquals(0, rolePowerDao.writes);
    }

    @Test
    void rejectsStaleFingerprintWithoutChangingAnything() {
        rolePowerDao.put(power("api-1", "all"));
        RoleApiPowerSyncRequest request = request("stale",
            List.of("api-1"), item("api-1", "all"));

        ObjectException exception = assertThrows(ObjectException.class,
            () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));

        assertEquals(ResponseData.ERROR_FIELD_INPUT_CONFLICT, exception.getExceptionCode());
        assertEquals("all", rolePowerDao.get("api-1").getOptScopeCodes());
    }

    @Test
    void definedScopeCodesAreWritableAndUndefinedOnesAreRejected() {
        rolePowerDao.put(power("api-legacy", "scope-a, scope-b"));
        RoleApiPowerSyncResult before = manager.getRoleApiPowers("reader", "app-1");

        manager.syncRoleApiPowers("reader", "app-1", "tester",
            request(before.getFingerprint(), List.of("api-legacy"),
                item("api-legacy", "scope-b")));

        assertEquals("scope-b", rolePowerDao.get("api-legacy").getOptScopeCodes());

        RoleApiPowerSyncResult after = manager.getRoleApiPowers("reader", "app-1");
        ObjectException exception = assertThrows(ObjectException.class,
            () -> manager.syncRoleApiPowers("reader", "app-1", "tester",
                request(after.getFingerprint(), List.of("api-legacy"),
                    item("api-legacy", "scope-a, scope-undefined"))));
        assertEquals(ObjectException.DATA_VALIDATE_ERROR, exception.getExceptionCode());
        assertEquals("scope-b", rolePowerDao.get("api-legacy").getOptScopeCodes());
    }

    @Test
    void blankScopeValueIsPreservedExactly() {
        rolePowerDao.put(power("api-legacy", null));
        RoleApiPowerSyncResult before = manager.getRoleApiPowers("reader", "app-1");

        manager.syncRoleApiPowers("reader", "app-1", "tester",
            request(before.getFingerprint(), List.of("api-legacy"), item("api-legacy", null)));

        assertNull(rolePowerDao.get("api-legacy").getOptScopeCodes());
    }

    @Test
    void synchronizesMenusAndApisWithoutImplicitlyGrantingOtherTargets() {
        rolePowerDao.put(power("api-legacy", "scope-a"));
        RoleApiPowerItem menu = item("module-1", null);
        menu.setPowerType(RolePower.POWER_TYPE_MODULE);
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
            List.of("api-1"), item("api-1", "all"), menu);
        request.setManagedModuleIds(List.of("module-1", "module-2"));

        manager.syncRoleApiPowers("reader", "app-1", "tester", request);

        assertEquals("M", rolePowerDao.get("module-1").getPowerType());
        assertNull(rolePowerDao.get("module-1").getOptScopeCodes());
        assertEquals("A", rolePowerDao.get("api-1").getPowerType());
        assertNull(rolePowerDao.get("module-2"));
        assertEquals("scope-a", rolePowerDao.get("api-legacy").getOptScopeCodes());
    }

    @Test
    void moduleScopeEmptyStringsAreNormalizedWithoutGrantingApiScopes() {
        for (String blank : List.of("", "  ", "\t")) {
            RoleApiPowerItem menu = item("module-1", blank);
            menu.setPowerType(RolePower.POWER_TYPE_MODULE);
            RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(), List.of(), menu);
            request.setManagedModuleIds(List.of("module-1"));
            manager.syncRoleApiPowers("reader", "app-1", "tester", request);
            assertNull(rolePowerDao.get("module-1").getOptScopeCodes());
            assertEquals(RolePower.POWER_TYPE_MODULE, rolePowerDao.get("module-1").getPowerType());
        }
    }

    @Test
    void rejectsMenuDataScopeBeforeWritingAnyApi() {
        RoleApiPowerItem menu = item("module-1", "all");
        menu.setPowerType("M");
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
            List.of("api-1"), item("api-1", "all"), menu);
        request.setManagedModuleIds(List.of("module-1"));
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        assertNull(rolePowerDao.get("api-1"));
        assertNull(rolePowerDao.get("module-1"));
    }

    @Test
    void rejectsModuleFromAnotherApplication() {
        RoleApiPowerItem menu = item("foreign-module", null);
        menu.setPowerType("M");
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
            List.of(), menu);
        request.setManagedModuleIds(List.of("foreign-module"));
        assertThrows(ObjectException.class, () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        assertNull(rolePowerDao.get("foreign-module"));
    }

    @Test
    void rejectsStaleModuleGroupingEvenWhenGrantsHaveNotChanged() {
        RoleApiPowerSyncRequest request = request(manager.getRoleApiPowers("reader", "app-1").getFingerprint(),
            List.of("api-1"), item("api-1", "all"));
        rolePowerDao.topology = List.of("api-1 moved to module-2");
        ObjectException error = assertThrows(ObjectException.class,
            () -> manager.syncRoleApiPowers("reader", "app-1", "tester", request));
        assertEquals(ResponseData.ERROR_FIELD_INPUT_CONFLICT, error.getExceptionCode());
        assertNull(rolePowerDao.get("api-1"));
    }

    private static RoleApiPowerSyncRequest request(String fingerprint, List<String> managedApiIds,
                                                   RoleApiPowerItem... powers) {
        RoleApiPowerSyncRequest request = new RoleApiPowerSyncRequest();
        request.setExpectedFingerprint(fingerprint);
        request.setManagedApiIds(managedApiIds);
        request.setPowers(List.of(powers));
        return request;
    }

    private static RoleApiPowerItem item(String apiId, String scopeCodes) {
        RoleApiPowerItem item = new RoleApiPowerItem();
        item.setPowerType(RolePower.POWER_TYPE_API);
        item.setOptApiId(apiId);
        item.setOptScopeCodes(scopeCodes);
        return item;
    }

    private static RolePower power(String apiId, String scopeCodes) {
        RolePower power = new RolePower();
        power.setPowerType(RolePower.POWER_TYPE_API);
        power.setRoleCode("reader");
        power.setOptApiId(apiId);
        power.setOptScopeCodes(scopeCodes);
        return power;
    }

    private static class MemoryRolePowerDao extends RolePowerDao {

        private final Map<String, RolePower> powers = new LinkedHashMap<>();
        private final Set<String> applicationApiIds;
        private List<String> topology = List.of();
        private int writes;

        @Override
        public List<String> listPermissionTopology(String applicationId) {
            return topology;
        }

        MemoryRolePowerDao(Set<String> applicationApiIds) {
            this.applicationApiIds = applicationApiIds;
        }

        void put(RolePower power) {
            powers.put(power.getOptApiId(), power);
        }

        RolePower get(String apiId) {
            return powers.get(apiId);
        }

        @Override
        public List<RolePower> listRolePowersByRoleAndApplication(String roleCode,
                                                                  String applicationId) {
            return new ArrayList<>(powers.values());
        }

        @Override
        public Set<String> filterApiIdsByApplication(Collection<String> apiIds,
                                                      String applicationId) {
            Set<String> result = new LinkedHashSet<>(apiIds);
            result.retainAll(applicationApiIds);
            return result;
        }

        @Override
        public Set<String> filterModuleIdsByApplication(Collection<String> moduleIds, String applicationId) {
            Set<String> result = new LinkedHashSet<>(moduleIds);
            result.retainAll(Set.of("module-1", "module-2"));
            return result;
        }

        @Override
        public int mergeObject(RolePower power) {
            writes++;
            put(power);
            return 1;
        }

        @Override
        public int deleteObject(RolePower power) {
            writes++;
            return powers.remove(power.getOptApiId()) == null ? 0 : 1;
        }
    }

    private static class MemoryOptDataScopeDao extends OptDataScopeDao {

        private final Set<String> definedScopes;

        MemoryOptDataScopeDao(Set<String> definedScopes) {
            this.definedScopes = new LinkedHashSet<>(definedScopes);
        }

        @Override
        public boolean isScopeInApplication(String code, String applicationId) {
            return "app-1".equals(applicationId) && Set.of("scope-a", "scope-b").contains(code);
        }

        @Override
        public OptDataScope getObjectById(Object id) {
            if (id == null || !definedScopes.contains(id.toString())) {
                return null;
            }
            OptDataScope scope = new OptDataScope();
            scope.setOptScopeCode(id.toString());
            return scope;
        }
    }

    private static class MemoryRoleInfoDao extends RoleInfoDao {

        private final RoleInfo role;
        private int lockCalls;
        private Runnable onLock;

        MemoryRoleInfoDao(RoleInfo role) {
            this.role = role;
        }

        @Override
        public RoleInfo getObjectById(Object id) {
            return role.getRoleCode().equals(id) ? role : null;
        }

        @Override
        public RoleInfo getRoleByCodeForUpdate(String roleCode) {
            lockCalls++;
            if (onLock != null) onLock.run();
            return getObjectById(roleCode);
        }
    }

    private static class MemoryApplicationInfoDao extends ApplicationInfoDao {

        private final ApplicationInfo application;

        MemoryApplicationInfoDao(ApplicationInfo application) {
            this.application = application;
        }

        @Override
        public ApplicationInfo getObjectById(Object id) {
            return application.getApplicationId().equals(id) ? application : null;
        }
    }
}
