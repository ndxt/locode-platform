package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowWorkTeam;

import java.util.List;

/**
 * 流程工作组服务（从 FlowInstManager 拆分）：流程/节点角色的用户委派、删除、查询与更新。
 */
public interface FlowTeamService {

    /**
     * 指定运行令牌下的角色用户集合：DB 中已有但不在集合中的将被删除，集合中的新用户将被追加。
     */
    void assignFlowWorkTeam(String flowInstId, String roleCode, String runToken,
                            List<String> userCodeSet);

    /**
     * 指定流程实例角色的用户集合（运行令牌默认 "T"）。
     */
    void assignFlowWorkTeam(String flowInstId, String roleCode,
                            List<String> userCodeSet);

    /**
     * 按节点实例定位流程实例和运行令牌，再委派角色用户。
     */
    void assignFlowWorkTeamByNode(String nodeInstId, String roleCode,
                                  List<String> userCodeSet);

    /**
     * 删除流程实例中指定角色和用户的办件成员。
     */
    void deleteFlowWorkTeam(String flowInstId, String roleCode, String userCode);

    /**
     * 删除流程实例中指定角色的全部办件成员。
     */
    void deleteFlowWorkTeam(String flowInstId, String roleCode);

    /**
     * 查看流程实例的全部办件成员。
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId);

    /**
     * 按角色查看流程实例的办件成员。
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode);

    /**
     * 更新办件角色记录（merge）。
     */
    void updateFlowWorkTeam(FlowWorkTeam u);
}
