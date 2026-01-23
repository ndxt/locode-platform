package net.locode.platform.ai.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.dto.SimpleRequest;
import net.locode.platform.ai.service.DdeAgentManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

/**
 * DDE接口API生成agent
 */
@Controller
@RequestMapping("/ai/apiAgent")
@Tag(name = "DDE接口API生成agent", description = "DDE接口API生成agent，根据要求生成api接口逻辑编排")
public class DdeAgentController extends BaseController {

    @Autowired
    private DdeAgentManager ddeAgentManager;

    /**
     * 生成业务操作流JSON
     *
     * @param request 业务描述
     * @return 业务操作流JSON
     */
    @PostMapping("/gen-api")
    @WrapUpResponseBody
    @Operation(summary = "生成业务操作流", description = "根据业务描述生成可运行的业务操作流程JSON")
    public Object generateOptFlow(@RequestBody SimpleRequest request) {
        return ddeAgentManager.generateOptFlow(request);
    }

    /**
     * 清除Agent会话历史
     *
     * @param conversationId 会话ID
     */
    @DeleteMapping("/history/{conversationId}")
    @WrapUpResponseBody
    @Operation(summary = "清除Agent历史", description = "清除指定会话的Agent上下文")
    public void clearHistory(
            @Parameter(description = "会话ID", required = true)
            @PathVariable String conversationId) {
        ddeAgentManager.clearHistory(conversationId);
    }
}
