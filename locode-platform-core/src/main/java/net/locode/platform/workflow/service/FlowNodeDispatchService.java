package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.po.NodeInstance;

/**
 * 流程节点调度服务：对运行中流程执行的管理类调度操作（原 FlowEngine 的调度方法归位）。
 *
 * <p>涵盖节点回退、收回、强制提交、重置/重跑、加签（前置节点）、游离节点、多实例复制、分支关闭。
 * 对应 bizopt 层 {@code FlowDispatchOperation}（rollbackNode / reclaimNode / resetNode / addPreNode）。
 * 这些方法与正常提交流转（{@link FlowExecutionService}）是两种使用场景：用户提交 vs 管理员调度。</p>
 */
public interface FlowNodeDispatchService {

    String rollBackNode(String nodeInstId, UserInfo managerUser);

    boolean nodeCanBeReclaim(String nodeInstId);

    NodeInstance reclaimNode(String nodeInstId, String userCode);

    String forceCommit(String nodeInstId, WorkflowExecutionContext context);

    NodeInstance reStartFlow(String flowInstId, UserInfo managerUser, Boolean force);

    NodeInstance resetFlowToThisNode(String nodeInstId, String closeNodeType, UserInfo managerUser);

    NodeInstance createPrepNodeInst(String flowInstId, String curNodeInstId,
                                    String nodeCode, String createUser,
                                    String userCode, String unitCode);

    NodeInstance createIsolatedNodeInst(String flowInstId, String curNodeInstId,
                                        String nodeCode, String createUser,
                                        String userCode, String unitCode);

    NodeInstance duplicateMultiNodeInst(String flowInstId, String multiNodeCode, String createUser,
                                        String userCode, String unitCode);

    void disableOtherBranchNodes(String nodeInstId, String optUserCode);
}
