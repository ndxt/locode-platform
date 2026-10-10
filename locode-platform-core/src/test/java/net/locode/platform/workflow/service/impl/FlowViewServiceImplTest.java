package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

class FlowViewServiceImplTest {

    @Test
    void completedNodeResolvesHandlerNameFromDaoLastUpdatorWithinInstanceTenant() {
        FlowViewServiceImpl service = new FlowViewServiceImpl();
        service.flowInstanceDao = Mockito.mock(FlowInstanceDao.class);
        service.nodeInstanceDao = Mockito.mock(NodeInstanceDao.class);
        FlowInstance instance = Mockito.mock(FlowInstance.class);
        Mockito.when(instance.getTopUnit()).thenReturn("tenant-a");
        Mockito.when(instance.getFlowCode()).thenReturn("flow-a");
        Mockito.when(service.flowInstanceDao.getObjectById("instance-a")).thenReturn(instance);

        JSONObject node = new JSONObject();
        node.put("nodeInstId", "node-a");
        node.put("nodeState", "C");
        node.put("lastUpdator", "operator-a");
        JSONArray rows = new JSONArray();
        rows.add(node);
        Mockito.when(service.nodeInstanceDao.viewFlowNodes("instance-a", "flow-a", instance.getFlowVersion()))
                .thenReturn(rows);

        try (MockedStatic<CodeRepositoryUtil> dictionary = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            dictionary.when(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "operator-a", "zh_CN"))
                    .thenReturn("Test Operator");

            JSONObject result = service.viewFlowNodes("instance-a").getJSONObject(0);

            Assertions.assertEquals("Test Operator", result.getString("lastUpdateUserName"));
            Assertions.assertEquals("operator-a", result.getString("lastUpdator"));
            dictionary.verify(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "operator-a", "zh_CN"));
        }
    }
}
