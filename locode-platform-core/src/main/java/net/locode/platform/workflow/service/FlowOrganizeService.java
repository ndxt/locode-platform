package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowOrganize;

import java.util.List;
import java.util.Map;

/**
 * 工作流机构服务（从 FlowInstManager 拆分）：流程实例按角色绑定的机构（UnitCode）集合的增删查。
 */
public interface FlowOrganizeService {

    /**
     * 为流程实例的指定角色分配单个机构（已存在则跳过）。
     */
    void assignFlowOrganize(String flowInstId, String roleCode, String unitCode);

    /**
     * 为流程实例的指定角色分配机构集合（差量同步：库里不在集合中的会被删除，集合中新增的会被写入）。
     */
    void assignFlowOrganize(String flowInstId, String roleCode, List<String> unitCodeSet);

    /**
     * 为流程实例的指定角色分配单个机构并附带权限说明（已存在则跳过）。
     */
    void assignFlowOrganize(String flowInstId, String roleCode, String unitCode, String authDesc);

    /**
     * 为流程实例的指定角色分配机构集合并附带权限说明（仅新增不存在的，不删除已有）。
     */
    void assignFlowOrganize(String flowInstId, String roleCode, List<String> unitCodeSet, String authDesc);

    /**
     * 删除流程实例下某角色某机构的绑定。
     */
    void deleteFlowOrganize(String flowInstId, String roleCode, String unitCode);

    /**
     * 删除流程实例下某角色的所有机构绑定。
     */
    void deleteFlowOrganize(String flowInstId, String roleCode);

    /**
     * 查看流程实例的全部机构绑定，按角色分组返回 roleCode -&gt; unitCode 列表。
     */
    Map<String, List<String>> viewFlowOrganize(String flowInstId);

    /**
     * 查看流程实例下指定角色的机构绑定明细列表。
     */
    List<FlowOrganize> viewFlowOrganizeList(String flowInstId, String roleCode);
}
