package net.locode.platform.ai.controller;


import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.dto.SimpleRequest;
import net.locode.platform.ai.service.AiDesignManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * AI设计器，用于生成，需求文档，工作流描述文件
 */
@Controller
@RequestMapping("/ai/design")
@Tag(name = "AI设计服务", description = "提供需求文档和工作流设计生成能力")
public class AiDesignController extends BaseController {

    @Autowired
    private AiDesignManager aiDesignManager;

    /**
     * 生成工作流描述JSON
     *
     * @param request 工作流生成请求
     * @return 工作流JSON对象
     */
    @PostMapping("/gen-flow")
    @WrapUpResponseBody
    @Operation(summary = "生成工作流描述", description = "根据流程文字描述生成符合规范的工作流JSON")
    public Object generateWorkflow(@RequestBody SimpleRequest request) {
        return aiDesignManager.generateWorkflow(request);
    }

    /**
     * 生成应用模块列表JSON
     *
     * @param request 模块生成请求
     * @return 模块描述JSON对象
     */
    @PostMapping("/gen-modules")
    @WrapUpResponseBody
    @Operation(summary = "生成应用模块列表", description = "根据应用文字描述生成模块描述JSON")
    public Object generateModules(@RequestBody SimpleRequest request) {
        return aiDesignManager.generateModules(request);
    }

    /**
     * 生成模块相关表结构JSON
     *
     * @param request 表结构生成请求
     * @return 表结构JSON对象
     */
    @PostMapping("/gen-tables")
    @WrapUpResponseBody
    @Operation(summary = "生成表结构设计", description = "根据模块功能描述生成符合规范的表结构JSON")
    public Object generateTableStruct(@RequestBody SimpleRequest request) {
        return aiDesignManager.generateTableStruct(request);
    }

    /**
     * 清除设计历史记忆
     *
     * @param conversationId 会话ID
     */
    @DeleteMapping("/history/{conversationId}")
    @WrapUpResponseBody
    @Operation(summary = "清除设计历史", description = "清除指定会话的设计记忆")
    public void clearHistory(
            @Parameter(description = "会话ID", required = true)
            @PathVariable String conversationId) {
        aiDesignManager.clearDesignHistory(conversationId);
    }
}
