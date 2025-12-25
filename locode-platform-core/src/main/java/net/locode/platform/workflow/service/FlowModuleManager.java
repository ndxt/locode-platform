package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;

import java.util.List;
import java.util.Map;

public interface FlowModuleManager {

    /**
     * 根据过滤条件查询相关角色定义列表
     * @param filter 过滤条件
     * @param pageDesc 分页参数
     * @return 角色定义列表
     */
    List<FlowRoleDefine> listFlowRoleDefinesByFilter(Map<String, Object> filter, PageDesc pageDesc);

    /**
     * 根据主键id获取角色定义
     * @param roleId 主键id
     * @return
     */
    FlowRoleDefine getFlowRoleDefineById(String roleId);

    /**
     * 新增角色定义
     * @param optTeamRole 角色定义
     */
    void saveFlowRoleDefine(FlowRoleDefine optTeamRole);
    /**
     * 批量改变角色菜单
     * @param moduleId 菜单id
     * @param optTeamRoleIds 角色id集合
     */
    int[] batchUpdateTeamByModuleId(String moduleId, List<String> optTeamRoleIds);
    /**
     * 批量改变变量菜单
     * @param moduleId 菜单id
     * @param optVariableIds 变量id集合
     */
    int[] batchUpdateVariableByModuleId(String moduleId, List<String> optVariableIds);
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
     * 根据过滤条件查询相关变量定义列表
     * @param filter 过滤条件
     * @param pageDesc 分页参数
     * @return 变量定义列表
     */
    List<FlowVariableDefine> listFlowVariableDefinesByFilter(Map<String, Object> filter, PageDesc pageDesc);

    /**
     * 根据主键id获取变量定义
     * @param variableId 主键id
     * @return
     */
    FlowVariableDefine getFlowVariableDefineById(String variableId);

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

    //TODO 添加业务的阶段 维护
}
