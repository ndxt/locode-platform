package net.locode.platform.dde.service.impl;

import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.system.dao.UserAppSetUpDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 数据范围解析语义测试：'all' 全量、多角色并集、空配置放开、null-user 容错。
 */
class DataScopePowerManagerImplTest {

    private RolePowerDao rolePowerDao;
    private OptDataScopeDao optDataScopeDao;
    private DataScopePowerManager manager;

    @BeforeEach
    void setUp() {
        rolePowerDao = mock(RolePowerDao.class);
        optDataScopeDao = mock(OptDataScopeDao.class);
        UserAppSetUpDao userAppSetUpDao = mock(UserAppSetUpDao.class);
        DataScopePowerManagerImpl impl = new DataScopePowerManagerImpl();
        inject(impl, "rolePowerDao", rolePowerDao);
        inject(impl, "optDataScopeDao", optDataScopeDao);
        inject(impl, "userAppSetUpDao", userAppSetUpDao);
        manager = impl;
    }

    private static void inject(Object target, String fieldName, Object value) {
        try {
            java.lang.reflect.Field field = target.getClass().getDeclaredField(fieldName);
            field.setAccessible(true);
            field.set(target, value);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 任一角色绑定 'all'：整体为显式全量，不查过滤表达式。 */
    @Test
    void allScopeCodeMeansFullAccess() {
        when(rolePowerDao.listRolePowerScopeByApiId(anyList(), anyString()))
            .thenReturn(Set.of("scopeA", DataScopePowerManager.SCOPE_CODE_ALL));
        assertEquals(DataScopePowerManager.ApiScope.ALL,
            manager.listRoleDataFiltersByApiId("T001", List.of("R1", "R2"), "api-1"));
        verify(optDataScopeDao, never()).listDataScopeFilters(anyCollection());
    }

    /** 无角色/无绑定：未启用数据范围，返回 null。 */
    @Test
    void noRolesMeansNotConfigured() {
        assertNull(manager.listRoleDataFiltersByApiId("T001", null, "api-1"));
        assertNull(manager.listRoleDataFiltersByApiId("T001", List.of(), "api-1"));
    }

    /** 有绑定但查不到 scope（角色未配置该 API）：返回 null。 */
    @Test
    void emptyScopeCodesMeansNotConfigured() {
        when(rolePowerDao.listRolePowerScopeByApiId(anyList(), anyString())).thenReturn(null);
        assertNull(manager.listRoleDataFiltersByApiId("T001", List.of("R1"), "api-1"));
    }

    /** 多角色 scope 并集：合并去重后查过滤表达式。 */
    @Test
    void multipleRolesUnionScopes() {
        when(rolePowerDao.listRolePowerScopeByApiId(anyList(), anyString()))
            .thenReturn(Set.of("scopeA", "scopeB"));
        when(optDataScopeDao.listDataScopeFilters(anyCollection()))
            .thenReturn(List.of("[t.a] = 1", "[t.b] = 2"));
        assertEquals(new DataScopePowerManager.ApiScope(false, List.of("[t.a] = 1", "[t.b] = 2")),
            manager.listRoleDataFiltersByApiId("T001", List.of("R1", "R2"), "api-1"));
        verify(optDataScopeDao).listDataScopeFilters(anyCollection());
    }

    /** 无用户主体（匿名/API Client）：构造过滤器不 NPE，仅装载租户上下文。 */
    @Test
    void createFilterToleratesNullUser() {
        DataPowerFilter filter = manager.createUserDataPowerFilter(null, "T001", "app-1");
        assertEquals("T001", filter.getSourceData().get("topUnitCode"));
        assertNull(filter.getSourceData().get("currentUser"));
    }
}
