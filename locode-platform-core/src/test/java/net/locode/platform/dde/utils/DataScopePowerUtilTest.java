package net.locode.platform.dde.utils;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 数据范围工具语义测试：主体角色来源（显式角色/登录用户/无主体）、注入参数防覆盖。
 */
class DataScopePowerUtilTest {

    private DataScopePowerManager manager;
    private IOptApiInfo optApiInfo;

    @BeforeEach
    void setUp() {
        manager = mock(DataScopePowerManager.class);
        optApiInfo = mock(IOptApiInfo.class);
        when(optApiInfo.getOptApiId()).thenReturn("api-1");
        when(optApiInfo.getApplicationId()).thenReturn("app-1");
        when(optApiInfo.getTopUnit()).thenReturn("T001");
    }

    private DataOptContext context() {
        DataOptContext context = new DataOptContext(Locale.SIMPLIFIED_CHINESE);
        context.setOptApiInfo(optApiInfo);
        return context;
    }

    private DataOptContext contextWithUser(String userCode) {
        DataOptContext context = context();
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        context.setStackData(ConstantValue.SESSION_DATA_TAG, user);
        return context;
    }

    /** 显式角色主体（API Client/匿名）：走 listRoleDataFiltersByApiId，不依赖用户会话。 */
    @Test
    void resolveDataScopeFilterUsesExplicitRoleCodes() {
        when(manager.listRoleDataFiltersByApiId(anyString(), anyList(), anyString()))
            .thenReturn(List.of("[t.x] = {topUnitCode}"));
        DataOptContext context = context();
        context.setDataScopeRoleCodes(List.of("anonymous"));

        DataScopePowerUtil.ResolvedDataScope scope =
            DataScopePowerUtil.resolveDataScopeFilter(manager, null, context);
        assertNotNull(scope);
        verify(manager).listRoleDataFiltersByApiId("T001", List.of("anonymous"), "api-1");
        verify(manager, never()).listUserDataFiltersByApiId(anyString(), anyString(), anyString());
    }

    /** 登录用户主体：走 listUserDataFiltersByApiId。 */
    @Test
    void resolveDataScopeFilterUsesSessionUser() {
        when(manager.listUserDataFiltersByApiId(anyString(), anyString(), anyString()))
            .thenReturn(List.of("[t.x] = {topUnitCode}"));

        DataScopePowerUtil.ResolvedDataScope scope =
            DataScopePowerUtil.resolveDataScopeFilter(manager, null, contextWithUser("U001"));
        assertNotNull(scope);
        verify(manager).listUserDataFiltersByApiId("T001", "U001", "api-1");
        verify(manager, never()).listRoleDataFiltersByApiId(anyString(), anyList(), anyString());
    }

    /** 无主体（既无用户也无显式角色）：未启用数据范围，返回 null。 */
    @Test
    void resolveDataScopeFilterReturnsNullWithoutSubject() {
        assertNull(DataScopePowerUtil.resolveDataScopeFilter(manager, null, context()));
    }

    /** 显式角色返回空（未配置/全量）：返回 null 不注入。 */
    @Test
    void resolveDataScopeFilterReturnsNullWhenNoFilters() {
        when(manager.listRoleDataFiltersByApiId(anyString(), anyList(), anyString())).thenReturn(null);
        DataOptContext context = context();
        context.setDataScopeRoleCodes(List.of("anonymous"));
        assertNull(DataScopePowerUtil.resolveDataScopeFilter(manager, null, context));
    }

    /** 匿名主体也能构造过滤器（userInfo 为 null 不 NPE）。 */
    @Test
    void createFilterForNullUserTolerated() {
        when(manager.listRoleDataFiltersByApiId(anyString(), anyList(), anyString()))
            .thenReturn(List.of("[t.x] = {topUnitCode}"));
        when(manager.createUserDataPowerFilter(null, "T001", "app-1"))
            .thenReturn(new DataPowerFilter("T001"));
        DataOptContext context = context();
        context.setDataScopeRoleCodes(List.of("anonymous"));

        // createUserDataPowerFilter 容忍 null user 由实现测试覆盖；这里验证整体链路不抛异常
        DataScopePowerUtil.ResolvedDataScope scope =
            DataScopePowerUtil.resolveDataScopeFilter(manager, null, context);
        assertNotNull(scope);
    }

    /** 注入参数不可被调用方参数覆盖：同名不同值拒绝。 */
    @Test
    void mergeTranslatedParamsRejectsConflictingOverride() {
        QueryAndNamedParams translated = new QueryAndNamedParams("sql",
            new HashMap<>(Map.of("__rs_a0_f0_topUnitCode", "U001")));
        Map<String, Object> source = new HashMap<>();
        source.put("__rs_a0_f0_topUnitCode", "U999");

        assertThrows(ObjectException.class,
            () -> DataScopePowerUtil.mergeTranslatedParams(translated, source));
    }

    /** 同名同值：保留一份，不视为冲突。 */
    @Test
    void mergeTranslatedParamsAllowsEqualValues() {
        QueryAndNamedParams translated = new QueryAndNamedParams("sql",
            new HashMap<>(Map.of("__rs_a0_f0_topUnitCode", "U001")));
        Map<String, Object> merged = DataScopePowerUtil.mergeTranslatedParams(translated,
            new HashMap<>(Map.of("__rs_a0_f0_topUnitCode", "U001", "userParam", 42)));
        assertEquals("U001", merged.get("__rs_a0_f0_topUnitCode"));
        assertEquals(42, merged.get("userParam"));
        assertEquals(2, merged.size());
    }

    /** 无冲突：正常合并，调用方参数全部保留。 */
    @Test
    void mergeTranslatedParamsMergesDisjointKeys() {
        QueryAndNamedParams translated = new QueryAndNamedParams("sql",
            new HashMap<>(Map.of("__rs_a0_f0_topUnitCode", "U001")));
        Map<String, Object> merged = DataScopePowerUtil.mergeTranslatedParams(translated,
            new HashMap<>(Map.of("name", "abc")));
        assertTrue(merged.containsKey("name"));
        assertTrue(merged.containsKey("__rs_a0_f0_topUnitCode"));
    }
}
