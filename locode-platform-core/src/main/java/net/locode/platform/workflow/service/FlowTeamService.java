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
     * 删除指定角色的办件成员；runToken 为 null 时覆盖所有令牌，userCode 为 null 时删除范围内的所有成员。
     */
    void deleteFlowWorkTeam(String flowInstId, String roleCode, String runToken, String userCode);

    /**
     * 查看流程实例的全部办件成员。
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId);

    /**
     * 按角色查看流程实例的办件成员。
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode);
}
