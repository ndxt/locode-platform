package net.locode.platform.workflow.service;

import java.util.Map;

/**
 * 流程定义设计器元数据服务：为前端设计器提供节点类别、角色类别等字典数据。
 *
 * <p>从 {@link FlowDefine} 拆出，与流程定义 CRUD 无关；方法均为只读枚举/字典查询，
 * 实现类以只读事务运行。</p>
 */
public interface FlowDefinitionMetadataService {

    /** 例举所有节点操作类别。 */
    Map<String, String> listAllOptType();

    /** 例举所有节点类别（A:开始 C:业务 R:路由 F:结束）。 */
    Map<String, String> listAllNodeType();

    /** 列举所有角色类别。 */
    Map<String, String> listRoleType();

    /**
     * 列举所有角色。
     *
     * @param topUnit 租户
     * @return 角色类别到角色映射
     */
    Map<String, Map<String, String>> listAllRole(String topUnit);

    /**
     * 按角色类别列举角色。
     *
     * @param stype  角色类别
     * @param topUnit 租户
     * @return 角色名称和类别对应列表
     */
    Map<String, String> listRoleByType(String stype, String topUnit);

    /** @return 内置的流程机构表达式。 */
    Map<String, String> listInsideUnitExp();
}
