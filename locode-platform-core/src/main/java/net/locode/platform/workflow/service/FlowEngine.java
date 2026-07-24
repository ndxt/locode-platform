package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.po.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 流程运行接口
 */
public interface FlowEngine {

    /**
     * 创建流程实例  返回流程实例
     *
     * @param options 流程创建选项（业务字段，不含可信归属）
     * @param context 可信执行上下文，topUnit/applicationId/operator 等由此派生，不可被 options 覆盖
     * @return 流程实例
     */
    FlowInstance createInstance(CreateFlowOptions options, WorkflowExecutionContext context);


    //--------------------提交流程业务节点-----------------------------------
    /**
     * 返回下一步节点的节点实例ID
     *
     * @param options 节点提交选项（业务字段，不含可信归属）
     * @param context 可信执行上下文，topUnit/operator 等由此派生，不可被 options 覆盖
     * @return 节点实例编号列表
     */
    List<String> submitOpt(SubmitOptOptions options, WorkflowExecutionContext context);

    /**
     * 强制流转到下一结点，这个好像不好搞，主要是无法获得业务数据，只能提交没有分支的节点
     * 目前只能提交直接向下流转的节点，暂不支持分支节点，也不支持下一个节点是汇聚类型的流转,机构自动继承上个节点的机构 强行流转无法自动运行
     * 机构和权限表达式，所以新的节点可能没有人能够对其进行操作，必需要配合任务管理来指定到具体的人
     * @param nodeInstId 当前节点实例编号
     * @param managerUser 管理人员代码
     * @return 节点实例ID
     */
    String forceCommit(String nodeInstId, UserInfo managerUser);

    /**
     * 流程拉回到首节点
     * @param flowInstId 流程实例id
     * @param managerUser 管理人员代码
     * @param force           是否强制，否的话 需要判断流程最后提交人是否是自己
     */
    NodeInstance reStartFlow(String flowInstId, UserInfo managerUser, Boolean force);

    /**
     * 从这个节点重新运行该流程，包括已经结束的流程
     *
     * @param nodeInstId     节点实例id
     * @param closeNodeType  A ： auto自动，就是现在这个， N ： none 一个也不关闭，相当于新建一个， O ：others 关闭所有其他的节点
     * @param managerUser 管理人员代码
     * @return 新的节点实例
     */
    NodeInstance resetFlowToThisNode(String nodeInstId, String closeNodeType, UserInfo managerUser);

    //--------------------查看流转信息-----------------------------------

    /**
     * 预判下一步节点的节点编号
     *
     * @param options 节点操作参数
     * @return 节点信息列表
     */
    Set<NodeInfo> viewNextNode(SubmitOptOptions options);

    /**
     * 查看下一节点可以操作的人员类表
     *
     * @param nextNodeId 下一个节点编号
     * @param options
     * @return 用户代码
     */
    Set<String> viewNextNodeOperator(String nextNodeId, SubmitOptOptions options);

    //-------------------------预报警列表查看---------------------------------------

