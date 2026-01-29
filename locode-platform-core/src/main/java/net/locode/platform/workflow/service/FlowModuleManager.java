package net.locode.platform.workflow.service;

import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;

import java.util.List;

public interface FlowModuleManager {

    /**
     * 获取模块中角色定义
     * @param moduleId 过滤条件
     * @return 角色定义列表
     */
    List<FlowRoleDefine> listFlowRoleDefines(String moduleId);

    /**
     * 获取模块和通用模块中的所有角色定义
     * @param moduleId 过滤条件
     * @return 角色定义列表
     */
    List<FlowRoleDefine> listFlowRoleDefinesForMap(String moduleId);
    /**
     * 新增角色定义
     * @param optTeamRole 角色定义
     */
    void saveFlowRoleDefine(FlowRoleDefine optTeamRole);

    /**
     * 更新角色定义
     * @param optTeamRole 角色定义
     */
    void updateFlowRoleDefine(FlowRoleDefine optTeamRole);

    /**
     * 根据角色定义id删除角色定义
     * @param roleId 角色定义id
     */
    void deleteFlowRoleDefineById(String roleId);

    /**
     * 根据模块和角色代码删除角色定义
     * @param moduleId 模块ID
     * @param roleCode 角色代码
     */
    void deleteFlowRoleDefine(String moduleId, String roleCode);

    /**
     * 获取模块中相关变量定义列表
     * @param moduleId 过滤条件
     * @return 变量定义列表
     */
    List<FlowVariableDefine> listFlowVariableDefines(String moduleId);

    /**
     * 获取模块和通用模块中的所有变量定义
     * @param moduleId 过滤条件
     * @return 角色定义列表
     */
    List<FlowVariableDefine> listFlowVariableDefinesForMap(String moduleId);
    /**
     * 新增变量定义
     * @param FlowVariableDefine 变量定义
     */
    void saveFlowVariableDefine(FlowVariableDefine FlowVariableDefine);

    /**
     * 更新变量定义
     * @param FlowVariableDefine 变量定义
     */
    void updateFlowVariableDefine(FlowVariableDefine FlowVariableDefine);

    /**
     * 根据变量定义id删除变量定义
     * @param variableId 变量定义id
     */
    void deleteFlowVariableDefineById(String variableId);

    /**
     * 根据模块和变量名删除变量定义
     * @param moduleId 模块ID
     * @param varName 变量名
     */
    void deleteFlowVariableDefine(String moduleId, String varName);

    List<FlowStageDefine> listFlowStageDefines(String moduleId);

    List<FlowStageDefine> listFlowStageDefinesForMap(String moduleId);

    void saveFlowStageDefine(FlowStageDefine flowStageDefine);

    void updateFlowStageDefine(FlowStageDefine flowStageDefine);

    void deleteFlowStageDefineById(String moduleId, String stageCode);

    List<FlowOrganizeDefine> listFlowOrganizeDefines(String moduleId);

    List<FlowOrganizeDefine> listFlowOrganizeDefinesForMap(String moduleId);

    void saveFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine);

    void updateFlowOrganizeDefine(FlowOrganizeDefine flowOrganizeDefine);

    void deleteFlowOrganizeDefineById(String moduleId, String roleCode);

}
