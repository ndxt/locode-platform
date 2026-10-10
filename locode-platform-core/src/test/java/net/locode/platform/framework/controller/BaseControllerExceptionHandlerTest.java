package net.locode.platform.framework.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 验证 BaseController.exceptionHandler 在响应不可写（客户端断连/响应已提交/输出流被占用）
 * 场景下不再抛出二次异常。
 */
class BaseControllerExceptionHandlerTest {

    private final BaseController controller = new BaseController() {
    };

    /**
     * 模拟真实故障链：消息转换器写响应体时客户端断开，
     * Spring 包装为 HttpMessageNotWritableException 交给 @ExceptionHandler。
     */
    @Test
    void responseWriteFailureSkipsErrorBody() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST",
                "/apis/app/workspace/TestOnt01/contents:batch");
        MockHttpServletResponse response = new MockHttpServletResponse();
        HttpMessageNotWritableException ex = new HttpMessageNotWritableException(
                "I/O error while writing output message", new IOException("Broken pipe"));

        Assertions.assertDoesNotThrow(() -> controller.exceptionHandler(ex, request, response));
        Assertions.assertTrue(response.getContentAsString().isEmpty());
    }

    /** 容器专有的 ClientAbortException（按类名后缀识别）出现在因果链中同样跳过写响应。 */
    @Test
    void clientAbortInCauseChainSkipsErrorBody() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/apis/demo");
        MockHttpServletResponse response = new MockHttpServletResponse();

        Assertions.assertDoesNotThrow(() -> controller.exceptionHandler(
                new RuntimeException("wrap", new ClientAbortException()), request, response));
        Assertions.assertTrue(response.getContentAsString().isEmpty());
    }

    /** 响应已提交（业务异常抛出前响应流已部分写出）时不补写错误信息。 */
    @Test
    void committedResponseSkipsErrorBody() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/demo");
        MockHttpServletResponse response = new MockHttpServletResponse();
        response.setCommitted(true);

        Assertions.assertDoesNotThrow(() -> controller.exceptionHandler(
                new IllegalStateException("late failure"), request, response));
        Assertions.assertTrue(response.getContentAsString().isEmpty());
    }

    /**
     * 输出流已被 getOutputStream() 占用时，写响应降级为 warn 而不是抛 IllegalStateException。
     * MockHttpServletResponse 不严格执行 Writer/OutputStream 互斥规则，用 Mockito 模拟真实容器行为。
     */
    @Test
    void streamOccupiedResponseDegradesInsteadOfThrowing() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/apis/demo");
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenThrow(new IllegalStateException(
                "getOutputStream() has already been called for this response"));

        Assertions.assertDoesNotThrow(() -> controller.exceptionHandler(
                new RuntimeException("业务异常"), request, response));
        verify(response, never()).getOutputStream();
    }

    /** 常规异常路径不受影响，仍正常输出 500 错误 JSON。 */
    @Test
    void normalExceptionStillWritesErrorJson() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/demo");
        MockHttpServletResponse response = new MockHttpServletResponse();

        controller.exceptionHandler(new RuntimeException("业务异常"), request, response);

        JSONObject body = JSON.parseObject(response.getContentAsString());
        Assertions.assertEquals(ResponseData.ERROR_INTERNAL_SERVER_ERROR, body.getIntValue("code"));
    }

    /** 模拟 Tomcat 的 org.apache.catalina.connector.ClientAbortException（类名后缀匹配）。 */
    private static class ClientAbortException extends IOException {
        private static final long serialVersionUID = 1L;
    }
}
