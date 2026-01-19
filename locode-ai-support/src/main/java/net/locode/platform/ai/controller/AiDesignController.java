package net.locode.platform.ai.controller;


import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.dto.ModuleGenerateRequest;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;
import net.locode.platform.ai.service.AiDesignManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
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
    public Object generateWorkflow(@RequestBody WorkflowGenerateRequest request) {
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
    public Object generateModules(@RequestBody ModuleGenerateRequest request) {
        return aiDesignManager.generateModules(request);
    }
}
