package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.*;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.compiler.VariableTranslate;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowDefinitionPolicy;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.*;
import net.locode.platform.workflow.service.utils.*;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Triple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.function.Supplier;

/**
 * 工作流执行服务实现：流程/节点生命周期与流转执行核心。
 * 提交流转方法递归互调（submitOptInside ↔ submitToNextNode ↔ submitToNextOptNode），
 * 路由出口选择委托 {@link FlowRoutingService}，人员/机构解析委托 {@link FlowAssigneeResolver}。
 */
@Service
@Transactional
public class FlowExecutionServiceImpl implements FlowExecutionService {

    private static final Logger logger = LoggerFactory.getLogger(FlowExecutionServiceImpl.class);

    // 一次原生路由展开先物化全部实例，再自动审批；线程状态只在本次调用栈存活。
    private final ThreadLocal<ApprovalArrivalBatch> approvalArrivalBatch = new ThreadLocal<>();

    private static final class ApprovalArrivalBatch {
        private final List<ApprovalArrival> arrivals = new ArrayList<>();
        private Set<AutoApprovalStep> currentPath = Collections.emptySet();
    }

    private record AutoApprovalStep(String flowInstId, String nodeId, String userCode) { }

    private record ApprovalArrival(NodeInfo node, NodeInstance instance, FlowInstance flow,
                                   FlowInfo definition, FlowOptParamOptions options,
                                   FlowVariableTranslate variables, Runnable notifyArrival,
                                   Set<AutoApprovalStep> ancestors) { }

    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private ModuleInfoDao moduleInfoDao;
    @Autowired
    private FlowTransitionDao flowTransitionDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private FlowWarningDao flowWarningDao;
    @Autowired
    private NotificationCenter notificationCenter;
    @Autowired
    private FlowEventManager flowEventManager;
    @Autowired
    private WorkCalendarManager workCalendarManager;
    @Autowired
    private FlowVariableService flowVariableService;
    @Autowired
    private FlowTeamService flowTeamService;
    @Autowired
    private FlowOrganizeService flowOrganizeService;
    @Autowired
    private FlowScriptRuntime flowScriptRuntime;
    @Autowired
    private CallDdeApi callDdeApi;
    @Autowired
    private FlowRoutingService flowRoutingService;
    @Autowired
    private FlowAssigneeResolver flowAssigneeResolver;
    @Autowired
    private FlowApproveService flowApproveService;
    // 增强批 E-1：审批人存在性校验（F 加签人/L 列表人员写错 userCode 会链卡死）
    @Autowired(required = false)
    private UserInfoDao userInfoDao;
    @Autowired
    private FlowInstanceLifecycleService flowInstanceLifecycleService;
    // A2-5 toPrev 拒绝策略复用 resetFlowToThisNode；FlowNodeDispatchServiceImpl 反向注入
    // FlowExecutionService，@Lazy 打破循环依赖
    @Autowired @Lazy
    private FlowNodeDispatchService flowNodeDispatchService;
    @Autowired
    private MessageSource messageSource;

    /**
     * 路由树完整展开后再处理自动同意，避免 G/U 首人完成时兄弟尚未创建而提前收敛。
     * 自动流转产生的新到达项继续排入同一队列；通知只发给最终仍活动的待办。
     */
    private List<String> withApprovalArrivals(Supplier<List<String>> operation) {
        if (approvalArrivalBatch.get() != null) {
            return operation.get();
        }
        ApprovalArrivalBatch batch = new ApprovalArrivalBatch();
        approvalArrivalBatch.set(batch);
        try {
            List<String> result = new ArrayList<>(operation.get());
            for (int index = 0; index < batch.arrivals.size(); index++) {
                result.addAll(completeAutomaticApproval(batch.arrivals.get(index)));
            }
            for (ApprovalArrival arrival : batch.arrivals) {
                if (arrival.flow().checkIsInRunning() && arrival.instance().checkIsInRunning()) {
                    arrival.notifyArrival().run();
                }
            }
            return result;
        } finally {
            approvalArrivalBatch.remove();
        }
    }

    private void queueApprovalArrival(NodeInfo node, NodeInstance instance, FlowInstance flow,
                                      FlowInfo definition, FlowOptParamOptions options,
                                      FlowVariableTranslate variables, Runnable notification) {
        ApprovalArrivalBatch batch = approvalArrivalBatch.get();
        batch.arrivals.add(new ApprovalArrival(node, instance, flow, definition, options, variables,
                notification, Set.copyOf(batch.currentPath)));
    }

    private List<String> completeAutomaticApproval(ApprovalArrival arrival) {
        NodeInstance nodeInst = arrival.instance();
        FlowInstance flowInst = arrival.flow();
        ApproveRule rule = PageBindingSupport.parseApproveRule(arrival.node().getOptParam());
        if (rule == null || !rule.isDedup() || ApproveRule.MODE_LAYER.equals(rule.getMode())
                || !flowInst.checkIsInRunning() || !nodeInst.checkIsInRunning()
                || StringUtils.isBlank(nodeInst.getUserCode())) {
            return Collections.emptyList();
        }
        Set<String> approveNodeIds = collectApproveNodeIds(arrival.definition());
        lockAndRefreshApprovalFlow(flowInst);
        if (!flowInst.checkIsInRunning() || !nodeInst.checkIsInRunning()) {
            return Collections.emptyList();
        }
        FlowApproveService.AutoApproval automatic = flowApproveService.findAutoApproval(
                flowInst, nodeInst, rule, approveNodeIds);
        if (automatic == null) {
            return Collections.emptyList();
        }
        AutoApprovalStep step = new AutoApprovalStep(flowInst.getFlowInstId(), nodeInst.getNodeId(),
                nodeInst.getUserCode());
        if (arrival.ancestors().contains(step)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    getI18nMessage("workflow.approve.auto_cycle", arrival.options().getClientLocale(),
                            arrival.node().getNodeCode(), nodeInst.getUserCode()));
        }

