package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.po.*;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 流程管理业务接口类
 * <流程终止，暂停，唤醒，回退等操作>
 *
 * @author codefan@sina.com
 * @version 2.0 <br>
 */
public interface FlowInstManager {
    //------------查看流程运行状态图---------------------------------

    /**
     * 获取系统中所有的流程实例
     *
     * @param condition 类型化查询条件，topUnit 由可信上下文派生（不可由调用方注入）
     * @param pageDesc  分页描述
     * @return
     */
    JSONArray listFlowInstance(WorkflowQueryCondition condition, PageDesc pageDesc);

    /**
     * 根据流程、节点和业务条件查询流程节点实例。
     *
     * @param condition 类型化查询条件，topUnit 由可信上下文派生
     * @param pageDesc 分页描述
     * @return 流程节点实例列表
     */
    JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc);

    /**
     * 统计流程实例数量。
     *
     * @param condition 类型化统计条件及分组维度，topUnit 由可信上下文派生
     * @return 统计结果
     */
    JSONArray statFlowInstances(WorkflowStatsCondition condition);

    /**
     * 统计流程节点实例数量。
     *
     * @param condition 类型化统计条件及分组维度，topUnit 由可信上下文派生
     * @return 统计结果
     */
    JSONArray statFlowNodeInstances(WorkflowStatsCondition condition);

    /**
     * 查看工作流程实例状态或进度
     *
     * @param flowInstId 流程 实例id
     * @return XML 描述的流程流转状态图
     */
    Map<String, Object> viewFlowInstance(String flowInstId);

    //流程实例管理-------------------------------
    //-----------流程状态变更-----N 正常  C 完成   P 暂停 挂起     F 强行结束---------------------------

    /**
     * 终止一个流程  F 强行结束
     * 修改其流程id为负数
     * 更新所有节点状态为F
     * F 强行结束
     */
    int stopInstance(String flowInstId, UserInfo managerUser, String admindesc);

    /**
     * 暂停一个流程    P 暂停 挂起
     *
     * @param flowInstId  流程实例id
     * @param managerUser 管理人员代码
     * @param admindesc   管理原因
     */
    int suspendInstance(String flowInstId, UserInfo managerUser, String admindesc);

    /**
     * 激活一个 挂起的或者无效的流程  N 正常
     *
     * @param flowInstId  流程实例id
     * @param managerUser 管理人员代码
     * @param adminDesc   管理原因
     */
    int activateInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    /**
     * 查询某人暂停计时的流程
     *
     * @param userCode
     * @param pageDesc
     * @return
     */
    List<FlowInstance> listPauseTimerFlowInst(String userCode, PageDesc pageDesc);

    /**
     * 暂停流程计时
     *
     * @param flowInstId
     * @param managerUser
     */
    int suspendFlowInstTimer(String flowInstId, UserInfo managerUser);


    /**
     * 唤醒流程计时
     *
     * @param flowInstId
     * @param managerUser
     */
    int activizeFlowInstTimer(String flowInstId, UserInfo managerUser);

    /**
     * 设置流程期限
     *
     * @param flowInstId  流程实例编号
     * @param timeLimit   新的流程期限 5D3h
     * @param managerUser 管理人员代码
     * @param admindesc   流程期限更改原因说明
     * @return
     */
    long resetFlowTimeLimit(String flowInstId, String timeLimit, UserInfo managerUser, String admindesc);

    //------------流程属性修改----------------------------------

    /**
     * 更改流程所属机构
     *
     * @param flowInstId 流程实例ID
     * @param unitCode   机构代码
     */
    void updateFlowInstUnit(String flowInstId, String unitCode, UserInfo managerUser);


    //------日志信息查看-----------------

    /**
     * 获取流程实例下的节点实例列表
     *
     * @param wfinstid 流程实例编号
     * @return List<NodeInstance>
     */
    List<NodeInstance> listFlowInstNodes(String wfinstid);


    List<NodeInstance> listFlowActiveNodes(String wfinstid);
    //-----------节点状态变更-------------------------------
    /*
     * N 正常  B 已回退    C 完成   F被强制结束
     * P 暂停   W 等待子流程返回   S 等等前置节点（可能是多个）完成
     */

    /**
     * 暂停流程的一个节点  P 暂停
     */
    long suspendNodeInstance(String nodeInstId, UserInfo managerUser);

    /**
     * 使流程的 挂起和失效的节点 正常运行 N 正常
     */
    long activizeNodeInstance(String nodeInstId, UserInfo managerUser);


    /**
     * 强制修改流程的节点状态
     *
     * @param nodeInstId
     * @param newState
     */
    void updateNodeState(String nodeInstId, String newState, UserInfo managerUser);

    /**
     * 查询某人暂定计时的节点
     *
     * @param userCode
     * @param pageDesc
     * @return
     */
    List<NodeInstance> listPauseTimerNodeInst(String userCode, PageDesc pageDesc);

    /**
     * 暂停节点定时
     *
     * @param nodeInstId
     * @param managerUser
     */
    int suspendNodeInstTimer(String nodeInstId, UserInfo managerUser);


    /**
     * 唤醒节点定时
     *
     * @param nodeInstId
     * @param managerUser
     */
    int activizeNodeInstTimer(String nodeInstId, UserInfo managerUser);


    //----------流程分支管理-------------------------------

    /**
     * 强制一个并行分支的节点为游离状态，在提交其他并行分支前调用
     */
    String forceDissociateRuning(String nodeInstId, UserInfo managerUser);


    //------------节点属性修改----------------------------------

    /**
     * 更改节点所属机构
     *
     * @param nodeInstId 节点实例ID
     * @param unitCode   机构代码
     */
    void updateNodeInstUnit(String nodeInstId, String unitCode, UserInfo managerUser);


    /**
     * 更改节点的角色信息
     */
    void updateNodeRoleInfo(String nodeInstId, String roleType, String roleCode, UserInfo managerUser);

    /**
     * 设置流程期限
     *
     * @param nodeInstId  流程节点实例编号
     * @param timeLimit   新的流程期限 5D3h
     * @param managerUser 管理人员代码
     * @return
     */
    long resetNodeTimelimt(String nodeInstId, String timeLimit, UserInfo managerUser, String topUnit);


    //------------流程阶段管理-------------------------

    /**
     * 获取节点所在阶段信息
     *
     * @param flowInstId
     * @return
     */
    List<FlowStage> listStageInstByFlowInstId(String flowInstId);

    /**
     * 设置流程期限
     *
     * @param flowInstId  流程实例编号
     * @param timeLimit   新的流程期限 5D3h
     * @param managerUser 管理人员代码
     * @param adminDesc   流程期限更改原因说明
     * @return
     */
    long resetStageTimeLimit(String flowInstId, String stageId,
                             String timeLimit, UserInfo managerUser, String adminDesc);


    //--------------------任务分配和查看相关接口-----------------------------------

    /**
     * 分配工作小组 --办件角色
     *
     * @param flowInstId  流程实例号 不能为空
     * @param roleCode    办件角色 不能为空
     * @param runToken    令牌
     * @param userCodeSet 用户代码列表，添加
     */
    void assignFlowWorkTeam(String flowInstId, String roleCode, String runToken,
                            List<String> userCodeSet);

    /**
     * 分配工作小组 --办件角色
     *
     * @param flowInstId  流程实例号 不能为空
     * @param roleCode    办件角色 不能为空
     * @param userCodeSet 用户代码列表，添加
     */
    void assignFlowWorkTeam(String flowInstId, String roleCode,
                            List<String> userCodeSet);

    /**
     * 分配角色及变量
     *
     * @param flowInstId  流程实例号 不能为空
     * @param flowVariables  变量
     * @param flowRoleUsers 办件角色
     */
    void updateFlowInstanceTeamAndVar(String flowInstId, String nodeInstId,
                                      Map<String, String> flowVariables,
                                      Map<String, List<String>> flowRoleUsers);

    /**
     * 分配工作小组 --办件角色
     *
     * @param nodeInstId  节点实例号 不能为空
     * @param roleCode    办件角色 不能为空
     * @param userCodeSet 用户代码列表，添加
     */
    void assignFlowWorkTeamByNode(String nodeInstId, String roleCode,
                                  List<String> userCodeSet);

    /**
     * 删除工作小组--办件角色
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   办件角色 不能为空
     * @param userCode   用户代码，添加
     */
    void deleteFlowWorkTeam(String flowInstId, String roleCode, String userCode);

    /**
     * 删除工作小组--办件角色
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   办件角色 不能为空
     */
    void deleteFlowWorkTeam(String flowInstId, String roleCode);

    /**
     * 查看流程实例的办件角色
     *
     * @param flowInstId 流程实例号 不能为空
     * @return Map roleCode,Set userCode
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId);

    /**
     * 查看工作小组中某个角色的成员
     *
     * @param flowInstId 工作流实例号
     * @param roleCode   办件角色代码
     * @return Set userCode
     */
    List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode);

    /**
     * 分配流程机构
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   机构角色 不能为空
     * @param unitCode   机构代码，添加
     */
    void assignFlowOrganize(String flowInstId, String roleCode, String unitCode);

    /**
     * 分配流程机构 --办件角色
     *
     * @param flowInstId  流程实例号 不能为空
     * @param roleCode    机构角色 不能为空
     * @param unitCodeSet 机构代码列表，添加
     */
    void assignFlowOrganize(String flowInstId, String roleCode, List<String> unitCodeSet);

    /**
     * 分配流程机构
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   机构角色 不能为空
     * @param unitCode   机构代码，添加
     */
    void assignFlowOrganize(String flowInstId, String roleCode,
                            String unitCode, String authdesc);

    /**
     * 分配流程机构 -- 机构角色
     *
     * @param flowInstId  流程实例号 不能为空
     * @param roleCode    机构角色 不能为空
     * @param unitCodeSet 机构代码列表，添加
     */
    void assignFlowOrganize(String flowInstId, String roleCode,
                            List<String> unitCodeSet, String authdesc);

    /**
     * 删除流程机构 -- 机构角色
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   机构角色 不能为空
     * @param unitCode   机构代码，添加
     */
    void deleteFlowOrganize(String flowInstId, String roleCode, String unitCode);

    /**
     * 删除流程机构 -- 机构角色
     *
     * @param flowInstId 流程实例号 不能为空
     * @param roleCode   机构角色 不能为空
     */
    void deleteFlowOrganize(String flowInstId, String roleCode);

    /**
     * 查看流程机构
     *
     * @param flowInstId 流程实例号 不能为空
     * @return Map roleCode,Set unitCode
     */
    Map<String, List<String>> viewFlowOrganize(String flowInstId);

    /**
     * @param flowInstId 工作流实例号
     * @param roleCode   机构角色代码
     * @return 流程组织架构
     */
    List<FlowOrganize> viewFlowOrganizeList(String flowInstId, String roleCode);

    /**
     * 设置流程全局变量
     *
     * @param flowInstId 工作流实例号
     * @param sVar       变量名
     * @param sValue     变量值
     */
    void saveFlowVariable(String flowInstId, String sVar, Object sValue);

    /**
     * 设置流程节点上下文变量
     *
     * @param nodeInstId 节点实例号
     * @param sVar       变量名
     * @param sValue     变量值
     */
    void saveFlowNodeVariable(String nodeInstId, String sVar, Object sValue);


    /**
     * 设置流程节点上下文变量
     *
     * @param flowInstId 工作流实例号
     * @param runToken   令牌值
     * @param sVar       变量名
     * @param sValue     变量值
     */
    void saveFlowNodeVariable(String flowInstId, String runToken, String sVar, Object sValue);

    /**
     * 查询流程变量
     *
     * @param flowInstId 工作流实例号
     * @return 所有流程变量
     */
    List<FlowVariable> listFlowVariables(String flowInstId);

    /**
     * 查询某个流程变量
     *
     * @param flowInstId 工作流实例号
     * @param varname    变量名
     * @return 流程变量
     */
    List<FlowVariable> viewFlowVariablesByVarName(String flowInstId, String varname);


    /**
     * 查询某个流程节点的变量
     *
     * @param flowInstId 工作流实例号
     * @param varname    变量名
     * @param runToken   令牌
     * @return 流程变量
     */
    FlowVariable viewNodeVariable(String flowInstId, String runToken, String varname);

    /**
     * 删除流程变量
     * @param flowInstId 必须
     * @param runToken   非必须
     * @param varName    非必须
     */
    void deleteFlowVariable(String flowInstId, String runToken, String varName);

    /**
     * 更新办件角色
     *
     * @param u 办件角色
     */
    void updateFlowWorkTeam(FlowWorkTeam u);

    //------查看节点信息-------------------------
    /**
     * 获取节点实例的操作日志列表
     *
     * @param flowInstId 流程实例号
     * @param nodeInstId 节点实例好
     * @return List<WfActionLog>
     */
    List<? extends OperationLog> listNodeActionLogs(String flowInstId, String nodeInstId);

    List<? extends OperationLog> listNodeActionLogs(String nodeInstId);

    /**
     * 获取节点实例的操作日志列表
     *
     * @param flowInstId 流程实例id
     * @param topUnit    归宿租户
     * @return List<WfActionLog>
     */
    List<? extends OperationLog> listFlowActionLogs(String flowInstId, String topUnit);

    /**
     * 获取用户所有的操作记录
     *
     * @param userCode
     * @param pageDesc 和分页机制结合
     * @param lastTime if null return all
     * @return
     */
    List<? extends OperationLog> listUserActionLogs(String userCode, Date lastTime, PageDesc pageDesc);

    // ---------节点异常管理--------------------
    /**
     * 分配节点任务
     * Task_assigned 设置为 S 如果多于 一个人 放在 ActionTask 表中，并且把  Task_assigned 设置为 T
     */
    int assignNodeTask(String nodeInstId, String userCode,
                       UserInfo managerUser, String authDesc);

    // ---------节点任务委托--------------------


    void updateFlow(FlowInstance flowInstance);


    void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName, String flowOptTag,
                                      String userCode, String unitCode);

    /**
     * 删除流程实例数据
     *
     * @param flowInstId
     * @param userCode
     * @return
     */
    boolean deleteFlowInstById(String flowInstId, String userCode);

    /**
     * 获取节点实例列表
     *
     * @param searchColumn
     * @param pageDesc
     * @return
     */
    List<NodeInstance> listNodeInstance(Map<String, Object> searchColumn, PageDesc pageDesc);


    /**
     * 强制修改流程状态以及相关节点实例状态
     *
     * @param flowInstId
     * @param managerUser
     * @param instState
     * @param desc
     */
    void updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc);

    /**
     * 获取流程实例列表，并查询流程相关信息(fgw收文办结列表和发文办结列表)
     *
     * @param searchColumn
     * @param pageDesc
     * @return
     */
    JSONArray listFlowInstDetailed(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 批量删除工作流实例
     *
     * @param flowInstIds
     */
    void deleteFlowInstByIds(List<String> flowInstIds);

    /**
     * 流程定义时 必须用 nodeCode 进行节点标注
     * 将正在执行中的流程从一个版本迁移到另一个版本（只能在同一个流程的不通版本间迁移）
     *
     * @param flowCode   流程代码
     * @param newVersion 新的版本 如果 <=0 则替换为 最新版本
     * @param oldVersion 旧的版本， 如果 <=0 则将所有的版本 都迁移过过来
     * @return 返回迁移的流程实例数量
     */
    void upgradeFlowVersion(String flowCode, int newVersion, int oldVersion,
                            String topUnit, UserInfo managerUser);


}
