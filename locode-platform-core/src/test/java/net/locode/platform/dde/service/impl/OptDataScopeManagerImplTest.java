package net.locode.platform.dde.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.po.OptDataScope;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * 数据范围 Manager 保存链路测试：非法 FILTER_CONDITION 在 create/update 时被硬拒
 * （DAO 不被触碰），合法表达式正常落库。
 */
class OptDataScopeManagerImplTest {

    private OptDataScopeDao optDataScopeDao;
    private OptDataScopeManagerImpl manager;

    @BeforeEach
    void setUp() {
        optDataScopeDao = Mockito.mock(OptDataScopeDao.class);
        // 元数据中搜不到任何表 = 物理表直写场景，避免触库
        net.locode.platform.resource.service.MetaDataManager metaDataManager =
            Mockito.mock(net.locode.platform.resource.service.MetaDataManager.class);
        Mockito.when(metaDataManager.listMetaTableByNameWithColumns(org.mockito.ArgumentMatchers.anyString()))
            .thenReturn(List.of());
        manager = new OptDataScopeManagerImpl();
        ReflectionTestUtils.setField(manager, "optDataScopeDao", optDataScopeDao);
        ReflectionTestUtils.setField(manager, "dataScopeExpressionValidator",
            new DataScopeExpressionValidator(metaDataManager));
    }

    private OptDataScope scope(String filterCondition) {
        OptDataScope scope = new OptDataScope();
        scope.setOptScopeCode("SC0001");
        scope.setModuleId("M001");
        scope.setScopeName("测试范围");
        scope.setFilterCondition(filterCondition);
        return scope;
    }

    /** 非法表达式：create/update 均拒绝且 DAO 未被调用。 */
    @Test
    void invalidConditionIsRejectedOnCreateAndUpdate() {
        for (String invalid : List.of("   ", "[unit_code] = {topUnitCode}", "{D(userUnits++)}")) {
            ObjectException createException = assertThrows(ObjectException.class,
                () -> manager.createOptDataScope(scope(invalid)));
            assertEquals(ObjectException.DATA_VALIDATE_ERROR, createException.getExceptionCode());
            ObjectException updateException = assertThrows(ObjectException.class,
                () -> manager.updateOptDataScope(scope(invalid)));
            assertEquals(ObjectException.DATA_VALIDATE_ERROR, updateException.getExceptionCode());
        }
        verify(optDataScopeDao, never()).saveNewObject(any(OptDataScope.class));
        verify(optDataScopeDao, never()).updateObject(any(OptDataScope.class));
    }

    /** 合法表达式：正常保存并返回（物理表直写场景，元数据搜不到表）。 */
    @Test
    void validConditionIsSaved() {
        OptDataScope created = manager.createOptDataScope(
            scope("[dde_orders.unit_code] in ({userUnits})"));
        assertEquals("SC0001", created.getOptScopeCode());
        assertTrue(created.getLastUpdateTime() != null, "保存时应刷新更新时间");
        verify(optDataScopeDao).saveNewObject(any(OptDataScope.class));

        OptDataScope updated = manager.updateOptDataScope(
            scope("[dde_orders.create_user] = {currentUser.userCode}"));
        assertEquals("SC0001", updated.getOptScopeCode());
        verify(optDataScopeDao).updateObject(any(OptDataScope.class));
    }
}
