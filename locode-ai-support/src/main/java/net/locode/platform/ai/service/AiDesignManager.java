package net.locode.platform.ai.service;

import net.locode.platform.ai.dto.ModuleGenerateRequest;
import net.locode.platform.ai.dto.WorkflowGenerateRequest;

/**
 * AI设计管理接口
 */
public interface AiDesignManager {

    /**
     * 根据文字描述生成工作流JSON
     *
     * @param request 工作流生成请求
     * @return 工作流JSON对象
     */
    Object generateWorkflow(WorkflowGenerateRequest request);

    /**
     * 根据文字描述生成应用模块列表JSON
     *
     * @param request 模块生成请求
     * @return 模块描述JSON对象
     */
    Object generateModules(ModuleGenerateRequest request);
}