        // 保留实际触发者和目标审批人；不伪造目标用户登录，不沿用前一轮的 nextApprover/意见。
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInst.getNodeInstId());
        options.copy(arrival.options());
        options.setLockOptUser(false);
        options.setWorkUserCode(null);
        options.setNodeOptTag(SubmitOptOptions.APPROVAL_RESULT_AGREE);
        options.setNodeOptDesc(automatic.sourceNodeInstId() == null
                ? getI18nMessage("workflow.approve.auto_creator", options.getClientLocale())
                : getI18nMessage("workflow.approve.auto_previous", options.getClientLocale(),
                        automatic.sourceNodeInstId()));
        Date now = DatetimeOpt.currentUtilDate();
        nodeInst.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        nodeInst.setNodeOptTag(options.getNodeOptTag());
        nodeInst.setNodeOptDesc(options.getNodeOptDesc());
        nodeInst.setLastUpdateTime(now);
        nodeInst.setLastUpdator(options.getUserCode());
        flowInst.setLastUpdateTime(now);
        flowInst.setLastUpdator(options.getUserCode());
        OperationLogCenter.log(FlowOptUtils.createActionLog(flowInst.getTopUnit(), options.getUserCode(),
                        nodeInst, options.getNodeOptDesc(), arrival.node())
                .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                .method("autoApprove").loginIp(options.getAuditLoginIp()).correlation(options.getCorrelationId()));

        FlowVariableTranslate variables = FlowOptUtils.createVariableTranslate(
                nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, options);
        variables.setFlowVarTrans(arrival.variables().getFlowVarTrans());
        ApproveVerdict verdict = flowApproveService.isSerialMode(rule)
                ? flowApproveService.judgeSerialApprove(flowInst, nodeInst, rule, options, variables)
                : flowApproveService.judgeApprove(flowInst, nodeInst, rule);
        ApprovalArrivalBatch batch = approvalArrivalBatch.get();
        Set<AutoApprovalStep> previousPath = batch.currentPath;
        Set<AutoApprovalStep> nextPath = new HashSet<>(arrival.ancestors());
        nextPath.add(step);
        batch.currentPath = nextPath;
        try {
            return applyApproveConvergence(options, nodeInst, flowInst, arrival.definition(),
                    arrival.node(), rule, verdict, variables.getFlowVarTrans(), variables);
        } finally {
            batch.currentPath = previousPath;
        }
    }

    /**
     * R-B 并发收口：状态条件更新返回 0 行（节点已被并发提交/关闭）时抛 IncorrectNodeState，
     * 与主提交路径同一语义；四个路径（临时插入/游离/审批收敛/主路径）统一走本守卫。
     * 报错时 FOR UPDATE 当前读重取节点最新状态——提交链路内存中的实例已被置为完成态，
     * 普通读又可能命中事务快照，都不能反映库里的真实状态。
     */
    private void requireUpdated(int updated, FlowOptParamOptions options, NodeInstance nodeInst, FlowInstance flowInst) {
        if (updated == 0) {
            String nodeState = nodeInstanceDao.getNodeStateForUpdate(nodeInst.getNodeInstId());
            String errorMsg = getI18nMessage("workflow.654.node_incorrect_state", options.getClientLocale(),
                    flowInst.getFlowInstId(), flowInst.getInstState(),
                    nodeInst.getNodeInstId(), nodeState == null ? "-" : nodeState);
            logger.error(errorMsg);
            throw new ObjectException(WorkflowException.IncorrectNodeState, errorMsg);
        }
    }

    @Override
    public void closeNodeInstanceInside(Collection<NodeInstance> sameNodes, Date currentTime,
                                        String userCode, String targetState) {
        for (NodeInstance ni : sameNodes) {
            if (NodeInstance.NODE_STATE_WAITE_SUBPROCESS.equals(ni.getNodeState())) { //  "W" 结束子流程
                // R-B 并发收口：W 态先条件关闭（仅一个并发事务命中），命中才触发子流程结束副作用，
                // 防两个汇聚并发关闭同一 W 节点导致子流程被结束两次
                int closed = nodeInstanceDao.closeNodeInstIfStateIn(ni,
                    Set.of(NodeInstance.NODE_STATE_WAITE_SUBPROCESS), targetState, currentTime, userCode);
                if (closed > 0) {
                    ni.setNodeState(targetState);
                    FlowInstance subFlowInst = flowInstanceDao.getObjectById(ni.getSubFlowInstId());
                    if (subFlowInst != null) {
                        FlowOptUtils.endInstance(subFlowInst, "F", userCode, flowInstanceDao);
                        flowInstanceDao.updateObject(subFlowInst);
                    }
                }
                continue;
            }
            ni.setNodeState(targetState);// 节点设置为目标状态（F 强制结束 / B 回退）
            ni.setLastUpdateTime(currentTime);
            ni.setLastUpdator(userCode);
            nodeInstanceDao.updateObject(ni);
        }
    }

    @Override
    public void endFlowInstance(FlowInstance flowInst, FlowInfo flowInfo, NodeInfo endNode,
                                 String transPath, FlowTransition trans,
                                 String preNodeInstId, String userCode, String unitCode,
                                 FlowVariableTranslate varTrans) {
        // R-B 并发收口：条件置 C（当前为运行/暂停态才生效），0 行表示另一并发分支已终结流程，
        // 跳过子流程级联与结束节点创建，防双写
        int ended = flowInstanceDao.updateInstStateIfIn(flowInst.getFlowInstId(),
            Set.of(FlowInstance.FLOW_STATE_NORMAL, FlowInstance.FLOW_STATE_PAUSE),
            FlowInstance.FLOW_STATE_COMPLETE, userCode);
        if (ended == 0) {
            return;
        }
        FlowOptUtils.endInstance(flowInst, FlowInstance.FLOW_STATE_COMPLETE, userCode, flowInstanceDao);
        NodeInstance endNodeInst =
                FlowOptUtils.createNodeInst(unitCode, userCode, flowInst,
                        null, flowInfo, endNode, trans, varTrans, workCalendarManager);
        endNodeInst.setNodeInstId(UuidOpt.getUuidAsString32());
        endNodeInst.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        Date updateTime = DatetimeOpt.currentUtilDate();
        endNodeInst.setUserCode(userCode);
        endNodeInst.setLastUpdateTime(updateTime);
        endNodeInst.setLastUpdator(userCode);
        endNodeInst.setPrevNodeInstId(preNodeInstId);
        if (trans != null) {
            if (StringUtils.isBlank(transPath)) {
                endNodeInst.setTransPath(trans.getTransId());
            } else {
                endNodeInst.setTransPath(transPath + "," + trans.getTransId());
            }
        } else {
            endNodeInst.setTransPath(transPath);
        }
        nodeInstanceDao.saveNewObject(endNodeInst);
    }

    private void saveValueAndRoleInOptions(String flowInstId, String runToken,
                                           FlowOptParamOptions options) {
        // 设置流程变量
        if (options.getVariables() != null && !options.getVariables().isEmpty()) {
            for (Map.Entry<String, Object> ent : options.getVariables().entrySet()) {
                flowVariableService.saveFlowNodeVariable(flowInstId, runToken, ent.getKey(), ent.getValue());
            }
        }
        // 设置全局流程变量
        if (options.getGlobalVariables() != null && !options.getGlobalVariables().isEmpty()) {
            for (Map.Entry<String, Object> ent : options.getGlobalVariables().entrySet()) {
                flowVariableService.saveFlowVariable(flowInstId, ent.getKey(), ent.getValue());
            }
        }
        // 设置办件角色
        if (options.getFlowRoleUsers() != null && !options.getFlowRoleUsers().isEmpty()) {
            for (Map.Entry<String, List<String>> ent : options.getFlowRoleUsers().entrySet()) {
                flowTeamService.assignFlowWorkTeam(flowInstId, ent.getKey(), runToken, ent.getValue());
            }
        }
        // 设置流程机构
        if (options.getFlowOrganizes() != null && !options.getFlowOrganizes().isEmpty()) {
            for (Map.Entry<String, List<String>> ent : options.getFlowOrganizes().entrySet()) {
                flowOrganizeService.assignFlowOrganize(flowInstId, ent.getKey(), ent.getValue());
            }
        }
    }

    @Override
    public FlowInstance createInstanceInside(CreateFlowOptions options,
                                              VariableTranslate varTrans) {

        // Shared with publish/disable/recycle: definition cannot change during a NEW instance transaction.
        flowInfoDao.lockFlowDraft(options.getFlowCode());
        Date createTime = new Date(System.currentTimeMillis());
        if (options.getFlowVersion() == null || options.getFlowVersion() < 1) {
            options.version(flowInfoDao.getLastVersion(options.getFlowCode()));
        }
        //获取流程信息
        FlowInfo wf = flowInfoDao.getFlowDefineWithReferencesById(options.getFlowCode(), options.getFlowVersion());
        if (wf == null || Boolean.TRUE.equals(wf.isDeleted())) {
            throw new ObjectException(WorkflowException.FlowDefineError,
                getI18nMessage("error.604.flow_not_found", options.getClientLocale(), options.getFlowCode()));
        }
        if (StringUtils.isBlank(options.getTopUnit())) {
            options.setTopUnit(wf.getTopUnit());
        } else if (!Strings.CS.equals(options.getTopUnit(), wf.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_tenant_mismatch"));
        }
        WorkflowDefinitionPolicy.assertStartable(wf);
        if (StringUtils.isNotBlank(options.getParentFlowInstId())) {
            FlowInstance parent = flowInstanceDao.getObjectById(options.getParentFlowInstId());
            WorkflowDefinitionPolicy.assertScope(wf, options.getTopUnit(),
                parent == null ? null : parent.getApplicationId());
        }
        //获取流程实例编号
        String flowInstId = StringUtils.isBlank(options.getFlowInstId()) ?
                UuidOpt.getUuidAsString32() : options.getFlowInstId();

        FlowInstance flowInst = FlowOptUtils.createFlowInst(varTrans, options.getTopUnit(),
                options.getUnitCode(), options.getUserCode(), wf, flowInstId, options.getTimeLimitStr(),
                workCalendarManager);
        if (options.getModuleId() != null) {
            flowInst.setModuleId(options.getModuleId());
        }
        flowInst.setCreateTime(createTime);
        flowInst.setFlowGroupId(options.getFlowGroupId());
        //节点实例编号不为空，为子流程，创建子流程时要给父节点的状态设置为 W：等待子流程返回
        String flowToken = "T";
        if (StringUtils.isNotBlank(options.getParentNodeInstId())) {
            flowInst.setPreNodeInstId(options.getParentNodeInstId());
            flowInst.setPreInstId(options.getParentFlowInstId());

            FlowInstance parentInst = flowInstanceDao.getObjectById(options.getParentFlowInstId());
            //如果没有指定 分组，使用父节点分组
            if (StringUtils.isBlank(options.getFlowGroupId())
                    && parentInst != null
                    && StringUtils.isNotBlank(parentInst.getFlowGroupId())) {
                // 子流程继承父流程的 流程实例组
                flowInst.setFlowGroupId(parentInst.getFlowGroupId());
            }
            flowInst.setIsSubInst(true);
            if(StringUtils.isNotBlank(options.getParentNodeToken())) {
                flowToken = options.getParentNodeToken();
            }
        }
        flowInst.setFlowOptName(options.getFlowOptName());
        flowInst.setFlowOptId(options.getFlowOptId());
        flowInst.setFlowOptTag(options.getFlowOptTag());

        flowInstanceDao.saveNewObject(flowInst);
        //----------- 创建 流程阶段实例
        saveValueAndRoleInOptions(flowInstId, flowToken, options);
        //生成首节点实例编号
        NodeInfo node = wf.getFirstNode();
        if (node == null) {
            throw new ObjectException(WorkflowException.FlowDefineError,
                    getI18nMessage("workflow.653.first_node_not_found", options.getClientLocale()));
        }
        FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                null, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, options);
        flowVarTrans.setFlowVarTrans(varTrans);

        List<String> nodeInsts = submitToNextNode(node, flowToken, flowInst, wf,
                null, null, null,
                options, flowVarTrans);

        if (options.isSkipFirstNode() && !NodeInfo.NODE_TYPE_ROUTE.equals(node.getNodeType()) && nodeInsts.size() == 1) {
            SubmitOptOptions submitOptOptions = SubmitOptOptions.create().nodeInst(nodeInsts.iterator().next());
            submitOptOptions.copy(options);
            nodeInsts = submitOptInside(submitOptOptions,
                    varTrans, false, false, options.isSkipFirstNode());
        }
        // 流程开始就结束
        if(!FlowInstance.FLOW_STATE_NORMAL.equals(flowInst.getInstState())) {
            flowInstanceDao.updateObject(flowInst);
        }
        OperationLogCenter.log(FlowOptUtils.createActionLog(options.getTopUnit(),
                        options.getUserCode(), flowInstId, "创建流程，首节点ID:" +
                                StringBaseOpt.castObjectToString(nodeInsts))
                .unit(options.getUnitCode()).application(flowInst.getApplicationId())
                .method("createFlow").loginIp(options.getAuditLoginIp())
                .correlation(options.getCorrelationId())
        );
        return flowInst;
    }

    @Override
    public List<String> submitOptInside(SubmitOptOptions options,
                                         VariableTranslate varTrans,
                                         boolean saveOptions, boolean saveLog, boolean isSkipNode) {

        //2012-04-16 重构提交事件，添加一个多实例节点类型，这个节点类型会根据不同的机构创建不同的节点
        //根据上级节点实例编号获取节点所在父流程实例信息
        NodeInstance nodeInst = nodeInstanceDao.getObjectWithReferences(options.getNodeInstId());
        FlowInstance flowInst = null;
        if (nodeInst != null) {
            flowInst = flowInstanceDao.getObjectWithReferences(nodeInst.getFlowInstId());
            if (flowInst == null) {
                String errorMsg = getI18nMessage("workflow.652.flow_inst_not_found", options.getClientLocale(),
                        nodeInst.getFlowInstId());
                logger.error(errorMsg);
                throw new ObjectException(WorkflowException.FlowInstNotFound, errorMsg);
            }
            nodeInst = flowInst.getNodeInstanceById(nodeInst.getNodeInstId());
        }
        if (flowInst== null || nodeInst == null) {
            String errorMsg = getI18nMessage("workflow.651.node_inst_not_found", options.getClientLocale(),
                    options.getNodeInstId());
            logger.error(errorMsg);
            throw new ObjectException(WorkflowException.NodeInstNotFound, errorMsg);
        }

        return submitOptInside(options, nodeInst, flowInst, varTrans,
                saveOptions,  saveLog,  isSkipNode);
    }

    @Override
    public List<String> submitOptInside(SubmitOptOptions options, NodeInstance nodeInst, FlowInstance flowInst,
                                         VariableTranslate varTrans, boolean saveOptions, boolean saveLog, boolean isSkipNode) {

        if (StringUtils.isBlank(options.getTopUnit())) {
            options.setTopUnit(flowInst.getTopUnit());
        } else if (!Strings.CS.equals(options.getTopUnit(), flowInst.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_tenant_mismatch"));
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());

        Set<String> approveNodeIds = collectApproveNodeIds(flowInfo);
        if (!approveNodeIds.isEmpty()) {
            // 包含审批的流程统一 flow→node 锁序；普通分支也必须先获锁再写节点。
            // 锁后当前读补齐其他事务新建的审批实例，不能只刷新请求初始快照中已知的主键。
            lockAndRefreshApprovalFlow(flowInst);
            NodeInstance current = nodeInstanceDao.getNodeInstanceForUpdate(nodeInst.getNodeInstId());
            if (current == null) {
                throw new ObjectException(WorkflowException.NodeInstNotFound,
                        getI18nMessage("workflow.651.node_inst_not_found", options.getClientLocale(),
                                options.getNodeInstId()));
            }
            nodeInst.copy(current);
            nodeInst.setNodeOptTag(current.getNodeOptTag());
            nodeInst.setNodeOptDesc(current.getNodeOptDesc());
            nodeInst.setGrantor(current.getGrantor());
        }

        /*if (FlowWarning.TIMER_STATUS_SUSPEND.equals(nodeInst.getTimerStatus())) {
            String errorMsg = getI18nMessage("workflow.655.node_is_paused", options.getClientLocale(),
                nodeInst.getFlowInstId(), options.getNodeInstId());
            logger.error(errorMsg);
            throw new ObjectException(WorkflowException.PauseTimerNode, errorMsg);
        }*/

        //校验节点状态 流程和节点状态都要为正常
        if (!flowInst.checkIsInRunning() || !nodeInst.checkIsInRunning()) {
            String errorMsg = getI18nMessage("workflow.654.node_incorrect_state", options.getClientLocale(),
                    nodeInst.getFlowInstId(), flowInst.getInstState(),
                    options.getNodeInstId(), nodeInst.getNodeState());
            logger.error(errorMsg);
            throw new ObjectException(WorkflowException.IncorrectNodeState, errorMsg);
        }

        String runAsUser = null;
        NodeInfo currNode = nodeInfoDao.getObjectById(nodeInst.getNodeId());
        if(currNode == null){
            throw new ObjectException(WorkflowException.FlowDefineError,
                I18nSupport.getMessage("workflow.653.node_def_not_found", nodeInst.getNodeId()));
        }
        if (isSkipNode) {
            runAsUser = options.getUserCode();
        } else {
            if (SysUserFilterEngine.ROLE_TYPE_GW.equalsIgnoreCase(currNode.getRoleType())) {
                //TODO 判断人员岗位吻合 记录当前人员
                nodeInst.setUserCode(options.getUserCode());
                runAsUser = options.getUserCode();
            } else if (NodeInfo.NODE_TYPE_OPT.equals(currNode.getNodeType())) {
                runAsUser = flowAssigneeResolver.checkTaskGrantor(nodeInst, options.getUserCode());
                if (runAsUser == null) {
                    String errorMsg = getI18nMessage("workflow.656.user_without_permission", options.getClientLocale(),
                            options.getUserCode(), options.getNodeInstId());
                    logger.error(errorMsg);
                    throw new ObjectException(WorkflowException.WithoutPermission, errorMsg);
                }
            }
        }

        ApproveRule approveRule = PageBindingSupport.parseApproveRule(currNode.getOptParam());
        if (approveRule != null) {
            // R5 审批提交约束（交叉检查 B5）：交互式提交（saveOptions 入口）必须携带
            // 审批结果枚举——空白票在 S（等效同意）与 W（等效弃权）间语义分叉；
            // F 自由链宽松语义：不带结论但指定 nextApprover = "同意并转审"（置 agree）。
            // 系统/内部路径（子流程自动提交 saveOptions=false、skipNode）豁免。
            if (saveOptions && !isSkipNode) {
                validateApproveSubmission(approveRule, nodeInst, options);
            }
        }

        if (saveOptions) {
            // 更新流程业务名称，长度必须大于1个字符
            if(StringUtils.isNotBlank(options.getFlowOptName())) {
                flowInst.setFlowOptName(options.getFlowOptName());
            }
            if(StringUtils.isNotBlank(options.getFlowOptTag())) {
                flowInst.setFlowOptTag(options.getFlowOptTag());
            }
            saveValueAndRoleInOptions(nodeInst.getFlowInstId(), nodeInst.getRunToken(), options);
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        nodeInst.setLastUpdateTime(updateTime);
        nodeInst.setLastUpdator(options.getUserCode());
        nodeInst.setNodeState(NodeInstance.NODE_STATE_COMPLETE);
        nodeInst.setNodeOptTag(options.getNodeOptTag());
        nodeInst.setNodeOptDesc(options.getNodeOptDesc());
        //创建节点提交日志 S:提交节点
        if (saveLog) {
            OperationLog wfActLog = FlowOptUtils.createActionLog(options.getTopUnit(),
                            options.getUserCode(), nodeInst,
                            NodeInfo.NODE_TYPE_OPT.equals(currNode.getNodeType())?
                                    "提交节点:" + currNode.getNodeName() :  "自动运行:" + currNode.getNodeName(),
                            currNode).loginIp(options.getAuditLoginIp())
                    .application(flowInst.getApplicationId()).method("submitNode")
                    .correlation(options.getCorrelationId());
            if(StringUtils.isBlank(wfActLog.getUnitCode())){
                wfActLog.unit(options.getUnitCode());
            }

            if (NodeInfo.NODE_TYPE_OPT.equals(currNode.getNodeType()) &&
                    !Strings.CS.equals(runAsUser, options.getUserCode())) {
                nodeInst.setGrantor(runAsUser);
                wfActLog.setNewValue(runAsUser + " 授予 " + options.getUserCode()
                        + ":" + currNode.getRoleType() + ":" + currNode.getRoleCode());
            }
            OperationLogCenter.log(wfActLog);
        }

        //这个后面是不是还有保存，
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(options.getUserCode());
        List<String> nextNodeInsts = new ArrayList<>();
        //判断是否为临时插入节点
        if (nodeInst.getRunToken().endsWith(NodeInstance.RUN_TOKEN_INSERT)) {
            //提交临时插入节点
            if (flowInst.checkNotCommitPreNodes(nodeInst.getPrevNodeInstId()) > 0) {
                NodeInstance preNodeInst =
                        flowInst.getNodeInstanceById(nodeInst.getPrevNodeInstId());
                preNodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
                nextNodeInsts.add(nodeInst.getPrevNodeInstId());
                nodeInstanceDao.updateNodeInstWithStateCheck(preNodeInst);
            }
            // R-B：临时插入节点路径复用状态条件更新（与主路径一致防并发双流转）
            requireUpdated(nodeInstanceDao.updateNodeInstWithStateCheck(nodeInst), options, nodeInst, flowInst);
            flowInstanceDao.updateObject(flowInst);
            return nextNodeInsts;
        }

        // A2-3 审批收敛钩子：节点带 approve 规则时判定组收敛，收敛后一次性接管出口
        // （未定不流转；通过/否决关兄弟+写结论变量+按策略流转——§4.3 收敛执行点）
        if (approveRule != null) {
            ApproveVerdict verdict;
            // L9：串行判定构造的求值上下文传给收敛阶段复用（PENDING 重开分支不再重建）
            FlowVariableTranslate serialVarTrans = null;
            if (flowApproveService.isSerialMode(approveRule)) {
                // A3-4 L/F 串行：判定需解析下一审批人（L 取 param 列表变量 / F 取提交参数）
                serialVarTrans = FlowOptUtils.createVariableTranslate(
                        nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                        flowOrganizeService, flowTeamService, options);
                serialVarTrans.setFlowVarTrans(varTrans);
                verdict = flowApproveService.judgeSerialApprove(flowInst, nodeInst, approveRule, options,
                        serialVarTrans);
            } else {
                verdict = flowApproveService.judgeApprove(flowInst, nodeInst, approveRule);
            }
            if (verdict != null) {
                return applyApproveConvergence(options, nodeInst, flowInst, flowInfo,
                        currNode, approveRule, verdict, varTrans, serialVarTrans);
            }
        }

        FlowTransition nodeTran = flowRoutingService.selectOptNodeTransition(currNode, options);
        if (nodeTran == null) {
            // 临时节点 和 游离节点都可以不管
            if (nodeInst.getRunToken().contains(NodeInstance.RUN_TOKEN_ISOLATED)) {
                //将节点的状态设置为已完成（R-B：游离节点路径同样走状态条件更新）
                requireUpdated(nodeInstanceDao.updateNodeInstWithStateCheck(nodeInst), options, nodeInst, flowInst);
                flowInstanceDao.updateObject(flowInst);
                return nextNodeInsts;
            } else {
                String errorMsg = getI18nMessage("workflow.658.next_node_not_found", options.getClientLocale(),
                        nodeInst.getFlowInstId(), options.getNodeInstId(), "--");
                logger.error(errorMsg);
                throw new ObjectException(WorkflowException.NextNodeNotFound, errorMsg);
            }
        }
        nodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        requireUpdated(nodeInstanceDao.updateNodeInstWithStateCheck(nodeInst), options, nodeInst, flowInst);
        FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, options);
        flowVarTrans.setFlowVarTrans(varTrans);
        String nextNodeId = nodeTran.getEndNodeId();
        nextNodeInsts = submitToNextNode(
                nodeInfoDao.getObjectById(nextNodeId), nodeInst.getRunToken(), flowInst, flowInfo,
                nodeInst, null, nodeTran, options,
                flowVarTrans);

        flowInstanceDao.updateObject(flowInst);
        return nextNodeInsts;
    }

    /**
     * 审批收敛执行编排（A2-3，§4.3 收敛执行点第 3-5 步）：判定已得出通过/否决/未定，
     * 本方法负责执行——未定抑制流转；收敛时关闭组内兄弟、写结论变量、按结果流转。
     * 调用前提：当前实例内存已置完成态并携带 nodeOptTag（尚未落库）。
     *
     * @param options      提交参数
     * @param nodeInst     刚提交的审批节点实例
     * @param flowInst     流程实例（节点实例集合已加载）
     * @param flowInfo     流程定义
     * @param currNode     审批节点定义
     * @param approveRule  审批规则
     * @param verdict      收敛判定结果
     * @param varTrans     外层变量翻译（业务上下文）
     * @param serialVarTrans 串行（L/F）判定阶段的求值上下文；并行模式为 null，
     *                      PENDING 重开分支复用避免重建（L9）
     * @return 后续节点实例 ID 列表（未定/否决为空列表）
     */
    private List<String> applyApproveConvergence(SubmitOptOptions options, NodeInstance nodeInst,
                                                 FlowInstance flowInst, FlowInfo flowInfo, NodeInfo currNode,
                                                 ApproveRule approveRule, ApproveVerdict verdict,
                                                 VariableTranslate varTrans,
                                                 FlowVariableTranslate serialVarTrans) {
        // 当前实例先行持久化（C 态 + 审批 tag），R-B 并发收口与主路径一致
        nodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        requireUpdated(nodeInstanceDao.updateNodeInstWithStateCheck(nodeInst), options, nodeInst, flowInst);
        if (verdict == ApproveVerdict.PENDING) {
            // 组未收敛：本实例正常完成但不触发流转——出口由组收敛一次性决定（主动收敛核心）
            if (flowApproveService.isSerialMode(approveRule)) {
                // A3-4 L/F 串行：agree 且有下一审批人 → 节点重开给下一人（本轮意见留在实例上）
                String nextApprover = flowApproveService.resolveNextApprover(flowInst, nodeInst,
                        approveRule, options, serialVarTrans);
                if (StringUtils.isNotBlank(nextApprover)) {
                    return withApprovalArrivals(() -> {
                        NodeInstance reopened = reopenApproveNode(flowInst, nodeInst, flowInfo, currNode,
                                approveRule, options, nextApprover);
                        queueApprovalArrival(currNode, reopened, flowInst, flowInfo, options,
                                serialVarTrans, () -> { });
                        return new ArrayList<>();
                    });
                }
            }
            flowInstanceDao.updateObject(flowInst);
            return new ArrayList<>();
        }
        // 收敛：关闭组内其余活动实例（未审被收敛 = 置 F 且自身无 tag，与同意完成天然可区分）
        closeGroupSiblings(flowInst, nodeInst, currNode, options.getUserCode());
        // 写结论变量须先于出口选线（通过线条件 _approveResult == 'agree' 求值依赖它）
        FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                nodeInst, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, options);
        flowVarTrans.setFlowVarTrans(varTrans);
        saveApproveConclusions(flowInst, nodeInst, currNode, verdict, flowVarTrans);
        sendApproveResultNotice(flowInst, nodeInst, currNode, verdict);
        if (verdict == ApproveVerdict.REJECT) {
            if (ApproveRule.REJECT_ROUTE.equals(approveRule.rejectStrategy())
                    && !ApproveRule.REJECT_TO_START.equals(options.getRejectAction())) {
                // A3-6 route：否决走出口分流（否决线/else 兜底线），流程继续运行不终止——
                // _approveResult=reject 已写，通过线条件不命中自动落否决侧
                FlowTransition rejectTran = flowRoutingService.selectApproveExitTransition(
                        flowInst, nodeInst, currNode, options, flowVarTrans);
                List<String> rejectNodeInsts = submitToNextNode(
                        nodeInfoDao.getObjectById(rejectTran.getEndNodeId()), nodeInst.getRunToken(),
                        flowInst, flowInfo, nodeInst, null, rejectTran, options, flowVarTrans);
                flowInstanceDao.updateObject(flowInst);
                return rejectNodeInsts;
            }
            applyRejectStrategy(approveRule, flowInst, nodeInst, options);
            return new ArrayList<>();
        }
        // 通过：条件选线出口流转（零字面量特判，选线由线上条件数据决定）
        FlowTransition nodeTran = flowRoutingService.selectApproveExitTransition(
                flowInst, nodeInst, currNode, options, flowVarTrans);
        List<String> nextNodeInsts = submitToNextNode(
                nodeInfoDao.getObjectById(nodeTran.getEndNodeId()), nodeInst.getRunToken(), flowInst, flowInfo,
                nodeInst, null, nodeTran, options, flowVarTrans);
        flowInstanceDao.updateObject(flowInst);
        return nextNodeInsts;
    }

    /**
     * 关闭审批组内其余活动实例（兄弟收敛）：同 nodeId + 同组令牌的非完成态实例置 F。
     * 复用 {@link #closeNodeInstanceInside} 骨干（复用不改）。
     * 增强批 E-2：noticeType=R 时给被收敛人发"无需审批"旁路通知（通知失败不影响流转）。
     */
    private void closeGroupSiblings(FlowInstance flowInst, NodeInstance nodeInst, NodeInfo currNode,
                                    String userCode) {
        String groupToken = NodeInstance.calcSuperToken(nodeInst.getRunToken());
        if (flowInst.getFlowNodeInstances() != null) {
            for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
                if (!ni.getNodeInstId().equals(nodeInst.getNodeInstId())
                        && ni.getNodeId() != null && ni.getNodeId().equals(nodeInst.getNodeId())
                        && NodeInstance.calcSuperToken(ni.getRunToken()).equals(groupToken)
                        && ni.checkIsNotCompleted()) {
                    // W 态（等待子流程）走既有条件关闭+子流程级联（复用不改）
                    if (NodeInstance.NODE_STATE_WAITE_SUBPROCESS.equals(ni.getNodeState())) {
                        closeNodeInstanceInside(Collections.singletonList(ni),
                                DatetimeOpt.currentUtilDate(), userCode, NodeInstance.NODE_STATE_FORCE);
                        continue;
                    }
                    // 条件关闭（先到先得口径）：兄弟若已被并发提交为完成态则跳过——
                    // 已落库的审批结果不覆盖、不回滚（B3 交叉检查修复）
                    Date now = DatetimeOpt.currentUtilDate();
                    int closed = nodeInstanceDao.closeNodeInstIfStateIn(ni,
                            Set.of("N", "T", "S", "P"), NodeInstance.NODE_STATE_FORCE, now, userCode);
                    if (closed > 0) {
                        ni.setNodeState(NodeInstance.NODE_STATE_FORCE);
                        ni.setLastUpdateTime(now);
                        ni.setLastUpdator(userCode);
                        sendApproveCancelNotice(flowInst, ni, currNode);
                    } else {
                        logger.warn("审批组兄弟实例关闭未命中（并发已提交/已关闭），保留其落库状态：{}",
                                ni.getNodeInstId());
                    }
                }
            }
        }
    }

    /**
     * 被收敛待办的"无需审批"通知（增强批 E-2）：noticeType=R 的审批环节收敛时，
     * 告知被取消待办的审批人环节已由他人处理——与结果通知同通道（NotificationCenter
     * 逐人 sendMessage），旁路能力失败不影响流转，不落 FlowWarning（非预警）。
     */
    private void sendApproveCancelNotice(FlowInstance flowInst, NodeInstance closedInst, NodeInfo currNode) {
        if (currNode == null || !NodeInfo.NODE_NOTICE_TYPE_RESULT.equals(currNode.getNoticeType())) {
            return;
        }
        if (StringUtils.isBlank(closedInst.getUserCode())) {
            return;
        }
        try {
            NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit())
                    .subject("待办取消通知")
                    .content("业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ") 的"
                            + currNode.getNodeName() + " 环节已由其他审批人处理，您无需再审批。")
                    .module("workflow").method("warning").tag(closedInst.getNodeInstId());
            notificationCenter.sendMessage("system", closedInst.getUserCode(), noticeMessage);
        } catch (Exception e) {
            logger.warn("被收敛待办通知发送失败（不影响流转）：{}", closedInst.getNodeInstId(), e);
        }
    }

    /** 含审批流程先锁流程，再刷新完整原生节点视图，保证审批与原生汇聚都使用当前状态。 */
    private void lockAndRefreshApprovalFlow(FlowInstance flowInst) {
        flowInst.setInstState(flowInstanceDao.lockFlowInstanceForUpdate(flowInst.getFlowInstId()));
        refreshFlowInstances(flowInst, nodeInstanceDao.listFlowNodeInstsForUpdate(flowInst.getFlowInstId()));
    }

    private void refreshFlowInstances(FlowInstance flowInst, List<NodeInstance> freshList) {
        for (NodeInstance fresh : freshList) {
            NodeInstance local = flowInst.getNodeInstanceById(fresh.getNodeInstId());
            if (local == null) {
                flowInst.addNodeInstance(fresh);
                continue;
            }
            local.copy(fresh);
            local.setNodeOptTag(fresh.getNodeOptTag());
            local.setNodeOptDesc(fresh.getNodeOptDesc());
            local.setGrantor(fresh.getGrantor());
        }
    }

    /**
     * 收集流程定义中带 approve 规则的节点定义 ID 集合（R4）：同人自动沿用的
     * 已审集合只统计审批节点——非审批节点的 nodeOptTag 是自由用法，
     * "agree" 字样不得触发自动通过（交叉检查 B4 修复）。
     */
    private Set<String> collectApproveNodeIds(FlowInfo flowInfo) {
        Set<String> approveNodeIds = new HashSet<>();
        if (flowInfo != null && flowInfo.getNodeList() != null) {
            for (NodeInfo def : flowInfo.getNodeList()) {
                if (def.getOptParam() != null
                        && PageBindingSupport.parseApproveRule(def.getOptParam()) != null) {
                    approveNodeIds.add(def.getNodeId());
                }
            }
        }
        return approveNodeIds;
    }

    /**
     * 审批提交约束校验（R5，交叉检查 B5/E2）：审批节点的交互式提交必须携带
     * 审批结果枚举（agree/agree2/reject）；F 自由链不带结论但指定 nextApprover
     * 视为"同意并转审"（置 agree）；approve.allowBlankSubmit=true 放行无结论提交；
     * approve.opinionRequired=true 时 reject 必须携带审批意见。
     * 人工提交保留本次意见；自动同意在节点到达时执行，不经过此入口。
     */
    private void validateApproveSubmission(ApproveRule approveRule, NodeInstance nodeInst, SubmitOptOptions options) {
        String tag = StringUtils.trimToNull(options.getNodeOptTag());
        if (tag == null) {
            if (ApproveRule.MODE_FREE_CHAIN.equals(approveRule.getMode())
                    && StringUtils.isNotBlank(options.getNextApprover())) {
                options.setNodeOptTag(SubmitOptOptions.APPROVAL_RESULT_AGREE);
            }
            else if (!approveRule.isAllowBlankSubmit()) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        getI18nMessage("workflow.667.approval_result_required", options.getClientLocale(),
                                nodeInst.getFlowInstId(), nodeInst.getNodeInstId()));
            }
        }
        tag = StringUtils.trimToNull(options.getNodeOptTag());
        if (tag != null) {
            // 审批节点 tag 字典收口：非审批结果枚举的自定义 tag 不许上审批节点
            if (!SubmitOptOptions.APPROVAL_RESULT_AGREE.equals(tag)
                    && !SubmitOptOptions.APPROVAL_RESULT_AGREE2.equals(tag)
                    && !SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(tag)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        getI18nMessage("workflow.616.approval_result_invalid", options.getClientLocale(), tag));
            }
            // 增强批 E-1：F 加签人存在性校验——写错 userCode 链会重开到不存在的人而卡死
            if (ApproveRule.MODE_FREE_CHAIN.equals(approveRule.getMode())
                    && !SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(tag)) {
                String nextApprover = StringUtils.trimToNull(options.getNextApprover());
                options.setNextApprover(nextApprover);
                if (nextApprover != null && nextApprover.equals(nodeInst.getUserCode())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            getI18nMessage("workflow.670.adjacent_approver", options.getClientLocale(),
                                    nextApprover));
                }
                requireApproverExists(nextApprover, nodeInst);
            }
            if (SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(tag)
                    && approveRule.isOpinionRequired()
                    && StringUtils.isBlank(options.getNodeOptDesc())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        getI18nMessage("workflow.668.approval_opinion_required", options.getClientLocale(),
                                nodeInst.getFlowInstId(), nodeInst.getNodeInstId()));
            }
        }
    }

    /**
     * 审批人存在性校验（增强批 E-1）：userCode 必须存在于用户库——F 加签人 /
     * L 列表人员写错会让待办重开到不存在的人而环节卡死。userInfoDao 缺省
     * （极简上下文）时降级跳过并告警。
     */
    private void requireApproverExists(String userCode, NodeInstance nodeInst) {
        if (StringUtils.isBlank(userCode)) {
            return;
        }
        if (userInfoDao == null) {
            logger.warn("userInfoDao 不可用，跳过审批人存在性校验：{}", userCode);
            return;
        }
        if (userInfoDao.getUserByCode(userCode) == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    getI18nMessage("workflow.669.approver_not_found", null,
                            userCode, nodeInst.getFlowInstId(), nodeInst.getNodeInstId()));
        }
    }

    /**
     * 写审批结论变量（A2-4，§4.3a）。M1 白盒审查修复后的口径：
     * <b>裸名 _approveResult 只写本次求值上下文（innerVariable，内存、仅收敛钩子内
     * 出口线求值可用），不落库</b>——组令牌层在深度 1 是全局层 "T"，并行分支的 L/F 组
     * 与主干串行多审批节点共享同一层，后收敛组会覆盖先收敛组的裸名。落库持久化只写
     * 全局层副本 _approveResult_&lt;nodeCode&gt; / _approveOpinions_&lt;nodeCode&gt;
     * （按环节节点代码命名、并行同名天然防互踩）——跨环节/跨分支/异步（DDE 回调、
     * 通知模板、文书生成）消费一律用该显式形式。
     * <p>复审整改（2026-08-31）：裸名 _approveOpinions 是 M1 后的死变量——钩子内唯一
     * 求值场景是布尔出口条件（列表无意义），钩子外不落库不可见；删除裸名注册，
     * 意见列表落 _approveOpinions_&lt;nodeCode&gt; 兑现 §4.3a 的文书生成承诺。</p>
     */
    private void saveApproveConclusions(FlowInstance flowInst, NodeInstance nodeInst, NodeInfo currNode,
                                        ApproveVerdict verdict, FlowVariableTranslate flowVarTrans) {
        String result = verdict == ApproveVerdict.PASS
                ? SubmitOptOptions.APPROVAL_RESULT_AGREE : SubmitOptOptions.APPROVAL_RESULT_REJECT;
        // 意见列表：仅已提交且有意见的项（{userCode, opinion, result}）
        List<Map<String, Object>> opinions = new ArrayList<>();
        for (Map<String, Object> approval : flowApproveService.collectApprovals(flowInst, nodeInst)) {
            if (approval.get("opinion") != null) {
                Map<String, Object> item = new HashMap<>(8);
                item.put("userCode", approval.get("userCode"));
                item.put("opinion", approval.get("opinion"));
                item.put("result", approval.get("result"));
                opinions.add(item);
            }
        }
        String opinionsJson = JSON.toJSONString(opinions);
        // 组令牌：G 组/串行轮次取上层令牌；串行首实例（token 无层级）取自身——L/F 全轮次同组
        String groupToken = ApproveSupport.serialGroupToken(nodeInst);
        if (StringUtils.isNotBlank(currNode.getNodeCode())) {
            flowVariableService.saveFlowVariable(flowInst.getFlowInstId(),
                    "_approveResult_" + currNode.getNodeCode(), result);
            // 意见列表全局层副本（复审整改）：供文书生成 DDE/通知模板异步消费
            flowVariableService.saveFlowVariable(flowInst.getFlowInstId(),
                    "_approveOpinions_" + currNode.getNodeCode(), opinionsJson);
            // 增强批 E-4：nodeCode 形式同步注册到本次求值上下文——出口线条件与
            // 下游消费统一用 _approveResult_<nodeCode> 一种写法（持久化副本走
            // findFlowVariable 构造期缓存，钩子内即时求值需 innerVariable 通道）
            flowVarTrans.setInnerVariable("_approveResult_" + currNode.getNodeCode(), groupToken, result);
        }
        flowVarTrans.setInnerVariable("_approveResult", groupToken, result);
    }

    /**
     * 审批结果通知（A5-1，§4.7）：noticeType=R 的审批环节通过/否决收敛时，
     * 通知发起人与已审批人。与超时预警（FlowTimedTaskImpl.doNodeAlertWarning）
     * 通道保持一致：NotificationCenter 逐人 sendMessage + NoticeMessage
     * （module=workflow/method=warning/tag=nodeInstId）。通知为旁路能力：失败不影响流转。
     * <p>复审整改（2026-08-31）：结果通知不落 FlowWarning——预警表语义是时限预警
     * 记录，审批结果通知不是预警且无消费方（通知有 NotificationCenter 消息记录，
     * 审计按阶段5 归业务操作流水表）；催办的 W 落表保留（dailyLimit 配额依赖它）。</p>
     */
    private void sendApproveResultNotice(FlowInstance flowInst, NodeInstance nodeInst,
                                         NodeInfo currNode, ApproveVerdict verdict) {
        if (!NodeInfo.NODE_NOTICE_TYPE_RESULT.equals(currNode.getNoticeType())) {
            return;
        }
        LinkedHashSet<String> receivers = new LinkedHashSet<>();
        if (StringUtils.isNotBlank(flowInst.getUserCode())) {
            receivers.add(flowInst.getUserCode());
        }
        for (Map<String, Object> approval : flowApproveService.collectApprovals(flowInst, nodeInst)) {
            Object approvalUser = approval.get("userCode");
            if (approvalUser != null && StringUtils.isNotBlank(String.valueOf(approvalUser))) {
                receivers.add(String.valueOf(approvalUser));
            }
        }
        if (receivers.isEmpty()) {
            logger.error("审批结果通知找不到接收人：" + JSON.toJSONString(nodeInst));
            return;
        }
        boolean pass = verdict == ApproveVerdict.PASS;
        String message = "业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ") 的" +
                currNode.getNodeName() + "(" + nodeInst.getNodeInstId() + ") 环节审批" +
                (pass ? "通过" : "被否决") + "。";
        for (String receiver : receivers) {
            NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit())
                    .subject(pass ? "审批通过通知" : "审批否决通知")
                    .content(message)
                    .module("workflow").method("warning").tag(nodeInst.getNodeInstId());
            notificationCenter.sendMessage("system", receiver, noticeMessage);
        }
    }

    /**
     * L/F 串行审批节点重开（A3-4，§4.4 第 3 步）：复用 resetFlowToThisNode 的
     * "复制旧实例属性 + 新建 NORMAL 实例"模式——同节点定义、token 递增记轮次
     * （组令牌.轮次号）、锁定下一审批人为静态办理人、cu_&lt;nodeCode&gt; 记轮次人员；
     * 每轮意见保留在各轮实例上（_approvals 聚合全轮次）。
     * maxChainLength 超限抛 ApproveChainExceed（防误操作循环加签，缺省不限）。
     */
    private NodeInstance reopenApproveNode(FlowInstance flowInst, NodeInstance nodeInst, FlowInfo flowInfo,
                                           NodeInfo currNode, ApproveRule rule, SubmitOptOptions options,
                                           String nextApprover) {
        String baseToken = ApproveSupport.serialGroupToken(nodeInst);
        List<NodeInstance> group = ApproveSupport.collectGroup(flowInst, nodeInst);
        // 令牌轮次号取组内最大轮次+1（token 全组唯一——回退重到后旧轮次实例仍在组内）；
        // 链长上限按当前 epoch 轮次计（R2：回退重启的新链重新计长）
        int nextRound = ApproveSupport.maxSerialRound(group) + 1;
        int epochChainLength = ApproveSupport.countEpochRounds(group, nodeInst) + 1;
        if (rule.getMaxChainLength() != null && epochChainLength > rule.getMaxChainLength()) {
            throw new ObjectException(WorkflowException.ApproveChainExceed,
                    getI18nMessage("workflow.665.approve_chain_exceed", options.getClientLocale(),
                            rule.getMaxChainLength(), flowInst.getFlowInstId(), nodeInst.getNodeInstId()));
        }
        // 增强批 E-1：重开目标人存在性校验（L 列表成员/F 加签人写错即拒，防链卡死）
        requireApproverExists(nextApprover, nodeInst);
        Date now = DatetimeOpt.currentUtilDate();
        NodeInstance nextNodeInst = flowInst.newNodeInstance();
        nextNodeInst.copyNotNullProperty(nodeInst);
        // 22 位与 FlowNodeDispatchServiceImpl.resetFlowToThisNode 同口径（L10：避免同语义两套 ID 长度）
        nextNodeInst.setNodeInstId(UuidOpt.getUuidAsString22());
        nextNodeInst.setRunToken(baseToken + "." + nextRound);
        nextNodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        // 上一轮的审批结果/意见留在旧实例上，新实例清零
        nextNodeInst.setNodeOptTag(null);
        nextNodeInst.setNodeOptDesc(null);
        nextNodeInst.setGrantor(null);
        nextNodeInst.setUserCode(nextApprover);
        nextNodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        nextNodeInst.setLastUpdator(options.getUserCode());
        nextNodeInst.setLastUpdateTime(now);
        nextNodeInst.setCreateTime(now);
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(
                nextNodeInst, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, CreateFlowOptions.create());
        FlowOptUtils.calcNodeInstTimeLimit(nextNodeInst, currNode.getTimeLimit(),
                flowInst, null, flowInfo, currNode, varTrans, workCalendarManager);
        // 轮次人员持久变量（与 G 展开同格式）
        flowVariableService.saveFlowNodeVariable(flowInst.getFlowInstId(), nextNodeInst.getRunToken(),
                "cu_" + GeneralAlgorithm.nvl(currNode.getNodeCode(), "user"), nextApprover);
        flowInst.addNodeInstance(nextNodeInst);
        flowInstanceDao.updateObject(flowInst);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        OperationLog actLog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                        options.getUserCode(), nextNodeInst,
                        "审批重开(第" + epochChainLength + "轮)：" + nextApprover, currNode)
                .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                .method("submitNode");
        OperationLogCenter.log(actLog);
        return nextNodeInst;
    }

    /**
     * 执行拒绝策略（A2-5；A3-6 补齐 toStart，route 在收敛编排内分流）：
     * end 终止流程置 F（复用 stopInstance 联动关节点）；toPrev 回上一环节、
     * toStart 驳回发起人环节（均复用 resetFlowToThisNode 的"复制旧实例 +
     * 新建 NORMAL 实例"语义，closeNodeType=O 全量收口后重开）。首环节不可重置
     * （开始/结束型保护）时按最早业务环节兜底，均失败安全终止。
     * A4-1：提交参数 rejectAction=toStart 覆盖节点配置策略（办理人显式
     * "驳回到发起人"动作，无需节点预配 reject=toStart；仅此一个覆盖值）。
     */
    private void applyRejectStrategy(ApproveRule approveRule, FlowInstance flowInst, NodeInstance nodeInst,
                                     SubmitOptOptions options) {
        UserInfo operator = new UserInfo();
        operator.setUserCode(options.getUserCode());
        String strategy = ApproveRule.REJECT_TO_START.equals(options.getRejectAction())
                ? ApproveRule.REJECT_TO_START : approveRule.rejectStrategy();
        if (ApproveRule.REJECT_TO_PREV.equals(strategy)
                && StringUtils.isNotBlank(nodeInst.getPrevNodeInstId())) {
            flowNodeDispatchService.resetFlowToThisNode(nodeInst.getPrevNodeInstId(), "O", operator);
            return;
        }
        if (ApproveRule.REJECT_TO_START.equals(strategy)) {
            // A3-6 toStart：驳回发起人环节——重置回首节点实例；不可重置时找最早的业务环节
            NodeInstance firstNodeInst = flowInst.fetchFirstNodeInstance();
            if (firstNodeInst != null && flowNodeDispatchService.resetFlowToThisNode(
                    firstNodeInst.getNodeInstId(), "O", operator) != null) {
                return;
            }
            NodeInstance earliestOpt = null;
            if (flowInst.getFlowNodeInstances() != null) {
                for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
                    NodeInfo def = nodeInfoDao.getObjectById(ni.getNodeId());
                    if (def == null || !NodeInfo.NODE_TYPE_OPT.equals(def.getNodeType())) {
                        continue;
                    }
                    if (earliestOpt == null || (ni.getCreateTime() != null
                            && (earliestOpt.getCreateTime() == null
                            || ni.getCreateTime().before(earliestOpt.getCreateTime())))) {
                        earliestOpt = ni;
                    }
                }
            }
            if (earliestOpt != null && flowNodeDispatchService.resetFlowToThisNode(
                    earliestOpt.getNodeInstId(), "O", operator) != null) {
                return;
            }
        }
        flowInstanceLifecycleService.stopInstance(flowInst.getFlowInstId(), operator,
                "审批否决：" + nodeInst.getNodeInstId());
    }

    @Override
    public List<String> submitToNextNode(NodeInfo nextNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
                                          NodeInstance preNodeInst, String transPath, FlowTransition nodeTran,
                                          FlowOptParamOptions options,
                                          FlowVariableTranslate varTrans) {
        return withApprovalArrivals(() -> submitToNextNodeInside(nextNode, nodeToken, flowInst, flowInfo,
                preNodeInst, transPath, nodeTran, options, varTrans));
    }

    private List<String> submitToNextNodeInside(NodeInfo nextNode, String nodeToken, FlowInstance flowInst,
                                              FlowInfo flowInfo, NodeInstance preNodeInst, String transPath,
                                              FlowTransition nodeTran, FlowOptParamOptions options,
                                              FlowVariableTranslate varTrans) {
        //每次重置当前节点实例
        varTrans.setNodeInst(preNodeInst);
        // A:开始 B:首节点(首节点不能是路由节点，如果是路由节点请设置为 哑元，跳转到后一个节点； B 的处理换个C一样)
        // C:业务节点  F结束  R: 路由节点
        if (NodeInfo.NODE_TYPE_ROUTE.equals(nextNode.getNodeType())) { // 后续节点为路由节点
            return submitToNextRouterNode(
                    nextNode, nodeToken, flowInst, flowInfo,
                    preNodeInst, transPath, nodeTran, options,
                    varTrans);
        } else if (NodeInfo.NODE_TYPE_END.equals(nextNode.getNodeType())) {
            //如果是最后一个节点，则要结束整个流程 调用 endInstance
            endFlowInstance(flowInst, flowInfo, nextNode, transPath,
                    nodeTran, preNodeInst.getNodeInstId(),
                    options.getUserCode(), options.getUnitCode(), varTrans);
            if (flowInst.getIsSubInst()) {
                SubmitOptOptions submitOptOptions = SubmitOptOptions.create().nodeInst(flowInst.getPreNodeInstId());
                submitOptOptions.copy(options);
                return submitOptInside(submitOptOptions, // 提交副流程，不能保存变量
                        varTrans.getFlowVarTrans(), false, true, false);
            }
            //返回一个不存在的id表示0流程结束
            return CollectionsOpt.createList("0");
        } else {
            return submitToNextOptNode(
                    nextNode, nodeToken, flowInst, flowInfo,
                    preNodeInst, transPath, nodeTran, options,
                    varTrans);
        }
    }

    @Override
    public List<String> submitToNextRouterNode(
            NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
            NodeInstance preNodeInst/*创建首节点时为null*/, String transPath, FlowTransition trans,
            FlowOptParamOptions options,
            FlowVariableTranslate flowVarTrans) {
        return withApprovalArrivals(() -> submitToNextRouterNodeInside(nextRouterNode, nodeToken, flowInst,
                flowInfo, preNodeInst, transPath, trans, options, flowVarTrans));
    }

    private List<String> submitToNextRouterNodeInside(
            NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
            NodeInstance preNodeInst, String transPath, FlowTransition trans,
            FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {

        String routerType = nextRouterNode.getOptType();
        StringBuilder preTransPath = new StringBuilder();
        if (trans != null) {
            preTransPath = new StringBuilder(StringUtils.isBlank(transPath) ?
                    trans.getTransId() : transPath + "," + trans.getTransId());
        }

        // D 分支 / H 并行
        if (NodeInfo.ROUTER_TYPE_PARALLEL.equals(routerType) || NodeInfo.ROUTER_TYPE_BRANCH.equals(routerType)) {
            return expandBranchOrParallelRouter(nextRouterNode, routerType, nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath, options, flowVarTrans);
        }
        // E 汇聚
        if (NodeInfo.ROUTER_TYPE_COLLECT.equals(routerType)) {
            return expandCollectRouter(nextRouterNode, nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath, trans, options, flowVarTrans);
        }
        // G 多实例
        if (NodeInfo.ROUTER_TYPE_MULTI_INST.equals(routerType)) {
            return expandMultiInstanceRouter(nextRouterNode, nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath, options, flowVarTrans);
        }
        // R 游离
        if (NodeInfo.ROUTER_TYPE_ISOLATED.equals(routerType)) {
            return expandIsolatedRouter(nextRouterNode, nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath, options, flowVarTrans);
        }
        return new ArrayList<>();
    }

    /**
     * D 分支 / H 并行路由展开：按流转条件命中情况向后流转。
     * 分支（D）只走第一条命中的流转线；并行（H）对全部命中流转线以子令牌（token.n）展开。
     * 无命中流转线时，游离分支静默返回，主干抛 NextNodeNotFound。
     */
    private List<String> expandBranchOrParallelRouter(NodeInfo nextRouterNode, String routerType,
            String nodeToken, FlowInstance flowInst, FlowInfo flowInfo, NodeInstance preNodeInst,
            StringBuilder preTransPath, FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {
        //提交游离分支上的叶子节点 将不会向后流转
        //获取下一批流转节点
        Set<FlowTransition> selTrans = flowRoutingService.selectTransitions(flowInst, preNodeInst,
                nodeToken, nextRouterNode, options, flowVarTrans);
        if (selTrans.isEmpty()) {
            // 这个表示游离节点如果没有后续节点直接返回
            if (nodeToken.startsWith(NodeInstance.RUN_TOKEN_ISOLATED)) {
                return new ArrayList<>();
            } else {
                String preNodeId = preNodeInst != null ?  preNodeInst.getNodeInstId() : "--";
                String errMessage = getI18nMessage("workflow.658.next_node_not_found" ,options.getClientLocale(),
                        flowInst.getFlowInstId(), preNodeId, nextRouterNode.getNodeId());
                logger.error(errMessage);
                throw new ObjectException(WorkflowException.NextNodeNotFound, errMessage);
            }
        }
        List<String> resNodes = new ArrayList<>();
        if (NodeInfo.ROUTER_TYPE_BRANCH.equals(routerType)) { // D:分支
            // 分支节点只执行第一个符合条件的，如果有多个符合条件的 按道理应该报异常
            // 这里为了最大可运行不报异常
            FlowTransition nodeTran = selTrans.iterator().next();
            resNodes = submitToNextNode(
                    nodeInfoDao.getObjectById(nodeTran.getEndNodeId()), nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath.toString(), nodeTran, options,
                    flowVarTrans);
        } else { // H:并行
            int nNo = 1; //子令牌序号
            for (FlowTransition tran : selTrans) {
                List<String> nNs = submitToNextNode(
                        nodeInfoDao.getObjectById(tran.getEndNodeId()), nodeToken + "." + nNo,
                        flowInst, flowInfo,
                        preNodeInst, preTransPath.toString(), tran, options,
                        flowVarTrans);
                resNodes.addAll(nNs);
                nNo++;
            }
        }
        return resNodes;
    }

    /**
     * E 汇聚路由展开：按汇聚策略判定是否越过汇聚节点；越过时强制关闭同父令牌的其余
     * 活动节点（含游离分支），再沿汇聚节点的出口流转线继续。
     */
    private List<String> expandCollectRouter(NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst,
            FlowInfo flowInfo, NodeInstance preNodeInst, StringBuilder preTransPath, FlowTransition trans,
            FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {
        String preRunToken = NodeInstance.calcSuperToken(nodeToken);
        // 所有未提交的需要等待的 子节点令牌
        Triple<Integer, Integer, Set<String>> allSubmitState = flowInst.calcSubmitSubNodeTokensByToken(preRunToken, preNodeInst);
        if (resolveCollectReady(nextRouterNode, allSubmitState)) {
            Set<NodeInstance> sameNodes = flowInst.findAllActiveSubNodeInstByToken(preRunToken);
            // 移除待提交节点 和 并行节点中的游离节点
            sameNodes.removeIf(
                    nodeInst -> preNodeInst.getNodeInstId().equals(nodeInst.getNodeInstId()) ||
                            nodeInst.getRunToken().indexOf(NodeInstance.RUN_TOKEN_ISOLATED, preRunToken.length()) > 0
            );
            if (!sameNodes.isEmpty()) {
                //结束这些节点
                Date currentTime = new Date(System.currentTimeMillis());
                closeNodeInstanceInside(sameNodes, currentTime, options.getUserCode(), NodeInstance.NODE_STATE_FORCE);
            }

            FlowTransition nodeTran = flowRoutingService.selectOptNodeTransition(nextRouterNode, options);
            if (nodeTran != null) { // == null 说明汇聚节点是最后一个节点，则结束（无法提交）
                for (FlowTransition f : flowInfo.getTransList()) {
                    if (nextRouterNode.getNodeId().equals(f.getEndNodeId()) && trans != null && !f.getTransId().equals(trans.getTransId())) {
                        preTransPath.append(",").append(f.getTransId());
                    }
                }
                return submitToNextNode(
                        nodeInfoDao.getObjectById(nodeTran.getEndNodeId()), preRunToken, flowInst, flowInfo,
                        preNodeInst, preTransPath.toString(), nodeTran, options,
                        flowVarTrans);
            }
        }
        return new ArrayList<>();
    }

    /**
     * 汇聚就绪判定：A 所有子节点都完成（未提交数为 0）视为就绪；其余策略（R 至少 X 完成 /
     * L 至多有 X 未完成 / V 完成比率达到 X）要求全部未提交流转线可忽略，
     * 再按 convergeParam（数值）与已提交/未提交计数比较。
     */
    private boolean resolveCollectReady(NodeInfo nextRouterNode, Triple<Integer, Integer, Set<String>> allSubmitState) {
        //汇聚节点，所有节点都已提交,或者只要当前节点
        boolean canSubmit = allSubmitState.getLeft() == 0;
        if (canSubmit || NodeInfo.ROUTER_COLLECT_TYPE_ALL_COMPLETED.equals(nextRouterNode.getConvergeType())) {
            return canSubmit;
        }
        // 除了要找到汇聚节点所有已经提交的子节点外 还要添加当前正在提交的节点（视正在提交中的节点为已办理节点）
        Set<String> submitNodeIds = allSubmitState.getRight();
        // 获取指向汇聚节点的流程线
        for (String nId : submitNodeIds) { // 检查所有未提交的节点 有没有 不能忽略的节点
            List<FlowTransition> transList = flowTransitionDao.getNodeInputTrans(nId);
            for (FlowTransition tran : transList) {
                if (tran.getCanIgnore() != null && !tran.getCanIgnore()) {
                    return false;
                }
            }
        }
        if (!StringRegularOpt.isNumber(nextRouterNode.getConvergeParam())) {
            return false;
        }
        String convergeType = nextRouterNode.getConvergeType();
        if (NodeInfo.ROUTER_COLLECT_TYPE_LEAST_COMPLETED.equals(convergeType)) {
            //计算已经提交的汇聚节点个数
            return allSubmitState.getMiddle() >= Integer.parseInt(nextRouterNode.getConvergeParam());
        }
        if (NodeInfo.ROUTER_COLLECT_TYPE_MOST_UNCOMPLETED.equals(convergeType)) {
            return allSubmitState.getLeft() <= Integer.parseInt(nextRouterNode.getConvergeParam());
        }
        if (NodeInfo.ROUTER_COLLECT_TYPE_RATE.equals(convergeType)) {
            return (double) allSubmitState.getMiddle() / (double) (allSubmitState.getMiddle() + allSubmitState.getLeft())
                    >= Double.parseDouble(nextRouterNode.getConvergeParam());
        }
        return false;
    }

    /**
     * G 多实例路由展开：D 按机构 / U 按人员（权限表达式）/ V 按流程变量
     * （A3-3，multiInstParam 指向值为人员列表的变量，有序展开）展开同构子节点
     * （子令牌 token.n），每个实例保存 cd_/cu_ 持久变量并设置 cursor 内部变量；
     * U/V 型同时锁定办理人。
     */
    private List<String> expandMultiInstanceRouter(NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst,
            FlowInfo flowInfo, NodeInstance preNodeInst, StringBuilder preTransPath,
            FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {
        FlowTransition nodeTran = flowRoutingService.selectOptNodeTransition(nextRouterNode, options);
        if (nodeTran == null) {
            throw new ObjectException(WorkflowException.NextNodeNotFound,
                    getI18nMessage("workflow.658.next_node_not_found_by_router",
                            options.getClientLocale(), nextRouterNode.getNodeId(),
                            nextRouterNode.getNodeCode()));
        }
        String nextNodeId = nodeTran.getEndNodeId();
        NodeInfo nextNode = nodeInfoDao.getObjectById(nextNodeId);
        if (nextNode == null) {
            throw new ObjectException(WorkflowException.NextNodeNotFound,
                    getI18nMessage("workflow.658.next_node_not_found_by_id",
                            options.getClientLocale(), nextNodeId));
        }

        LeftRightPair<Set<String>, Set<String>> unitAndUsers = flowAssigneeResolver.calcNodeUnitAndOperator(
                flowInst, preNodeInst, nodeToken, nextRouterNode, options, flowVarTrans);

        //D 机构， U  人员（权限表达式） V 变量
        if (NodeInfo.ROUTER_MULTI_TYPE_UNIT.equals(nextRouterNode.getMultiInstType())) {
            Set<String> nextNodeUnits = unitAndUsers.getLeft();
            if (nextNodeUnits == null || nextNodeUnits.isEmpty()) { //报错
                throw new ObjectException(WorkflowException.NoValueForMultiInst,
                        getI18nMessage("workflow.657.no_unit_for_multi_inst", options.getClientLocale(),
                                flowInst.getFlowInstId(),
                                preNodeInst != null ?  preNodeInst.getNodeInstId() : "--",
                                nextRouterNode.getNodeId()));
            }
            List<String> resNodes = new ArrayList<>();
            int nRn = 1;
            for (String uc : nextNodeUnits) {
                // 持久变量，供后续节点使用
                flowVariableService.saveFlowNodeVariable(flowInst.getFlowInstId(), nodeToken + "." + nRn,
                        "cd_" + GeneralAlgorithm.nvl(nextRouterNode.getNodeCode(), "unit"), uc);
                String runToken = preNodeInst == null ? "T" : preNodeInst.getRunToken();
                flowVarTrans.setInnerVariable("cursor", runToken, uc);
                resNodes.addAll(submitToNextNode(
                        nextNode, nodeToken + "." + nRn, flowInst, flowInfo,
                        preNodeInst, preTransPath.toString(), nodeTran, options,
                        flowVarTrans));
                nRn++;
            }
            return resNodes;
        }
        if (NodeInfo.ROUTER_MULTI_TYPE_USER.equals(nextRouterNode.getMultiInstType())) {
            Set<String> optUsers = unitAndUsers.getRight();
            if (optUsers == null || optUsers.isEmpty()) {
                throw new ObjectException(WorkflowException.NoValueForMultiInst,
                        getI18nMessage("workflow.657.no_user_for_multi_inst", options.getClientLocale(),
                                flowInst.getFlowInstId(),
                                preNodeInst != null ?  preNodeInst.getNodeInstId() : "--",
                                nextRouterNode.getNodeId()));
            }
            return expandUserMultiInstances(nextRouterNode, nextNode, nodeTran, optUsers, nodeToken, flowInst,
                    flowInfo, preNodeInst, preTransPath, options, flowVarTrans);
        }
        // V 变量型（A3-3）：multiInstParam 指向流程变量（值为人员列表），有序逐人展开——与 L 逐层的列表解析同机制
        if (NodeInfo.ROUTER_MULTI_TYPE_VALUE.equals(nextRouterNode.getMultiInstType())) {
            String varName = StringUtils.trimToNull(nextRouterNode.getMultiInstParam());
            List<String> optUsers = varName == null ? null
                    : StringBaseOpt.objectToStringList(flowVarTrans.getVarValue(varName));
            if (optUsers == null || optUsers.isEmpty()) {
                throw new ObjectException(WorkflowException.NoValueForMultiInst,
                        getI18nMessage("workflow.657.no_value_for_multi_inst_var", options.getClientLocale(),
                                varName, flowInst.getFlowInstId(), nextRouterNode.getNodeId()));
            }
            // LinkedHashSet 保持变量列表顺序（有序展开）
            return expandUserMultiInstances(nextRouterNode, nextNode, nodeTran,
                    new LinkedHashSet<>(optUsers), nodeToken, flowInst, flowInfo,
                    preNodeInst, preTransPath, options, flowVarTrans);
        }
        throw new ObjectException(WorkflowException.FlowDefineError,
                getI18nMessage("workflow.658.multi_inst_not_support", options.getClientLocale(),
                        flowInst.getFlowInstId(),
                        preNodeInst != null ?  preNodeInst.getNodeInstId() : "--",
                        nextRouterNode.getNodeId()));
    }

    /**
     * U/V 型逐人展开公共实现：每人一个子令牌（token.n）实例，保存 cu_ 持久变量、
     * 设置 cursor 内部变量并锁定办理人。
     */
    private List<String> expandUserMultiInstances(NodeInfo nextRouterNode, NodeInfo nextNode, FlowTransition nodeTran,
                                                  Collection<String> optUsers, String nodeToken, FlowInstance flowInst,
                                                  FlowInfo flowInfo, NodeInstance preNodeInst, StringBuilder preTransPath,
                                                  FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {
        List<String> resNodes = new ArrayList<>();
        int nRn = 1;
        String unitCode = options.getUnitCode();
        for (String uc : optUsers) {
            // 持久变量，供后续节点使用
            flowVariableService.saveFlowNodeVariable(flowInst.getFlowInstId(), nodeToken + "." + nRn,
                    "cu_" + GeneralAlgorithm.nvl(nextRouterNode.getNodeCode(), "user"), uc);
            // 创建首节点时preNodeInst为null， 默认token为T
            String runToken = preNodeInst == null ? "T" : preNodeInst.getRunToken();
            flowVarTrans.setInnerVariable("cursor", runToken, uc);
            resNodes.addAll(submitToNextNode(
                    nextNode, nodeToken + "." + nRn, flowInst, flowInfo,
                    preNodeInst, preTransPath.toString(), nodeTran,
                    FlowOptParamOptions.create().copy(options).workUser(uc).lockOptUser(true)
                            .unit(unitCode),
                    flowVarTrans));
            nRn++;
        }
        return resNodes;
    }

    /**
     * R 游离路由展开：以游离子令牌（token.R）继续流转，不阻塞主流程；无出口时静默结束。
     */
    private List<String> expandIsolatedRouter(NodeInfo nextRouterNode, String nodeToken, FlowInstance flowInst,
            FlowInfo flowInfo, NodeInstance preNodeInst, StringBuilder preTransPath,
            FlowOptParamOptions options, FlowVariableTranslate flowVarTrans) {
        FlowTransition nodeTran = flowRoutingService.selectOptNodeTransition(nextRouterNode, options);
        String nextNodeId = "";
        if (nodeTran != null) {
            nextNodeId = nodeTran.getEndNodeId();
        }
        return submitToNextNode(
                nodeInfoDao.getObjectById(nextNodeId), nodeToken + "." + NodeInstance.RUN_TOKEN_ISOLATED, flowInst, flowInfo,
                preNodeInst, preTransPath.toString(), nodeTran, options,
                flowVarTrans);
    }

    @Override
    public List<String> submitToNextOptNode(NodeInfo nextOptNode, String nodeToken, FlowInstance flowInst, FlowInfo flowInfo,
                                             NodeInstance preNodeInst, String transPath, FlowTransition trans, FlowOptParamOptions options,
                                             FlowVariableTranslate varTrans) {
        return withApprovalArrivals(() -> submitToNextOptNodeInside(nextOptNode, nodeToken, flowInst, flowInfo,
                preNodeInst, transPath, trans, options, varTrans));
    }

    private List<String> submitToNextOptNodeInside(NodeInfo nextOptNode, String nodeToken, FlowInstance flowInst,
                                                FlowInfo flowInfo, NodeInstance preNodeInst, String transPath,
                                                FlowTransition trans, FlowOptParamOptions options,
                                                FlowVariableTranslate varTrans) {
        if (NodeInfo.NODE_TYPE_OPT.equals(nextOptNode.getNodeType())
                && PageBindingSupport.parseApproveRule(nextOptNode.getOptParam()) != null) {
            // 先锁流程再物化审批实例；两个普通并行分支不能各持审批行后相互等待流程锁。
            flowInst.setInstState(flowInstanceDao.lockFlowInstanceForUpdate(flowInst.getFlowInstId()));
            if (!flowInst.checkIsInRunning()) {
                throw new ObjectException(WorkflowException.IncorrectNodeState,
                        getI18nMessage("workflow.654.node_incorrect_state", options.getClientLocale(),
                                flowInst.getFlowInstId(), flowInst.getInstState(),
                                nextOptNode.getNodeId(), "-"));
            }
        }
        Date currentTime = new Date(System.currentTimeMillis());
        NodeInstance nodeInst = createTracedNodeInstance(nextOptNode, nodeToken, flowInst, flowInfo,
                preNodeInst, transPath, trans, options, varTrans);

        //设置阶段进入时间 或者变更时间
        enterOrCreateStage(nextOptNode, flowInst, flowInfo, varTrans);

        List<String> createNodes = new ArrayList<>();
        createNodes.add(nodeInst.getNodeInstId());
        UserUnitFilterCalcContext context = flowAssigneeResolver.createCalcUserUnitContext(flowInst,
                preNodeInst, nodeToken, nextOptNode, options, varTrans);

        LeftRightPair<Set<String>, Set<String>> unitAndUser =
                flowAssigneeResolver.calcNodeUnitAndOperator(context, flowInst,
                        nodeToken, nextOptNode, options, varTrans);
        Set<String> nodeUnits = unitAndUser.getLeft();
        Set<String> optUsers = unitAndUser.getRight();

        //设置节点机构
        if (nodeUnits != null && !nodeUnits.isEmpty()) {
            nodeInst.setUnitCode(nodeUnits.iterator().next());
        } else {
            nodeInst.setUnitCode(null);
        }

        if (NodeInfo.NODE_TYPE_OPT.equals(nextOptNode.getNodeType())) {
            //交互节点，计算人员的分配策略
            // A3-4 L/F 串行审批节点：首审批人由审批规则解析（L=param 列表首项，
            // F=param 三态：变量/人员公式/字面），锁定为静态办理人并记 cu_ 变量；
            // 解析失败回退常规分配
            String firstApprover = flowApproveService.resolveFirstApprover(flowInst, preNodeInst,
                    nextOptNode, varTrans);
            if (StringUtils.isNotBlank(firstApprover)) {
                // 增强批 E-1：首审批人存在性校验（L 列表/F 首审人配错立即暴露，
                // 避免环节到达即卡死）
                requireApproverExists(firstApprover, nodeInst);
                nodeInst.setUserCode(firstApprover);
                nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
                flowVariableService.saveFlowNodeVariable(flowInst.getFlowInstId(), nodeInst.getRunToken(),
                        "cu_" + GeneralAlgorithm.nvl(nextOptNode.getNodeCode(), "user"), firstApprover);
            } else {
                assignOptNodeUser(nodeInst, nextOptNode, flowInst, optUsers, options);
            }
            //检查令牌冲突（发现冲退时截断令牌并强制关闭相关分支节点）
            resolveTokenGenerationConflict(nodeInst, flowInst, flowInfo, currentTime, options);
        }

        flowInst.addNodeInstance(nodeInst);
        if (NodeInfo.NODE_TYPE_SYNC.equals(nextOptNode.getNodeType())) {
            //  新建同步节点
            activateSyncNode(nodeInst, nextOptNode, flowInst, options, varTrans);
        } else // S：创建子流程
            if (NodeInfo.NODE_TYPE_SUBFLOW.equals(nextOptNode.getNodeType())) {
                createNodes.addAll(startSubFlow(nodeInst, nextOptNode, nodeToken, flowInst, flowInfo,
                        optUsers, options, varTrans));
            } else {
                nodeInstanceDao.saveNewObject(nodeInst);
            }

        flowInst.setLastUpdateTime(currentTime);
        flowInst.setLastUpdator(options.getUserCode());

        if (NodeInfo.NODE_TYPE_OPT.equals(nextOptNode.getNodeType())
                && PageBindingSupport.parseApproveRule(nextOptNode.getOptParam()) != null) {
            // G/U 的 cursor 与节点上下文会随下一个人改变；延迟通知保留本次到达的变量快照。
            context.setVarTrans(varTrans.snapshot());
            queueApprovalArrival(nextOptNode, nodeInst, flowInst, flowInfo, options, varTrans,
                    () -> sendNodeArriveNotice(nextOptNode, nodeInst, context, flowInst, nodeUnits, optUsers, options));
        } else {
            sendNodeArriveNotice(nextOptNode, nodeInst, context, flowInst, nodeUnits, optUsers, options);
        }

        //检查自动执行节点 并执行相关操作
        if (NodeInfo.NODE_TYPE_AUTO.equals(nextOptNode.getNodeType())) {
            createNodes.addAll(executeAutoNode(nodeInst, nextOptNode, flowInst, preNodeInst, options, varTrans));
        }
        return createNodes;
    }

    /**
     * 创建节点实例并补全流转路径（transPath）与运行令牌（runToken）。
     */
    private NodeInstance createTracedNodeInstance(NodeInfo nextOptNode, String nodeToken, FlowInstance flowInst,
            FlowInfo flowInfo, NodeInstance preNodeInst, String transPath, FlowTransition trans,
            FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        NodeInstance nodeInst = FlowOptUtils.createNodeInst(options.getUnitCode(), options.getUserCode(),
                flowInst, preNodeInst, flowInfo, nextOptNode, trans, varTrans, workCalendarManager);
        nodeInst.setNodeInstId(UuidOpt.getUuidAsString32());
        if (trans != null) {
            nodeInst.setTransPath(
                    StringUtils.isBlank(transPath) ? trans.getTransId() :
                            transPath + "," + trans.getTransId());
        }
        nodeInst.setRunToken(nodeToken);
        return nodeInst;
    }

    /**
     * 设置阶段进入/变更时间：阶段实例已存在则刷新（阶段曾报错再次打开时复位计时状态）；
     * 不存在则按阶段定义新建并初始化时限与预警时间。
     */
    private void enterOrCreateStage(NodeInfo nextOptNode, FlowInstance flowInst, FlowInfo flowInfo,
                                    FlowVariableTranslate varTrans) {
        Date today = DatetimeOpt.currentUtilDate();
        if (StringUtils.isNotBlank(nextOptNode.getStageCode())) {
            FlowStage stageInst = flowInst.getFlowStageByCode(nextOptNode.getStageCode());
            if (stageInst != null) {
                // 如果阶段已经报过异常再次打开阶段，对新进入的节点报警
                if (Strings.CS.equalsAny(stageInst.getTimerStatus(),
                        FlowWarning.TIMER_STATUS_WARN, FlowWarning.TIMER_STATUS_EXCEED)) {
                    stageInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);
                }
                stageInst.setLastUpdateTime(today);
                flowStageDao.updateObject(stageInst);
            } else { // 阶段不存在
                FlowStage newStageInst = flowInst.newFlowStages();
                newStageInst.setBeginTime(today);
                // 第一次进入阶段
                FlowStageDefine stageInfo = flowStageDefineDao.getStageDefineById(
                        flowInfo.getModuleId(), nextOptNode.getStageCode());
                if (stageInfo == null) {
                    throw new ObjectException(WorkflowException.FlowDefineError,
                            I18nSupport.getMessage("workflow.653.stage_define_not_found",
                                    flowInfo.getModuleId(), nextOptNode.getStageCode()));
                }
                newStageInst.setStageCode(stageInfo.getStageCode());
                newStageInst.setModuleId(flowInfo.getModuleId());
                if (NodeInfo.TIME_EXPIRE_OPT_NONE.equals(stageInfo.getExpireOpt()) || StringUtils.isBlank(stageInfo.getTimeLimit())) {
                    newStageInst.setTimerStatus(FlowWarning.TIMER_STATUS_NO_LIMIT);
                } else { //
                    newStageInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);
                    newStageInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans,
                            flowInst.getTopUnit(), today, stageInfo.getTimeLimit(), workCalendarManager, false));
                    newStageInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(),
                            newStageInst.getDeadlineTime(), stageInfo.getWarningParam(), workCalendarManager, true));
                }
                newStageInst.setLastUpdateTime(today);
                flowInst.addFlowStages(newStageInst);
                flowStageDao.saveNewObject(newStageInst);
            }
        }
    }

    /**
     * 交互节点（C）的人员分配策略：B 动态运行标记动态分配；
     * A 静态指定要求解析出唯一人员（空或多人均抛 NodeUserNotFound）。
     */
    private void assignOptNodeUser(NodeInstance nodeInst, NodeInfo nextOptNode, FlowInstance flowInst,
                                   Set<String> optUsers, FlowOptParamOptions options) {
        // NodeInfo.OPT_RUN_TYPE_DYNAMIC.equals(nextOptNode.getOptRunType())
        //      和 SysUserFilterEngine.ROLE_TYPE_GW.equalsIgnoreCase(nextOptNode.getRoleType()) 等价
        // 动态运行
        if (NodeInfo.OPT_RUN_TYPE_DYNAMIC.equals(nextOptNode.getOptType())) {
            nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_DYNAMIC);
        } else { //NodeInfo.OPT_RUN_TYPE_NORMAL.equals(nextOptNode.getOptRunType())
            if (optUsers == null || optUsers.isEmpty()) {
                String errorMsg = getI18nMessage("workflow.650.node_user_not_found", options.getClientLocale(),
                        flowInst.getFlowInstId(),
                        nextOptNode.getNodeName(),
                        nextOptNode.getRoleCode());

                logger.error(errorMsg);
                throw new ObjectException(WorkflowException.NodeUserNotFound,
                        errorMsg);
            }
            if (optUsers.size() == 1) { //|| NodeInfo.OPT_RUN_TYPE_NORMAL.equals(nextOptNode.getOptRunType())
                //机构已在主流程中设置
                nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
                nodeInst.setUserCode(optUsers.iterator().next());
            } else {
                // 这个地方要报错 必须是唯一人员
                String errorMsg = getI18nMessage("workflow.650.node_user_conflict", options.getClientLocale(),
                        flowInst.getFlowInstId(),
                        nextOptNode.getNodeName(),
                        StringBaseOpt.castObjectToString(optUsers));
                logger.error(errorMsg);
                throw new ObjectException(WorkflowException.NodeUserNotFound, errorMsg);
            }
        }
    }

    /**
     * 令牌一致性检查（仅 FLOW_CLASS_REGULAR 受控流程）：
     * 从分支回到主干时，若发现同节点历史实例的令牌代次更早，截断当前令牌代次并强制关闭
     * 截断令牌下的活动分支节点。自由流程的令牌冲突由业务程序和流程图自行控制，无需检查。
     */
    private void resolveTokenGenerationConflict(NodeInstance nodeInst, FlowInstance flowInst, FlowInfo flowInfo,
                                                Date currentTime, FlowOptParamOptions options) {
        if (!FlowInfo.FLOW_CLASS_REGULAR.equals(flowInfo.getFlowClass())) {
            return;
        }
        //查找在同一条运行路径上的相同节点
        NodeInstance sameInst = flowInst.findLastSameNodeInst(nodeInst.getNodeId(), nodeInst, nodeInst.getNodeInstId());
        if (sameInst == null) {
            return;
        }
        int oldGen = sameInst.getTokenGeneration();
        // 发现冲退
        if (oldGen > 0 && nodeInst.getTokenGeneration() > oldGen) {
            String thisToken = NodeInstance.truncTokenGeneration(
                    nodeInst.getRunToken(), oldGen);
            nodeInst.setRunToken(thisToken);
            //将相关的分支节点设置为无效
            Set<NodeInstance> sameNodes = flowInst.findAllActiveSubNodeInstByToken(thisToken);
            if (sameNodes != null && !sameNodes.isEmpty()) {
                closeNodeInstanceInside(sameNodes, currentTime, options.getUserCode(), NodeInstance.NODE_STATE_FORCE);
            }
        }
    }

    /**
     * 激活同步节点（E）：T 时间型设置期限等待定时触发；M 消息型若存在积压事件则立即消费并自动提交。
     */
    private void activateSyncNode(NodeInstance nodeInst, NodeInfo nextOptNode, FlowInstance flowInst,
                                  FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        nodeInst.setNodeState(NodeInstance.NODE_STATE_SYNC);
        //  判断同步节点的同步方式是否为时间触发
        if (NodeInfo.SYNC_NODE_TYPE_TIME.equals(nextOptNode.getOptType())) {
            // 设置时间
            nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_SYNC);
            //TODO 通过变量获取同步节点的同步时间
            Date deadlineTime = FlowOptUtils.calcTimeLimit(varTrans,
                    options.getTopUnit(), DatetimeOpt.currentUtilDate(), nextOptNode.getTimeLimit(), workCalendarManager, false);
            nodeInst.setDeadlineTime(deadlineTime);
            nodeInst.setWarningTime(deadlineTime);
            nodeInstanceDao.saveNewObject(nodeInst);
        } else if (NodeInfo.SYNC_NODE_TYPE_MESSAGE.equals(nextOptNode.getOptType())) {
            // 检查是否有同步消息
            nodeInstanceDao.saveNewObject(nodeInst);
            FlowEventInfo eventInfo = flowEventManager.getEventByFlowEvent(flowInst.getFlowInstId(), nextOptNode.getOptCode());
            if (eventInfo != null) {
                SubmitOptOptions submitOptOptions = SubmitOptOptions.create().nodeInst(nodeInst.getNodeInstId());
                submitOptOptions.copy(options);
                Object ret = submitOptInside(submitOptOptions,
                        nodeInst, flowInst,
                        varTrans, false, true, false);
                eventInfo.setOptResult(StringBaseOpt.castObjectToString(ret));
                eventInfo.setOptState(FlowEventInfo.OPT_STATE_SUCCESS);
                eventInfo.setOptTime(DatetimeOpt.currentUtilDate());
                flowEventManager.updateEvent(eventInfo);
            }
        }
    }

    /**
     * 启动子流程（S 节点）：当前节点置 W 等待子流程返回，指定节点解析出的办理人为责任人，
     * 按父流程业务信息创建子流程实例。
     *
     * @return 子流程首节点实例 ID 列表（0 或 1 个）
     */
    private List<String> startSubFlow(NodeInstance nodeInst, NodeInfo nextOptNode, String nodeToken,
                                      FlowInstance flowInst, FlowInfo flowInfo, Set<String> optUsers,
                                      FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        nodeInst.setNodeState(NodeInstance.NODE_STATE_WAITE_SUBPROCESS);
        // TODO 子流程是否要自动添加 父节点 和 父流程的 时间期限， 如果需要在这儿添加逻辑
        String subFlowInstId = UuidOpt.getUuidAsString22();
        nodeInst.setSubFlowInstId(subFlowInstId);
        //对于子流程也设定一个用户作为流程的责任人
        if (optUsers != null && !optUsers.isEmpty()) {
            nodeInst.setUserCode(optUsers.iterator().next());
        }
        nodeInstanceDao.saveNewObject(nodeInst);
        //子流程的机构 要和 节点的机构一致
        CreateFlowOptions createFlowOptions = CreateFlowOptions.create();
        createFlowOptions.copy(options);
        createFlowOptions.flowInst(subFlowInstId).flow(nextOptNode.getSubFlowCode())
                .version(flowInfoDao.getLastVersion(nextOptNode.getSubFlowCode()))
                .module(flowInst.getModuleId())
                .parentFlow(nodeInst.getFlowInstId(), nodeInst.getNodeInstId(), nodeToken)
                .optName(flowInst.getFlowOptName() + "--" + nextOptNode.getNodeName())
                .optId(flowInst.getFlowOptId())
                .optTag(flowInst.getFlowOptTag());

        FlowInstance tempFlow = createInstanceInside(createFlowOptions, varTrans);
        //子流程的时间限制和父流程节点的一致
        NodeInstance tempFirstNode = tempFlow.fetchFirstNodeInstance();
        List<String> created = new ArrayList<>();
        if (tempFirstNode != null) {
            created.add(tempFirstNode.getNodeInstId());
        }
        return created;
    }

    /**
     * 节点到达通知（noticeType=DEFAULT）：无通知表达式时通知节点办理人；
     * 有表达式时按表达式计算接收人；找不到接收人记错误日志。
     */
    private void sendNodeArriveNotice(NodeInfo nextOptNode, NodeInstance nodeInst,
                                      UserUnitFilterCalcContext context, FlowInstance flowInst,
                                      Set<String> nodeUnits, Set<String> optUsers, FlowOptParamOptions options) {
        //消息通知需要加强，不仅仅是通知操作人员，后续可能需要添加发送时机、发送方式，这部分应该使用策略模式
        if (!NodeInfo.NODE_NOTICE_TYPE_DEFAULT.equals(nextOptNode.getNoticeType())) {
            return;
        }
        boolean notSendMessage = true;
        if (StringUtils.isBlank(nextOptNode.getNoticeUserExp())
                && NodeInfo.NODE_TYPE_OPT.equals(nextOptNode.getNodeType())) {
            if (optUsers != null) {
                notificationCenter.sendMessage("system", optUsers,
                        NoticeMessage.create().topUnit(flowInst.getTopUnit()).module("workflow")
                                .method("submit").subject("您有新任务")
                                .content(
                                        Pretreatment.mapTemplateString(nextOptNode.getNoticeMessage(), options)));
            }
            notSendMessage = false;
        } else/* if (StringUtils.isNotBlank(nextOptNode.getNoticeUserExp()))*/ {
            context.addUnitParam("N", nodeUnits);
            context.addUserParam("N", optUsers);
            Set<String> sendMessageUser = UserUnitCalcEngine.calcOperators(context, nextOptNode.getNoticeUserExp());
            if (sendMessageUser != null && !sendMessageUser.isEmpty()) {
                notificationCenter.sendMessage("system", sendMessageUser,
                        NoticeMessage.create().topUnit(flowInst.getTopUnit()).module("workflow")
                                .method("submit").subject("您有新任务")
                                .content(
                                        Pretreatment.mapTemplateString(nextOptNode.getNoticeMessage(), options)));
                notSendMessage = false;
            }
        }
        if (notSendMessage) {
            logger.error("发送消息找不到对应的接收人：" + JSON.toJSONString(nodeInst));
        }
    }

    /**
     * 执行自动节点（D）：S 脚本（支持 _lock_user 指定下一节点办理人）/ C 调 DDE API（失败则不自动提交）/
     * M 发送流程事件；执行成功后自动提交节点并返回产生的后续节点。
     */
    private List<String> executeAutoNode(NodeInstance nodeInst, NodeInfo nextOptNode, FlowInstance flowInst,
                                         NodeInstance preNodeInst, FlowOptParamOptions options,
                                         FlowVariableTranslate varTrans) {
        boolean needSubmit = true;
        SubmitOptOptions autoSubmitOptions = SubmitOptOptions.create().nodeInst(nodeInst.getNodeInstId());
        autoSubmitOptions.copy(options);
        if (NodeInfo.AUTO_NODE_OPT_CODE_SCRIPT.equals(nextOptNode.getOptType())) {
            //添加脚本的运行
            Map<String, Object> objectMap = flowScriptRuntime.runFlowScript(
                    nextOptNode.getOptParam() == null ? null : nextOptNode.getOptParam().getString("script"),
                    flowInst, nodeInst, varTrans, options);
            String lockUser = StringBaseOpt.castObjectToString(
                    objectMap.get("_lock_user"));
            if (StringUtils.isNotBlank(lockUser)) {
                autoSubmitOptions.workUser(lockUser);
            }
        } else if (NodeInfo.AUTO_NODE_OPT_CODE_CALL.equals(nextOptNode.getOptType())) {
            needSubmit = callDdeApi.runAutoOperator(varTrans, flowInst, preNodeInst == null ? nodeInst : preNodeInst,
                    nextOptNode, options.getUserCode(), options);
        } // 要实现一个 发送内部同步消息的 自动运行节点
        else if (NodeInfo.AUTO_NODE_OPT_CODE_MESSAGE.equals(nextOptNode.getOptType())) {
            FlowEventInfo eventInfo = new FlowEventInfo();
            eventInfo.setFlowInstId(flowInst.getFlowInstId());
            eventInfo.setSenderUser(options.getUserCode());
            eventInfo.setEventName(nextOptNode.getOptCode());
            eventInfo.setEventParam(nextOptNode.getOptParam() == null ? null
                    : nextOptNode.getOptParam().getString("eventParam"));
            flowEventManager.saveNewEvent(eventInfo);
        }

        //暂时先取第一个节点实例，解决部分问题
        //varTrans改为一个空的
        if (!needSubmit) {
            return new ArrayList<>();
        }
        return submitOptInside(
                autoSubmitOptions, nodeInst, flowInst,
                varTrans, false, true, false);
    }

    @Override
    public FlowInstance createInstance(CreateFlowOptions options, WorkflowExecutionContext context) {
        if (options == null || StringUtils.isBlank(options.getFlowCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_code_required"));
        }
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.workflow_context_required"));
        }
        logger.info("工作流创建流程 flowCode={}, topUnit={}, operator={}, correlationId={}",
            options.getFlowCode(), context.getTopUnit(),
            context.getOperator() == null ? null : context.getOperator().getUserCode(),
            context.getCorrelationId());
        // 归属字段由可信上下文强制派生，调用方无法通过 options 注入
        options.setTopUnit(context.requireTopUnit());
        options.setCorrelationId(context.getCorrelationId());
        if (context.getOperator() != null) {
            options.setSessionUser(context.getOperator());
        }
        if (context.getLocale() != null) {
            options.setClientLocale(context.getLocale());
        }
        // Both audit values come from the trusted entry context, including an absent login record.
        options.setLoginInfo(context.getLoginInfo());
        options.setRequestIp(context.getRequestIp());
        // Final scope and selected-version read share the publication/state mutation lock.
        flowInfoDao.lockFlowDraft(options.getFlowCode());
        int flowVersion = options.getFlowVersion() == null || options.getFlowVersion() < 1
            ? flowInfoDao.getLastVersion(options.getFlowCode()) : options.getFlowVersion();
        options.setFlowVersion(flowVersion);
        // Context application is trusted; never accept it from optParams/request body.
        FlowInfo selectedDefinition = flowInfoDao.getFlowDefineById(options.getFlowCode(), flowVersion);
        WorkflowDefinitionPolicy.assertScope(selectedDefinition, context.requireTopUnit(), context.getApplicationId());
        if (StringUtils.isNotBlank(context.getModuleId())) {
            ModuleInfo commonModule = StringUtils.equals(selectedDefinition.getModuleId(), context.getModuleId())
                    ? null : moduleInfoDao.getCommonModule(context.getApplicationId());
            WorkflowDefinitionPolicy.assertGatewayModule(selectedDefinition, context.getApplicationId(),
                context.getModuleId(), commonModule == null ? null : commonModule.getModuleId());
        }
        // Startability is checked under the definition lock only when a NEW instance is created.
        //查询重复的流程
        HashMap<String, Object> conditions = new HashMap<>(8);
        conditions.put("flowCode", options.getFlowCode());
        conditions.put("instState", "N");
        conditions.put("topUnit", options.getTopUnit());
        if (StringUtils.isNotBlank(options.getFlowOptId())) {
            conditions.put("flowOptId", options.getFlowOptId());
        }
        boolean hasCondition = false;
        if (StringUtils.isNotBlank(options.getFlowInstId())) {
            conditions.put("flowInstId", options.getFlowInstId());
            hasCondition = true;
        }
        if (StringUtils.isNotBlank(options.getModuleId())) {
            conditions.put("moduleId", options.getModuleId());
        }
        if (StringUtils.isNotBlank(options.getFlowOptTag())) {
            conditions.put("flowOptTag", options.getFlowOptTag());
            hasCondition = true;
        }

        FlowInstance instance = null;
        if (hasCondition) {
            instance = flowInstanceDao.getObjectByProperties(conditions);
        }
        if (instance == null) {
            instance = createInstanceInside(options, new ObjectTranslate(
                    CollectionsOpt.unionTwoMap(
                            options.getVariables(), options.getGlobalVariables())));
        }
        if (!Objects.equals(instance.getApplicationId(), context.getApplicationId())
                || !Objects.equals(instance.getTopUnit(), context.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_application_mismatch"));
        }
        return instance;
    }

    @Override
    public List<String> submitOpt(SubmitOptOptions options, WorkflowExecutionContext context) {
        if (options == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.submit_options_required"));
        }
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.workflow_context_required"));
        }
        logger.info("工作流提交节点 nodeInstId={}, topUnit={}, operator={}, correlationId={}",
            options.getNodeInstId(), context.getTopUnit(),
            context.getOperator() == null ? null : context.getOperator().getUserCode(),
            context.getCorrelationId());
        // 归属字段由可信上下文强制派生，调用方无法通过 options 注入
        options.setTopUnit(context.requireTopUnit());
        options.setCorrelationId(context.getCorrelationId());
        if (context.getOperator() != null) {
            options.setSessionUser(context.getOperator());
        }
        if (context.getLocale() != null) {
            options.setClientLocale(context.getLocale());
        }
        // Both audit values come from the trusted entry context, including an absent login record.
        options.setLoginInfo(context.getLoginInfo());
        options.setRequestIp(context.getRequestIp());
        applyApprovalParams(options);
        return submitOptInside(options,
                new ObjectTranslate(
                        CollectionsOpt.unionTwoMap(
                                options.getVariables(), options.getGlobalVariables())), true, true, false);
    }

    /**
     * 审批语义参数收口映射（A1-2）：approvalResult 非空时校验枚举
     * ∈ {agree, agree2, reject}，非法值拒绝提交（保证 tag 字典可信，收敛判定/查询才能按 tag 聚合）；
     * 合法值映射 nodeOptTag（语义参数优先于显式 tag）；approvalOpinion 非空时映射 nodeOptDesc
     * （显式 desc 存在且不同则拼接）。nextApprover 仅规范化透传，由审批节点 F 模式判定消费。
     */
    private void applyApprovalParams(SubmitOptOptions options) {
        String result = StringUtils.trimToNull(options.getApprovalResult());
        options.setApprovalResult(result);
        if (result != null) {
            if (!SubmitOptOptions.APPROVAL_RESULT_AGREE.equals(result)
                    && !SubmitOptOptions.APPROVAL_RESULT_AGREE2.equals(result)
                    && !SubmitOptOptions.APPROVAL_RESULT_REJECT.equals(result)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        getI18nMessage("workflow.616.approval_result_invalid",
                                options.getClientLocale(), result));
            }
            options.setNodeOptTag(result);
        }
        String opinion = StringUtils.trimToNull(options.getApprovalOpinion());
        options.setApprovalOpinion(opinion);
        if (opinion != null) {
            String desc = options.getNodeOptDesc();
            options.setNodeOptDesc(StringUtils.isBlank(desc) || opinion.equals(desc)
                    ? opinion : desc + "；" + opinion);
        }
        options.setNextApprover(StringUtils.trimToNull(options.getNextApprover()));
    }

    private String getI18nMessage(String code, Locale currLocale, Object... args) {
        return FlowOptUtils.getI18nMessage(messageSource, code, currLocale, args);
    }
}
