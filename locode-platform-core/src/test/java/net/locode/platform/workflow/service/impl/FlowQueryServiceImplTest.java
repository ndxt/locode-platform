package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * FlowQueryService 不变式测试：查询条件透传 + DAO 返回 null 时归一为空数组（不变式 7）。
 */
@ExtendWith(MockitoExtension.class)
class FlowQueryServiceImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;

    private FlowQueryServiceImpl queryService;

    @BeforeEach
    void setUp() {
        queryService = new FlowQueryServiceImpl();
        ReflectionTestUtils.setField(queryService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(queryService, "nodeInstanceDao", nodeInstanceDao);
    }

    @Test
    void listFlowInstance_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(flowInstanceDao.listObjectsByPropertiesAsJson(anyMap(), any(PageDesc.class)))
            .thenReturn(null);

        JSONArray result = queryService.listFlowInstance(flowQueryCondition(), new PageDesc(1, 20));

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void listFlowInstance_passesFilterMapAndPageDesc_andReturnsDaoResult() {
        WorkflowQueryCondition condition = flowQueryCondition();
        condition.setFlowCode("flow-a");
        PageDesc pageDesc = new PageDesc(2, 20);
        JSONArray daoResult = new JSONArray();
        daoResult.add("stub-row");
        when(flowInstanceDao.listObjectsByPropertiesAsJson(anyMap(), eq(pageDesc)))
            .thenReturn(daoResult);

        JSONArray result = queryService.listFlowInstance(condition, pageDesc);

        assertSame(daoResult, result);
        ArgumentCaptor<Map<String, Object>> filterCaptor = ArgumentCaptor.forClass(Map.class);
        verify(flowInstanceDao).listObjectsByPropertiesAsJson(filterCaptor.capture(), eq(pageDesc));
        // toFilterMap 透传：topUnit 强制派生、flowCode 透传、FLOW 类型将 state 映射为 instState
        assertEquals("tenant-a", filterCaptor.getValue().get("topUnit"));
        assertEquals("flow-a", filterCaptor.getValue().get("flowCode"));
        assertEquals("N", filterCaptor.getValue().get("instState"));
    }

    @Test
    void listFlowNodeInstances_returnsEmptyJsonArray_whenDaoReturnsNull() {
        when(nodeInstanceDao.listNodeInstances(anyMap(), any(PageDesc.class))).thenReturn(null);

        JSONArray result = queryService.listFlowNodeInstances(flowQueryCondition(), new PageDesc(1, 20));

        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void sanitizePageDesc_keepsValidValues() {
        PageDesc p = new PageDesc(2, 50);
        FlowQueryServiceImpl.sanitizePageDesc(p);
        assertEquals(2, p.getPageNo());
        assertEquals(50, p.getPageSize());
    }

    @Test
    void sanitizePageDesc_defaultsZeroToMinimum() {
        PageDesc p = new PageDesc(0, 0);
        FlowQueryServiceImpl.sanitizePageDesc(p);
        assertEquals(1, p.getPageNo());
        assertEquals(20, p.getPageSize());
    }

    @Test
    void sanitizePageDesc_capsLargePageSize() {
        PageDesc p = new PageDesc(1, 99999);
        FlowQueryServiceImpl.sanitizePageDesc(p);
        assertEquals(1, p.getPageNo());
        assertEquals(1000, p.getPageSize());
    }

    @Test
    void sanitizePageDesc_preservesNotPagingMarker() {
        PageDesc p = PageDesc.createNotPaging();
        FlowQueryServiceImpl.sanitizePageDesc(p);
        assertEquals(-1, p.getPageNo());
        assertEquals(-1, p.getPageSize());
    }

    @Test
    void sanitizePageDesc_negativePageNoOtherThanMinusOneCorrectedTo1() {
        PageDesc p = new PageDesc(-5, 10);
        FlowQueryServiceImpl.sanitizePageDesc(p);
        assertEquals(1, p.getPageNo());
        assertEquals(10, p.getPageSize());
    }

    @Test
    void sanitizePageDesc_nullIsNoOp() {
        FlowQueryServiceImpl.sanitizePageDesc(null);
    }

    /** 构造一个合法的流程查询条件：applyTrustTenant 后 toFilterMap 不会抛异常。 */
    private static WorkflowQueryCondition flowQueryCondition() {
        WorkflowQueryCondition condition = new WorkflowQueryCondition();
        condition.applyTrustTenant("tenant-a", "app-a");
        condition.setState("N");
        return condition;
    }
}
