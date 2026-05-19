package net.locode.platform.ai.controller;


import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.ai.dto.SimpleRequest;
import net.locode.platform.ai.dto.Text2SqlRequest;
import net.locode.platform.ai.service.AiDesignManager;
import net.locode.platform.ai.service.DdeAgentManager;
import net.locode.platform.ai.service.Text2SqlManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

/**
 * AI设计器，用于生成，需求文档，工作流描述文件
 */
@Controller
@RequestMapping("/ai/design")
@Tag(name = "AI设计服务", description = "提供需求文档和工作流设计生成能力")
public class AiDesignController extends BaseController {

    @Autowired
    private ChatMemory chatMemory;

    @Autowired
    private AiDesignManager aiDesignManager;

    @Autowired
    private DdeAgentManager ddeAgentManager;

    @Autowired
    private Text2SqlManager text2SqlManager;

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
     * 生成权限表达式
     *
     * @param request 权限表达式生成请求
     * @return 权限表达式
     */
    @PostMapping("/gen-role-express")
    @WrapUpResponseBody
    @Operation(summary = "生成权限表达式", description = "根据提示生成权限表达式")
    public String generatePermissionExpression(@RequestBody SimpleRequest request) {
        return aiDesignManager.generatePermissionExpression(request);
    }

    /**
     * 生成四则运算表达式
     *
     * @param request 表达式生成请求
     * @return 表达式
     */
    @PostMapping("/gen-formula")
    @WrapUpResponseBody
    @Operation(summary = "生成四则运算表达式", description = "根据提示生成复杂表达式")
    public String generateFormula(@RequestBody SimpleRequest request) {
        return aiDesignManager.generateFormula(request);
    }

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
     * 生成参数驱动SQL
     *
     * @param request SQL生成请求
     * @return 参数驱动SQL与参数列表
     */
    @PostMapping("/gen-sql")
    @WrapUpResponseBody
    @Operation(summary = "生成参数驱动SQL", description = "根据任务描述生成参数驱动SQL与参数列表")
    public Object generateParamDriverSql(@RequestBody Text2SqlRequest request) {
        return text2SqlManager.generateParamsDriverSql(request);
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
        chatMemory.clear(conversationId);
    }
}
