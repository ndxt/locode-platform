package net.locode.platform.ai.service;

import net.locode.platform.ai.dto.SimpleRequest;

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
    Object generateWorkflow(SimpleRequest request);

    /**
     * 根据文字描述生成应用模块列表JSON
     *
     * @param request 模块生成请求
     * @return 模块描述JSON对象
     */
    Object generateModules(SimpleRequest request);

    /**
     * 根据模块功能描述生成表结构JSON
     *
     * @param request 表结构生成请求
     * @return 表结构JSON对象
     */
    Object generateTableStruct(SimpleRequest request);

    /**
     * 根据提示生成权限表达式
     *
     * @param request 权限表达式生成请求
     * @return 权限表达式
     */
    String generatePermissionExpression(SimpleRequest request);

    /**
     * 根据提示生成四则运算表达式
     *
     * @param request 表达式生成请求
     * @return 表达式
     */
    String generateFormula(SimpleRequest request);
}
