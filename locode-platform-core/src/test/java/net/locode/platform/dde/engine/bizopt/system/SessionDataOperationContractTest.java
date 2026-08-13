package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * SessionDataOperation kickOthers 增强契约测试：
 * 覆盖两种语义——无 targetUserCode 时保持原行为（踢当前操作者其他设备会话），
 * 有 targetUserCode 时管理员强制踢该用户全部会话。
 */
class SessionDataOperationContractTest {

    @BeforeEach
    void bindRequest() {
        // SessionDataOperation.runOpt 在无 HTTP 请求时会对 kickOthers 等操作短路返回错误，
        // 这里绑定一个 mock 请求使流程进入 handleKickOthers。
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
    }

    @AfterEach
    void clearRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void kickOthersWithTargetUserCodeKicksAllTargetSessions() throws Exception {
        SessionDataManager sessionManager = mock(SessionDataManager.class);
        SessionDataOperation operation = newOperation(sessionManager);

        JSONObject callParams = new JSONObject();
        callParams.put("optType", "kickOthers");
        callParams.put("targetUserCode", "TARGET_USER");

        ResponseData resp = operation.runOpt(new BizModel(), node(callParams), new DataOptContext(Locale.CHINA));

        assertEquals(ResponseData.RESULT_OK, resp.getCode());
        // 传不存在的 exceptSessionId，等价于踢该用户全部会话
        verify(sessionManager).kickOtherSessionByName("TARGET_USER", "FORCE_LOGOUT_ALL");
    }

    @Test
    void kickOthersWithoutTargetUserCodeKeepsLegacyBehavior() throws Exception {
        SessionDataManager sessionManager = mock(SessionDataManager.class);
        SessionDataOperation operation = newOperation(sessionManager);

        DataOptContext context = mock(DataOptContext.class);
        UserInfo operator = new UserInfo();
        operator.setUserCode("OPERATOR");
        when(context.getCurrentUser()).thenReturn(operator);
        when(context.getSessionId()).thenReturn("sess-current");

        JSONObject callParams = new JSONObject();
        callParams.put("optType", "kickOthers");

        operation.runOpt(new BizModel(), node(callParams), context);

        // 缺省语义：踢当前操作者除当前会话外的其他会话
        verify(sessionManager).kickOtherSessionByName("OPERATOR", "sess-current");
    }

    private static SessionDataOperation newOperation(SessionDataManager sessionManager) {
        SessionDataOperation operation = new SessionDataOperation();
        ReflectionTestUtils.setField(operation, "sessionDataManager", sessionManager);
        ReflectionTestUtils.setField(operation, "messageSource", messageSource());
        return operation;
    }

    private static OptNode node(JSONObject callParams) {
        JSONObject nodeJson = new JSONObject();
        nodeJson.put("id", "session-data-node");
        nodeJson.put("type", "sessionData");
        nodeJson.put("name", "会话数据");
        nodeJson.put("callParams", callParams);
        return new OptNode(nodeJson);
    }

    private static ResourceBundleMessageSource messageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        source.setUseCodeAsDefaultMessage(true);
        return source;
    }
}
