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

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RolePowerManagerImplTest {

    private MemoryRolePowerDao rolePowerDao;
    private RolePowerManagerImpl manager;

    @BeforeEach
    void setUp() {
        RoleInfo role = new RoleInfo();
        role.setRoleCode("reader");
        role.setApplicationId("app-1");
        role.setTopUnit("tenant-1");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-1");
        application.setTopUnit("tenant-1");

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
        item.setOptApiId(apiId);
        item.setOptScopeCodes(scopeCodes);
        return item;
    }

    private static RolePower power(String apiId, String scopeCodes) {
        RolePower power = new RolePower();
        power.setRoleCode("reader");
        power.setOptApiId(apiId);
        power.setOptScopeCodes(scopeCodes);
        return power;
    }

    private static class MemoryRolePowerDao extends RolePowerDao {

        private final Map<String, RolePower> powers = new LinkedHashMap<>();
        private final Set<String> applicationApiIds;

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
        public int mergeObject(RolePower power) {
            put(power);
            return 1;
        }

        @Override
        public int deleteObject(RolePower power) {
            return powers.remove(power.getOptApiId()) == null ? 0 : 1;
        }
    }

    private static class MemoryOptDataScopeDao extends OptDataScopeDao {

        private final Set<String> definedScopes;

        MemoryOptDataScopeDao(Set<String> definedScopes) {
            this.definedScopes = definedScopes;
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

        MemoryRoleInfoDao(RoleInfo role) {
            this.role = role;
        }

        @Override
        public RoleInfo getObjectById(Object id) {
            return role.getRoleCode().equals(id) ? role : null;
        }

        @Override
        public RoleInfo getRoleByCodeForUpdate(String roleCode) {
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