    /**
     * 自定义预警查询
     *
     * @param filterMap 过滤条件
     * @param pageDesc  分页信息
     * @return 预警列表
     */
    List<FlowWarning> listFlowWarning(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 查询某个流程的预警
     *
     * @param flowInstId 流程实例代码
     * @param pageDesc   分页信息
     * @return 预警列表
     */
    List<FlowWarning> listFlowWarningByInst(String flowInstId, PageDesc pageDesc);

    /**
     * 查询某个节点的预警
     *
     * @param nodeInstId 节点实例代码
     * @param pageDesc   分页信息
     * @return 预警列表
     */
    List<FlowWarning> listFlowWarningByNodeInst(String nodeInstId, PageDesc pageDesc);

    /**
     * 查询某一个类别的预警
     *
     * @param warningCode 预警类别
     * @param pageDesc    分页信息
     * @return 预警列表
     */
    List<FlowWarning> listFlowWarningByWarningCode(String warningCode, PageDesc pageDesc);


    //--------------------特殊操作和记录日志接口-----------------------------------

    /**
     * 根据业务id获取所有该业务下的流程
     *
     * @param optTag 业务标签
     * @return 流程实例列表
     */
    List<FlowInstance> listAllFlowInstByOptTag(String optTag);
    //--------------------更改流程业务相关数据接口-----------------------------------

    /**
     * 更改流程业务信息，flowOptName 用来显示业务办件名称，flowOptTag 给业务系统自己解释可以用于反向关联
     *
     * @param flowInstId  流程实例ID
     * @param flowOptName 这个名称用户 查找流程信息
     * @param flowOptTag  流程业务标签
     */
    void updateFlowInstModuleInfo(String flowInstId, String flowOptName, String flowOptTag);

    /**
     * 设置节点实例参数
     *
     * @param nodeInstId 节点实例id
     * @param nodeParam  节点实例参数
     */
    void updateNodeInstanceParam(String nodeInstId, String nodeParam);

    /**
     * 针对 抢先类别的 节点， 锁定任务，这个任务后续只能由 他来做
     *
     * @param nodeInstId 节点实例id
     * @param userCode   用户
     */
    void lockNodeTask(String nodeInstId, String userCode);
    //--------------------人工控制流程流转和任务分配------------------------------------

    /**
     * 回退操作-回退到上一个节点
     */
    String rollBackNode(String nodeInstId, UserInfo managerUser);

    /**
     * 检查后续的节点是否被操作过，包括更新和提交
     * 只有后续节点没有处理的才可以收回。true表示可以撤回，false表示不可以撤回，
     *
     * @param nodeInstId 流程节点实例id
     * @return 是否可以回收
     */
    boolean nodeCanBeReclaim(String nodeInstId);


    /**
     * 撤回（回收）当前节点，将后续的节点终止，重新生成当前节点
     *
     * @param nodeInstId 流程节点实例id
     * @param userCode   操作用户
     * @return 重新生成的新节点
     */
    NodeInstance reclaimNode(String nodeInstId, String userCode);

    /**
     * 加签,并指定到人
     * <p>
     * 用户手动创建一个节点实例，当前节点实例挂起，等这个新建的节点实例运行完提交时，当前节点实例继续运行.
     * 同一个节点可以创建多个前置节点，当所有的前置节点都执行提交后，现有的节点才被唤醒
     *
     * @param flowInstId    流程实例号
     * @param curNodeInstId 当前节点实例号
     * @param nodeCode      节点环节代码，这个节点在这个流程中必需唯一
     * @param createUser    当前创建用户
     * @param userCode      指定操作用户
     * @param unitCode      指定机构
     * @return 节点实例
     */
    NodeInstance createPrepNodeInst(String flowInstId, String curNodeInstId,
                                    String nodeCode, String createUser,
                                    String userCode, String unitCode);

    /**
     * 创建一个游离节点
     * 知会、关注
     * <p>
     * 用户手动创建一个节点实例，不影响当前节点实例的执行,当前节点实例Id也可以为空
     *
     * @param flowInstId    流程实例号
     * @param curNodeInstId 当前节点实例号
     * @param nodeCode      节点环节代码
     * @param createUser    当前创建用户
     * @param userCode      指定操作用户
     *                      //* @param unitCode      指定机构
     * @return 节点实例
     */
    NodeInstance createIsolatedNodeInst(String flowInstId, String curNodeInstId,
                                        String nodeCode, String createUser,
                                        String userCode, String unitCode);

    /**
     * 复制一个多实例节点，用于代替以前给一个节点分配多个操作人员
     * <p>
     *
     * @param flowInstId    流程实例号
     * @param multiNodeCode 需要复制的节点必须要指定nodeCode 并且需要在 多实例循环中
     * @param createUser    当前创建用户
     * @param userCode      指定操作用户
     * @param unitCode      指定机构
     * @return 节点实例
     */
    NodeInstance duplicateMultiNodeInst(String flowInstId, String multiNodeCode, String createUser,
                                        String userCode, String unitCode);

    /**
     * 更改流程的父节点，这个函数只是用来手动的将一个流程作为子流程挂到父流程的节点上，一般不会使用。
     *
     * @param flowInstId       子流程实例id
     * @param parentFlowInstId 父流程实例id
     * @param parentNodeInstId 父流程节点实例id
     */
    void updateFlowInstParentNode(String flowInstId, String parentFlowInstId,
                                  String parentNodeInstId);


    /**
     * 关闭本节点分支以外的其他分支的所有节点,特指和本节点平行的分支，就是同一个父类令牌的分支
     *
     * @param nodeInstId  当前活动节点
     * @param optUserCode 操作人员
     */
    void disableOtherBranchNodes(String nodeInstId, String optUserCode);

    //--------------------信息查看相关接口-----------------------------------

    /**
     * 根据流程编号获得流程实例
     *
     * @param flowInstId 工作流实例号
     * @return 流程实例信息
     */
    FlowInstance getFlowInstById(String flowInstId);


    /**
     * 根据节点实例号 获得节点实例
     *
     * @param flowInstId 流程实例id
     * @param nodeCode   节点代码
     * @return 节点信息列表
     */
    List<NodeInstance> listNodeInstanceByNodeCode(String flowInstId, String nodeCode);

    /**
     * 列举当前流程可以创建的所有节点
     *
     * @param flowInstId 流程实例代码
     * @return Map 节点代码， 节点名称
     */
    Map<String, String> listFlowNodeForCreate(String flowInstId);

    /**
     * 获取节点所在阶段信息
     *
     * @param nodeInstId 节点实例id
     * @return 阶段信息
     */
    FlowStage getFlowStageByNodeInstId(String nodeInstId);

    /**
     * 获取节点实例信息
     *
     * @param nodeInstId 节点实例id
     * @return 节点实例
     */
    NodeInstance getNodeInstById(String nodeInstId);

}
