package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class FlowManagerControllerNodeNamesTest {

    private FlowManagerController controller;
    private FlowRuntimeQueryService runtimeQuery;
    private HttpServletRequest request;
    private UserInfo currentUser;

    @BeforeEach
    void setUp() {
        controller = new FlowManagerController();
        runtimeQuery = Mockito.mock(FlowRuntimeQueryService.class);
        request = Mockito.mock(HttpServletRequest.class);
        ReflectionTestUtils.setField(controller, "flowRuntimeQueryService", runtimeQuery);

        FlowInstance instance = new FlowInstance();
        instance.setFlowInstId("instance-a");
        instance.setTopUnit("tenant-a");
        instance.setApplicationId("application-a");
        Mockito.when(runtimeQuery.getFlowInstById("instance-a")).thenReturn(instance);
        currentUser = new UserInfo();
        currentUser.setUserCode("viewer-a");
    }

    @Test
    void resolvesNamesInAuthorizedInstanceTenantAndPreservesOperatorCodes() {
        NodeInstance node = new NodeInstance();
        node.setNodeInstId("node-instance-a");
        node.setFlowInstId("instance-a");
        node.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        node.setUserCode("assignee-a");
        node.setLastUpdator("operator-a");
        Mockito.when(runtimeQuery.listFlowInstNodes("instance-a")).thenReturn(List.of(node));

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> dictionary = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(currentUser);
            dictionary.when(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "assignee-a", null))
                .thenReturn("Assigned User");
            dictionary.when(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "operator-a", null))
                .thenReturn("Actual Operator");

            JSONArray result = controller.listFlowInstNodes("instance-a", request);

            Assertions.assertEquals(1, result.size());
            JSONObject record = result.getJSONObject(0);
            Assertions.assertEquals("node-instance-a", record.getString("nodeInstId"));
            Assertions.assertEquals("assignee-a", record.getString("userCode"));
            Assertions.assertEquals("Assigned User", record.getString("userName"));
            Assertions.assertEquals("operator-a", record.getString("lastUpdator"));
            Assertions.assertEquals("Actual Operator", record.getString("lastUpdateUserName"));
            Assertions.assertEquals("operator-a", node.getLastUpdator());
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "viewer-a"));
            dictionary.verify(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "assignee-a", null));
            dictionary.verify(() -> CodeRepositoryUtil.getValue("tenant-a", "userCode", "operator-a", null));
            dictionary.verifyNoMoreInteractions();
        }
    }

    @Test
    void deniedInstanceDoesNotQueryNodesOrResolveNames() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> dictionary = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(currentUser);
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "viewer-a"))
                .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "forbidden"));

            ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> controller.listFlowInstNodes("instance-a", request));

            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, error.getExceptionCode());
            Mockito.verify(runtimeQuery, Mockito.never()).listFlowInstNodes(Mockito.anyString());
            dictionary.verifyNoInteractions();
        }
    }
}
