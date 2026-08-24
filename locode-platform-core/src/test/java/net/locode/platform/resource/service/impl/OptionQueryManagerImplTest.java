package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.OptionItem;
import net.locode.platform.framework.userunitengine.ObjectUserUnitTranslate;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.dto.OptionQueryRequest;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

class OptionQueryManagerImplTest {

    @Test
    void unitUserReturnsOnlySafeOptionsWithinUnitSubtree() {
        OptionQueryManagerImpl manager = manager();
        UnitInfo root = unit("U1", "总部", null, 1L);
        UnitInfo child = unit("U2", "研发部", "U1", 2L);
        UnitInfo other = unit("U3", "外部", null, 3L);
        UserInfo alice = user("P1", "张三", 1);
        UserInfo bob = user("P2", "李四", 2);
        UserInfo carol = user("P3", "王五", 3);
        UserUnit aliceUnit = userUnit("P1", "U2", "T");
        UserUnit bobUnit = userUnit("P2", "U3", "T");
        UserUnit carolUnit = userUnit("P3", "U2", "T");

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class);
             MockedStatic<SysUserFilterEngine> formulas = mockStatic(SysUserFilterEngine.class)) {
            repository.when(() -> CodeRepositoryUtil.listAllUnits("tenant-1"))
                    .thenReturn(List.of(root, child, other));
            repository.when(() -> CodeRepositoryUtil.listAllUsers("tenant-1"))
                    .thenReturn(List.of(alice, bob, carol));
            repository.when(() -> CodeRepositoryUtil.listAllUserUnits("tenant-1"))
                    .thenReturn(List.of(aliceUnit, bobUnit, carolUnit));
            formulas.when(() -> SysUserFilterEngine.calcSystemOperators(
                    eq("allowed-users"), eq("tenant-1"), isNull(), isNull(), isNull(),
                    any(ObjectUserUnitTranslate.class)))
                .thenReturn(Set.of("P1", "P2"));

            OptionQueryRequest request = new OptionQueryRequest();
            request.setSource("unitUser");
            request.setUnitCode("U1");
            request.setIncludeSubUnits(true);
            request.setFormula("allowed-users");
            request.setPageNo(1);
            request.setPageSize(20);

            PageQueryResult<OptionItem> result = manager.queryOptions("tenant-1", "zh_CN", request);

            assertEquals(1, result.getObjList().size());
            OptionItem option = result.getObjList().iterator().next();
            assertEquals("P1", option.getValue());
            assertEquals("张三", option.getLabel());
            assertEquals("U2", option.getGroup());
            assertEquals(1, result.getPageDesc().getTotalRows());
        }
    }

    @Test
    void dictionarySupportsTenantCatalogAndStablePagination() {
        DictionaryManager dictionaryManager = mock(DictionaryManager.class);
        OptionQueryManagerImpl manager = manager(dictionaryManager);
        DataCatalog catalog = catalog("OrderStatus", "tenant-1");
        when(dictionaryManager.getDataCatalog("OrderStatus")).thenReturn(catalog);
        Map<String, String> values = new LinkedHashMap<>();
        values.put("C", "Charlie");
        values.put("A", "Alpha");
        values.put("B", "Beta");

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class)) {
            repository.when(() -> CodeRepositoryUtil.getLabelValueMap(
                    "tenant-1", "OrderStatus", "zh_CN", false))
                .thenReturn(values);

            OptionQueryRequest request = request("dictionary");
            request.setCatalogCode("OrderStatus");
            request.setPageNo(2);
            request.setPageSize(1);

            PageQueryResult<OptionItem> result = manager.queryOptions(
                "tenant-1", "zh_CN", request);

            assertEquals(1, result.getObjList().size());
            OptionItem option = result.getObjList().iterator().next();
            assertEquals("B", option.getValue());
            assertEquals("Beta", option.getLabel());
            assertEquals(3, result.getPageDesc().getTotalRows());
            assertEquals(2, result.getPageDesc().getPageNo());
            assertEquals(1, result.getPageDesc().getPageSize());
        }
    }

    @Test
    void dictionaryRejectsMissingOrForeignTenantCatalog() {
        DictionaryManager dictionaryManager = mock(DictionaryManager.class);
        OptionQueryManagerImpl manager = manager(dictionaryManager);
        when(dictionaryManager.getDataCatalog("ForeignCatalog"))
            .thenReturn(catalog("ForeignCatalog", "tenant-2"));

        OptionQueryRequest foreign = request("dictionary");
        foreign.setCatalogCode("ForeignCatalog");
        OptionQueryRequest missing = request("dictionary");
        missing.setCatalogCode("MissingCatalog");

        assertThrows(ObjectException.class,
            () -> manager.queryOptions("tenant-1", "zh_CN", foreign));
        assertThrows(ObjectException.class,
            () -> manager.queryOptions("tenant-1", "zh_CN", missing));
    }

    @Test
    void dictionaryAllowsSystemCatalogButRejectsSystemPickerFilters() {
        DictionaryManager dictionaryManager = mock(DictionaryManager.class);
        OptionQueryManagerImpl manager = manager(dictionaryManager);
        when(dictionaryManager.getDataCatalog("globalStatus"))
            .thenReturn(catalog("globalStatus", ConstValueRepo.SYSTEM_TENANT_TOP_UNIT));

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class)) {
            repository.when(() -> CodeRepositoryUtil.getLabelValueMap(
                    "tenant-1", "globalStatus", "zh_CN", false))
                .thenReturn(Map.of("T", "启用"));

            OptionQueryRequest valid = request("dictionary");
            valid.setCatalogCode("globalStatus");
            assertEquals(1, manager.queryOptions("tenant-1", "zh_CN", valid)
                .getObjList().size());

            OptionQueryRequest filtered = request("dictionary");
            filtered.setCatalogCode("globalStatus");
            filtered.setIncludeSubUnits(false);
            assertThrows(ObjectException.class,
                () -> manager.queryOptions("tenant-1", "zh_CN", filtered));
        }
    }

    @Test
    void unitUsesIntersectionOfTenantSubtreeAndFormula() {
        OptionQueryManagerImpl manager = manager();
        UnitInfo root = unit("U1", "总部", null, 1L);
        UnitInfo child = unit("U2", "研发部", "U1", 2L);
        UnitInfo grandchild = unit("U4", "平台组", "U2", 3L);
        UnitInfo other = unit("U3", "外部", null, 4L);
        UnitInfo foreign = unit("U9", "其他租户", "U1", 5L, "tenant-2");

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class);
             MockedStatic<SysUnitFilterEngine> formulas = mockStatic(SysUnitFilterEngine.class)) {
            repository.when(() -> CodeRepositoryUtil.listAllUnits("tenant-1"))
                .thenReturn(List.of(root, child, grandchild, other, foreign));
            formulas.when(() -> SysUnitFilterEngine.calcSystemUnitsByExp(
                    eq("allowed-units"), eq("tenant-1"), isNull(),
                    any(ObjectUserUnitTranslate.class)))
                .thenReturn(Set.of("U2", "U3", "U9"));

            OptionQueryRequest request = request("unit");
            request.setUnitCode("U1");
            request.setIncludeSubUnits(true);
            request.setFormula("allowed-units");

            PageQueryResult<OptionItem> result = manager.queryOptions(
                "tenant-1", "zh_CN", request);

            assertEquals(List.of("U2"), result.getObjList().stream()
                .map(OptionItem::getValue).toList());
        }
    }

    @Test
    void userUsesFormulaAndExcludesForeignTenantMembershipAndSensitiveFields() {
        OptionQueryManagerImpl manager = manager();
        UnitInfo unit = unit("U1", "总部", null, 1L);
        UserInfo alice = user("P1", "张三", 1);
        alice.setLoginName("SECRET_LOGIN");
        alice.setPhoneNumber("SECRET_PHONE");
        UserInfo bob = user("P2", "李四", 2);
        UserInfo foreign = user("P9", "外租户用户", 3);
        UserUnit aliceUnit = userUnit("P1", "U1", "T");
        UserUnit bobUnit = userUnit("P2", "U1", "T");
        UserUnit foreignMembership = userUnit("P9", "U1", "T", "tenant-2");

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class);
             MockedStatic<SysUserFilterEngine> formulas = mockStatic(SysUserFilterEngine.class)) {
            repository.when(() -> CodeRepositoryUtil.listAllUnits("tenant-1"))
                .thenReturn(List.of(unit));
            repository.when(() -> CodeRepositoryUtil.listAllUsers("tenant-1"))
                .thenReturn(List.of(alice, bob, foreign));
            repository.when(() -> CodeRepositoryUtil.listAllUserUnits("tenant-1"))
                .thenReturn(List.of(aliceUnit, bobUnit, foreignMembership));
            formulas.when(() -> SysUserFilterEngine.calcSystemOperators(
                    eq("allowed-users"), eq("tenant-1"), isNull(), isNull(), isNull(),
                    any(ObjectUserUnitTranslate.class)))
                .thenReturn(Set.of("P1", "P9"));

            OptionQueryRequest request = request("user");
            request.setFormula("allowed-users");
            PageQueryResult<OptionItem> result = manager.queryOptions(
                "tenant-1", "zh_CN", request);

            assertEquals(1, result.getObjList().size());
            OptionItem option = result.getObjList().iterator().next();
            assertEquals(OptionItem.class, option.getClass());
            assertEquals("P1", option.getValue());
            assertEquals("张三", option.getLabel());
            assertNull(option.getGroup());

            JSONObject optionJson = (JSONObject) JSON.toJSON(option);
            assertTrue(Set.of("label", "value", "group", "selected", "disabled")
                .containsAll(optionJson.keySet()));
            String responseJson = JSON.toJSONString(result.toResponseData());
            assertFalse(responseJson.contains("SECRET_LOGIN"));
            assertFalse(responseJson.contains("SECRET_PHONE"));
            assertFalse(responseJson.contains("loginName"));
            assertFalse(responseJson.contains("phoneNumber"));
        }
    }

    @Test
    void veryLargePageNumberReturnsEmptyPageWithoutIntegerOverflow() {
        OptionQueryManagerImpl manager = manager();
        UnitInfo root = unit("U1", "总部", null, 1L);

        try (MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class)) {
            repository.when(() -> CodeRepositoryUtil.listAllUnits("tenant-1"))
                    .thenReturn(List.of(root));

            OptionQueryRequest request = new OptionQueryRequest();
            request.setSource("unit");
            request.setPageNo(Integer.MAX_VALUE);
            request.setPageSize(200);

            PageQueryResult<OptionItem> result = manager.queryOptions("tenant-1", "zh_CN", request);

            assertTrue(result.getObjList().isEmpty());
            assertEquals(1, result.getPageDesc().getTotalRows());
        }
    }

    private static OptionQueryManagerImpl manager() {
        return manager(mock(DictionaryManager.class));
    }

    private static OptionQueryManagerImpl manager(DictionaryManager dictionaryManager) {
        OptionQueryManagerImpl manager = new OptionQueryManagerImpl();
        ReflectionTestUtils.setField(manager, "dictionaryManager", dictionaryManager);
        ReflectionTestUtils.setField(manager, "roleFormulaDao", mock(RoleFormulaDao.class));
        return manager;
    }

    private static OptionQueryRequest request(String source) {
        OptionQueryRequest request = new OptionQueryRequest();
        request.setSource(source);
        return request;
    }

    private static DataCatalog catalog(String code, String topUnit) {
        DataCatalog catalog = new DataCatalog();
        catalog.setCatalogCode(code);
        catalog.setTopUnit(topUnit);
        return catalog;
    }

    private static UnitInfo unit(String code, String name, String parent, Long order) {
        return unit(code, name, parent, order, "tenant-1");
    }

    private static UnitInfo unit(String code, String name, String parent, Long order,
                                 String topUnit) {
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode(code);
        unit.setUnitName(name);
        unit.setParentUnit(parent);
        unit.setUnitOrder(order);
        unit.setTopUnit(topUnit);
        unit.setUnitStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return unit;
    }

    private static UserInfo user(String code, String name, int order) {
        UserInfo user = new UserInfo();
        user.setUserCode(code);
        user.setUserName(name);
        user.setUserOrder(order);
        user.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return user;
    }

    private static UserUnit userUnit(String userCode, String unitCode, String relType) {
        return userUnit(userCode, unitCode, relType, "tenant-1");
    }

    private static UserUnit userUnit(String userCode, String unitCode, String relType,
                                     String topUnit) {
        UserUnit userUnit = new UserUnit();
        userUnit.setUserCode(userCode);
        userUnit.setUnitCode(unitCode);
        userUnit.setRelType(relType);
        userUnit.setTopUnit(topUnit);
        return userUnit;
    }
}
