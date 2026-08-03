package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowVariable;

import java.util.List;

/**
 * 工作流上下文变量服务（从 FlowInstManager 拆分）：流程变量与节点变量的读写删。
 */
public interface FlowVariableService {

    /**
     * 保存流程全局变量。
     */
    void saveFlowVariable(String flowInstId, String sVar, Object sValue);

    /**
     * 保存节点变量（按节点实例 ID 定位其运行令牌）。
     */
    void saveFlowNodeVariable(String nodeInstId, String sVar, Object sValue);

    /**
     * 保存节点变量（按运行令牌定位）。
     */
    void saveFlowNodeVariable(String flowInstId, String runToken, String sVar, Object sValue);

    /**
     * 列出流程实例的所有变量。
     */
    List<FlowVariable> listFlowVariables(String flowInstId);

    /**
     * 按变量名查看流程实例的同名变量列表。
     */
    List<FlowVariable> viewFlowVariablesByVarName(String flowInstId, String varName);

    /**
     * 查看指定运行令牌下的节点变量。
     */
    FlowVariable viewNodeVariable(String flowInstId, String runToken, String varName);

    /**
     * 删除变量（flowInstId 必填，runToken/varName 可选）。
     */
    void deleteFlowVariable(String flowInstId, String runToken, String varName);
}
