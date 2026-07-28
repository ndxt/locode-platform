package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.*;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 流程节点调度服务实现：方法体原样迁移自 FlowExecutionServiceImpl 的调度方法。
 * <p>forceCommit 需要走正常的"提交"入口（含守卫），通过注入 {@link FlowExecutionService} 调用其 submitOpt；
 * 待批次 4 把 submitOpt 归位到 FlowExecutionService 后，改为直接注入 FlowExecutionService。</p>
 */
@Service
@Transactional
public class FlowNodeDispatchServiceImpl implements FlowNodeDispatchService {

    private static final Logger logger = LoggerFactory.getLogger(FlowNodeDispatchServiceImpl.class);
    public static final String NODE_INST_ZERO = "0";

    @Autowired
    protected MessageSource messageSource;
    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private FlowTransitionDao flowTransitionDao;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private WorkCalendarManager workCalendarManager;
    @Autowired
    private FlowRoutingService flowRoutingService;
    @Autowired
    private FlowAssigneeResolver flowAssigneeResolver;
    @Autowired
    private FlowVariableService flowVariableService;
    @Autowired
    private FlowTeamService flowTeamService;
    @Autowired
    private FlowOrganizeService flowOrganizeService;
    @Autowired
    private FlowExecutionService flowExecutionService;

    private String getI18nMessage(String code, Locale currLocale, Object... args) {
        return this.messageSource.getMessage(code, args, "Message:" + code, currLocale);
    }

    private ObjectException workflowException(int exceptionCode, String messageCode, Object... args) {
        String message = I18nSupport.getMessage(messageCode, args);
        logger.error(message);
        return new ObjectException(exceptionCode, message);
    }

    @Override
    public void disableOtherBranchNodes(String nodeInstId, String optUserCode) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null || !"N".equals(nodeInst.getNodeState())) {
            logger.error("找不到节点实例：" + nodeInstId + "，或者实例不是正常状态的节点。");
            return;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(nodeInst.getFlowInstId());
        if (flowInst == null) {
            logger.error("找不到流程实例：" + nodeInst.getFlowInstId());
            return;
        }
        Date updateTime = DatetimeOpt.currentUtilDate();
        //一个分支只有一个活动节点
        String preToken = NodeInstance.calcSuperToken(nodeInst.getRunToken());
        for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
            if (!ni.getNodeInstId().equals(nodeInstId) &&
                    ("N".equals(ni.getNodeState()) || "S".equals(ni.getNodeState()) ||
                            "W".equals(ni.getNodeState()) || "P".equals(ni.getNodeState())) &&
                    preToken.equals(NodeInstance.calcSuperToken(ni.getRunToken()))
            ) {
                if ("W".equals(ni.getNodeState())) {
                    FlowInstance subFlowInst = flowInstanceDao.getObjectById(ni.getSubFlowInstId());
                    if (subFlowInst != null) {
                        FlowOptUtils.endInstance(subFlowInst, "F", optUserCode, flowInstanceDao);
                        subFlowInst.setLastUpdator(optUserCode);
                        flowInstanceDao.updateObject(subFlowInst);
                    }
                }
                ni.setNodeState(NodeInstance.NODE_STATE_FORCE);// 节点设置为强制结束 "F"
                ni.setLastUpdator(optUserCode);
                ni.setLastUpdateTime(updateTime);
                nodeInstanceDao.updateObject(ni);
            }
        }
        flowInst.setLastUpdator(optUserCode);
        flowInst.setLastUpdateTime(updateTime);
        flowInstanceDao.updateObject(flowInst);
    }

    @Override
    public String rollBackNode(String nodeInstId, UserInfo managerUser) {
        // 添加令牌算法
        NodeInstance thisNodeInst;
        try {
            thisNodeInst = nodeInstanceDao.getObjectWithReferences(nodeInstId);
        } catch (NullPointerException e) {
            throw workflowException(WorkflowException.NodeInstNotFound,
                    "workflow.651.node_inst_not_found", nodeInstId);
        }
        if (thisNodeInst == null) {
            throw workflowException(WorkflowException.NodeInstNotFound,
                    "workflow.651.node_inst_not_found", nodeInstId);
        }
        // 当前节点状态必需为正常
        if (!"N".equals(thisNodeInst.getNodeState())) {
            throw workflowException(WorkflowException.IncorrectNodeState,
                    "workflow.654.rollback_node_state_invalid", nodeInstId, thisNodeInst.getNodeState());
        }

        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(thisNodeInst
                .getFlowInstId());
        if (flowInst == null) {
            throw workflowException(WorkflowException.FlowInstNotFound,
                    "workflow.652.flow_inst_not_found", thisNodeInst.getFlowInstId());
        }
        NodeInstance prevNodeInst;
        if (thisNodeInst.getPrevNodeInstId() != null) {
            prevNodeInst = nodeInstanceDao.getObjectWithReferences(thisNodeInst.getPrevNodeInstId());
        } else {
            prevNodeInst = flowInst.getPareNodeInst(nodeInstId);
        }
        //是否子流程退回父流程
        boolean subProcess = false;
        // 查找上一个流经节点
        FlowInstance prevFlowInst = null;
        if (prevNodeInst == null) {
            //找不到上一节点之后，判断是否子流程
            if (flowInst.getPreNodeInstId() == null) {
                throw workflowException(WorkflowException.NodeInstNotFound,
                        "workflow.651.rollback_prev_node_not_found", nodeInstId);
            } else {
                //是子流程的话，把流程实例中的prenodeinst取出来找到对应的前一节点
                subProcess = true;
                prevNodeInst = nodeInstanceDao.getObjectWithReferences(flowInst.getPreNodeInstId());
                prevFlowInst = flowInstanceDao.getObjectWithReferences(flowInst.getPreInstId());
            }
        }
        if (prevNodeInst == null) {
            throw workflowException(WorkflowException.NodeInstNotFound,
                    "workflow.651.rollback_prev_node_not_found", nodeInstId);
        }
        NodeInfo nodedef = nodeInfoDao.getObjectById(prevNodeInst.getNodeId());
        if(nodedef == null){
            throw new ObjectException(WorkflowException.FlowDefineError,
                I18nSupport.getMessage("workflow.653.node_def_not_found", prevNodeInst.getNodeId()));
        }
        Set<NodeInstance> pns = new HashSet<>();
        // 不能回退到 自动执行，哑元，和子流程节点
        while (true) {
            if (Strings.CS.equalsAny(nodedef.getNodeType(),
                    NodeInfo.NODE_TYPE_AUTO, NodeInfo.NODE_TYPE_SYNC, NodeInfo.NODE_TYPE_SUBFLOW)) {
                pns.add(prevNodeInst);
                String currentNodeInstId = prevNodeInst.getPrevNodeInstId();
                if (currentNodeInstId != null) {
                    prevNodeInst = nodeInstanceDao.getObjectWithReferences(currentNodeInstId);
                } else {
                    prevNodeInst = flowInst.getPareNodeInst(null);
                }
                if (prevNodeInst == null) {
                    String nodeType = "";
                    if (Strings.CS.equals(nodedef.getNodeType(), NodeInfo.NODE_TYPE_AUTO)) {
                        nodeType = I18nSupport.getMessage("workflow.node.name.auto");
                    } else if (Strings.CS.equals(nodedef.getNodeType(), NodeInfo.NODE_TYPE_SYNC)) {
                        nodeType = I18nSupport.getMessage("workflow.node.name.sync");
                    } else if (Strings.CS.equals(nodedef.getNodeType(), NodeInfo.NODE_TYPE_SUBFLOW)) {
                        nodeType = I18nSupport.getMessage("workflow.node.name.subflow");
                    }
                    throw workflowException(WorkflowException.IncorrectNodeState,
                            "workflow.654.rollback_prev_node_not_found_after_type", nodeType, nodeInstId);
                }
                //判断一下父流程中的节点是否已经被退回，已经被退回之后就不能再次退回
                if (prevFlowInst != null) {
                    for (NodeInstance no : prevFlowInst.getFlowNodeInstances()) {
                        //罗列处于正常、暂缓的节点
                        if ("N,S,P".contains(no.getNodeState())) {
                            //如果想要退回的节点处于正常、暂缓，无需退回
                            if (prevNodeInst.getNodeId().equals(no.getNodeId())) {
                                throw workflowException(WorkflowException.IncorrectNodeState,
                                        "workflow.654.parent_node_already_rolled_back",
                                        prevNodeInst.getNodeId());
                            }
                        }
                    }
                }
                nodedef = nodeInfoDao.getObjectById(prevNodeInst.getNodeId());
            } else {
                break;
            }
        }
        pns.add(prevNodeInst);
        Date updateTime = DatetimeOpt.currentUtilDate();
        thisNodeInst.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
        for (NodeInstance pn : pns) {
            pn.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
            nodeInstanceDao.updateObject(pn);
        }
        // 设置最后更新时间和更新人
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        thisNodeInst.setLastUpdator(updateUser);
        thisNodeInst.setLastUpdateTime(updateTime);
        String lastNodeInstId = UuidOpt.getUuidAsString32();
        NodeInstance nextNodeInst = flowInst.newNodeInstance();
        //如果是子流程退回父流程，把流程id置为父流程的流程id
        if (subProcess) {
            nextNodeInst.setFlowInstId(flowInst.getPreInstId());
            flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        }
        //复制旧节点属性
        nextNodeInst.copyNotNullProperty(prevNodeInst);
        nextNodeInst.setNodeInstId(lastNodeInstId);
        nextNodeInst.setCreateTime(updateTime);
        nextNodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        nextNodeInst.setTaskAssigned(prevNodeInst.getTaskAssigned());
        nextNodeInst.setLastUpdator(updateUser);
        nextNodeInst.setLastUpdateTime(updateTime);

        flowInst.addNodeInstance(nextNodeInst);
        nodeInstanceDao.mergeObject(thisNodeInst);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        flowInstanceDao.updateObject(flowInst);
        //调用发送消息接口
        OperationLogCenter.log(FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                        updateUser, flowInst.getFlowInstId(), "回退到上一个节点:"+nodedef.getNodeName())
                .unit(thisNodeInst.getUnitCode()).application(flowInst.getApplicationId())
                .method("rollback")
        );
        return lastNodeInstId;
    }

    @Override
    public boolean nodeCanBeReclaim(String nodeInstId) {
        NodeInstance thisnode = nodeInstanceDao.getObjectById(nodeInstId);
        if (thisnode == null) {
            return false;
        }
        FlowInstance flow = flowInstanceDao.getObjectWithReferences(thisnode
                .getFlowInstId());
        if (flow == null) {
            return false;
        }
        // 流程状态被更改也算被操作了
        if (!"N".equals(flow.getInstState())) {
            return false;
        }
        int nns = 0;
        for (NodeInstance nextNode : flow.getFlowNodeInstances()) {
            if (thisnode.getNodeInstId().equals(nextNode.getPrevNodeInstId())) {
                nns++;
                if (!"N".equals(nextNode.getNodeState())) {
                    return false;
                }
            }
        }
        return nns > 0;
    }

    @Override
    public NodeInstance reclaimNode(String nodeInstId, String userCode) {
        NodeInstance thisnode = nodeInstanceDao.getObjectById(nodeInstId);
        if (thisnode == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.651.node_inst_not_found", nodeInstId));
        }
        FlowInstance flow = flowInstanceDao.getObjectWithReferences(thisnode
                .getFlowInstId());
        if (flow == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.652.flow_inst_not_found", thisnode.getFlowInstId()));
        }
        if(StringUtils.isBlank(userCode)){
            userCode = thisnode.getUserCode();
        }
        // 流程状态被更改也算被操作了
        if (!"N".equals(flow.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.654.flow_cant_reclaim"));
        }
        boolean canBeReclain = true;
        List<NodeInstance> nextNodes = new ArrayList<>();
        for (NodeInstance nextNode : flow.getFlowNodeInstances()) {
            if (thisnode.getNodeInstId().equals(nextNode.getPrevNodeInstId())) {
                if (!"N".equals(nextNode.getNodeState())) {
                    canBeReclain = false;
                    break;
                }
                nextNodes.add(nextNode);
            }
        }
        if(!canBeReclain){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.654.next_node_operated"));
        }
        if(nextNodes.isEmpty()){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.658.next_node_not_found_reclaim"));
        }
        Date updateTime = DatetimeOpt.currentUtilDate();
        for (NodeInstance nextNode : nextNodes) {
            nextNode.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
            nextNode.setLastUpdator(userCode);
            nextNode.setLastUpdateTime(updateTime);
            nodeInstanceDao.updateObject(nextNode);
        }
        NodeInstance nextNodeInst = flow.newNodeInstance();
        nextNodeInst.copyNotNullProperty(thisnode);
        nextNodeInst.setNodeInstId(UuidOpt.getUuidAsString32());
        nextNodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        nextNodeInst.setTaskAssigned(thisnode.getTaskAssigned());
        nextNodeInst.setLastUpdator(userCode);
        nextNodeInst.setLastUpdateTime(updateTime);

        flow.addNodeInstance(nextNodeInst);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        return nextNodeInst;
    }

    @Override
    public String forceCommit(String nodeInstId, UserInfo managerUser) {

        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return null;

        Date updateTime = DatetimeOpt.currentUtilDate();
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(nodeInst
                .getNodeId());
        if (transList == null || transList.isEmpty()) {
            //将节点的状态设置为已完成
            nodeInst.setLastUpdateTime(updateTime);
            nodeInst.setLastUpdator(managerUser.getUserCode());


            nodeInst.setNodeState(NodeInstance.NODE_STATE_FORCE);
            nodeInstanceDao.updateObject(nodeInst);

            FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
            OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                    managerUser.getUserCode(), nodeInst, "强制提交节点:" + nodeInstId, null);
            wfactlog.time(updateTime)
                    .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                    .method("updateNodeState");
            OperationLogCenter.log(wfactlog);
            return nodeInst.getRunToken().startsWith("R") ? "" : null;
        }

        if (transList.size() != 1) {
            return null;//正常流程节点都只有一个出口，这个其实无需判断
        }

        FlowTransition trans = transList.get(0);
        String nextCode = transList.get(0).getEndNodeId();
        NodeInfo nextNode = nodeInfoDao.getObjectById(nextCode);
        if (nextNode == null) {
            return null;
        }

        if (!NodeInfo.NODE_TYPE_OPT.equals(nextNode.getNodeType())) {
            return null;//只有正常的节点才能提交
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        SubmitOptOptions submitOptOptions = SubmitOptOptions.create();
        submitOptOptions.nodeInst(nodeInstId).user(nodeInst.getUserCode())
                .unit(nodeInst.getUnitCode());
        List<String> nextNodeInstId = flowExecutionService.submitOpt(submitOptOptions,
                WorkflowExecutionContext.builder()
                        .topUnit(flowInst == null ? null : flowInst.getTopUnit())
                        .applicationId(flowInst == null ? null : flowInst.getApplicationId())
                        .operator(managerUser).build());

        //创建节点提交日志 S:提交节点
        nodeInst.setNodeState(NodeInstance.NODE_STATE_FORCE);
        nodeInstanceDao.updateObject(nodeInst);
        OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                managerUser.getUserCode(), nodeInst, "强制提交节点:" + nodeInstId, null);
        wfactlog.time(updateTime)
                .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                .method("updateNodeState");
        OperationLogCenter.log(wfactlog);

        return StringBaseOpt.castObjectToString(nextNodeInstId);
    }

    @Override
    public NodeInstance reStartFlow(String flowInstId, UserInfo managerUser, Boolean force) {
        FlowInstance flowInstance = flowInstanceDao.getObjectWithReferences(flowInstId);
        if(flowInstance == null) return null;
        //如果不是强行拉回，需要判断是否流程最后提交人是自己
        if (!force) {
            if (!managerUser.getUserCode().equals(flowInstance.getLastUpdator())) {
                return null;
            }
        }
        NodeInstance startNodeInst = resetFlowToThisNode(
                flowInstance.fetchFirstNodeInstance() != null ? flowInstance.fetchFirstNodeInstance().getNodeInstId() : null,
                "O",
                managerUser);
        //退回首节点之后，删除流程变量
        flowVariableService.deleteFlowVariable(flowInstId, "", "");
        return startNodeInst;
    }

    @Override
    public NodeInstance resetFlowToThisNode(String nodeInstId, String closeNodeType, UserInfo managerUser) {

        NodeInstance thisNode = nodeInstanceDao.getObjectWithReferences(nodeInstId);
        if (thisNode == null) {
            return null;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(thisNode.getFlowInstId());
        if (flowInst == null) {
            return null;
        }
        // 当前节点状态必需不能为正常，如果是正常则没有必要重置
        if (NodeInstance.NODE_STATE_NORMAL.equals(thisNode.getNodeState())) {
            //先将流程实例的状态变为正常
            flowInst.setInstState(NodeInstance.NODE_STATE_NORMAL);
            flowInstanceDao.updateObject(flowInst);
            return null;
        }

        if(Strings.CS.equalsAny(thisNode.getNodeState(), NodeInstance.NODE_STATE_SUSPEND,
                NodeInstance.NODE_STATE_WAITE_SUBPROCESS, NodeInstance.NODE_STATE_PAUSE)){
            throw new ObjectException(I18nSupport.getMessage("workflow.654.node_cant_restart"));
        }

        NodeInfo nodedef = nodeInfoDao.getObjectById(thisNode.getNodeId());
        if(nodedef == null) return null;
        if (NodeInfo.NODE_TYPE_START.equals(nodedef.getNodeType())
                || NodeInfo.NODE_TYPE_END.equals(nodedef.getNodeType())) {
            // 不能设定到开始或者结束节点
            return null;
        }

        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if ("N,W,P,S".contains(nodeInst.getNodeState())
                    && (nodeInst.getNodeId().equals(thisNode.getNodeId()))
                    && nodeInst.getRunToken().equals(thisNode.getRunToken())) {
                // 已经有一个正在运行的相同节点实例，不能重置到该节点
                return null;

            }
        }

        flowInst.setInstState("N");
        // 将所有的下层正常节点都设置为 B 已回退
        String thisToken = thisNode.getRunToken();
        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            String currToken = nodeInst.getRunToken();
            if ("N,W,P,S".contains(nodeInst.getNodeState()) && ( "O".equals(closeNodeType) ||
                    ( currToken != null
                            && thisToken != null
                            && ( currToken.equals(thisToken)
                            || currToken.startsWith(thisToken + '.')
                            || thisToken.startsWith(currToken + '.')
                            || currToken.startsWith(thisToken + '.' + NodeInstance.RUN_TOKEN_ISOLATED)) ) )
            ) {
                if (NodeInstance.NODE_STATE_WAITE_SUBPROCESS.equals(nodeInst.getNodeState())
                        && StringUtils.isNotBlank(nodeInst.getSubFlowInstId())) { // 结束子流程
                    FlowInstance subFlowInst = flowInstanceDao
                            .getObjectById(nodeInst.getSubFlowInstId());
                    if (subFlowInst != null) {
                        subFlowInst.setLastUpdator(updateUser);
                        FlowOptUtils.endInstance(subFlowInst, FlowInstance.FLOW_STATE_FORCE,
                                updateUser, flowInstanceDao);
                        flowInstanceDao.updateObject(subFlowInst);
                    }
                }
                nodeInst.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
                // 设置最后更新时间和更新人
                nodeInst.setLastUpdator(updateUser);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInstanceDao.updateObject(nodeInst);
            }
        }
        // 创建新节点
        String lastNodeInstId = UuidOpt.getUuidAsString22();
        NodeInstance nextNodeInst = flowInst.newNodeInstance();
        nextNodeInst.copyNotNullProperty(thisNode);
        nextNodeInst.setNodeInstId(lastNodeInstId);
        nextNodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        nextNodeInst.setTaskAssigned(thisNode.getTaskAssigned());
        nextNodeInst.setLastUpdator(updateUser);
        nextNodeInst.setLastUpdateTime(updateTime);
        nextNodeInst.setCreateTime(updateTime);

        FlowInfo flowInfo = flowInfoDao.getFlowDefineById(flowInst.getFlowCode(), flowInst.getFlowVersion());
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(
                nextNodeInst, flowInstanceDao, flowInst, flowVariableDao,
                flowOrganizeService, flowTeamService, CreateFlowOptions.create());
        FlowOptUtils.calcNodeInstTimeLimit(nextNodeInst, nodedef.getTimeLimit(),
                flowInst, null, flowInfo, nodedef, varTrans, workCalendarManager);
        flowInst.addNodeInstance(nextNodeInst);
        flowInstanceDao.updateObject(flowInst);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                        updateUser, nextNodeInst, "重新运行节点：" + nodeInstId, nodedef)
                .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                .method("updateNodeInfo");
        OperationLogCenter.log(managerAct);
        return nextNodeInst;
    }

    @Override
    public NodeInstance createPrepNodeInst(String flowInstId, String curNodeInstId,
                                           String nodeCode, String createUser,
                                           String userCode, String unitCode) {

        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            logger.error("找不到流程实例：" + flowInstId);
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listNodeByNodecode(flowInst.getFlowCode(),
                flowInst.getFlowVersion(), nodeCode);

        if (nodeList == null || nodeList.isEmpty()) {
            return null;
        }
        if (nodeList.size() > 1) {
            logger.error("流程 " + flowInst.getFlowCode() + "（版本号" + flowInst.getFlowVersion()
                    + "）中对应环节代码为" + nodeCode + "的节点有多个，系统随机的创建一个，如有问题请和管理人员联系。");
        }
        String nodeId = nodeList.get(0).getNodeId();

        NodeInstance nodeInst = nodeInstanceDao.getObjectById(curNodeInstId);
        //必需存在且状态为正常 或者 暂停
        if (nodeInst == null || (!"N".equals(nodeInst.getNodeState()) && !"S".equals(nodeInst.getNodeState()))) {
            logger.error("找不到节点实例：" + curNodeInstId);
            return null;
        }
        if (nodeInst.getRunToken().contains(NodeInstance.RUN_TOKEN_ISOLATED)) {
            logger.error("游离节点不能创建前置节点：" + curNodeInstId + " token:" + nodeInst.getRunToken() + "。");
            return null;
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());
        NodeInfo nextNode = nodeInfoDao.getObjectById(nodeId);
        //获取上一个相同节点实例机构
        String lastNodeInstId = UuidOpt.getUuidAsString32();
        NodeInstance nextNodeInst = FlowOptUtils.createNodeInst(unitCode, createUser,
                flowInst, nodeInst, flowInfo, nextNode, null, null, workCalendarManager);
        nextNodeInst.setNodeInstId(lastNodeInstId);
        nextNodeInst.setPrevNodeInstId(curNodeInstId);
        nextNodeInst.setRunToken(nodeInst.getRunToken() + "." + NodeInstance.RUN_TOKEN_INSERT);
        nextNodeInst.setUserCode(userCode);
        nextNodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        nextNodeInst.setTransPath("");
        //等待前置节点提交
        nodeInst.setNodeState(NodeInstance.NODE_STATE_SUSPEND);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        nodeInstanceDao.updateObject(nodeInst);
        return nextNodeInst;
    }

    @Override
    public NodeInstance createIsolatedNodeInst(String flowInstId, String curNodeInstId,
                                               String nodeCode, String createUser,
                                               String userCode, String unitCode) {

        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listNodeByNodecode(flowInst.getFlowCode(),
                flowInst.getFlowVersion(), nodeCode);

        if (nodeList == null || nodeList.isEmpty()) {
            return null;
        }
        if (nodeList.size() > 1) {
            logger.error("流程 " + flowInst.getFlowCode() + "（版本号" + flowInst.getFlowVersion()
                    + "）中对应环节代码为" + nodeCode + "的节点有多个，系统随机的创建一个，如有问题请和管理人员联系。");
        }

        NodeInstance nodeInst = null;
        if (NODE_INST_ZERO.equals(curNodeInstId)) {
            nodeInst = new NodeInstance();
        } else {
            nodeInst = nodeInstanceDao.getObjectById(curNodeInstId);
        }
        //必需存在且状态为正常 或者 暂停
        if (nodeInst == null) {
            logger.error("找不到节点实例：{}", curNodeInstId);
            return null;
        }
        String nodeId = nodeList.get(0).getNodeId();

        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());

        NodeInfo nextNode = nodeInfoDao.getObjectById(nodeId);
        //获取上一个相同节点实例机构
        String lastNodeInstId = UuidOpt.getUuidAsString32();
        NodeInstance nextNodeInst = FlowOptUtils.createNodeInst(unitCode, createUser, flowInst,
                nodeInst, flowInfo, nextNode, null, null, workCalendarManager);
        nextNodeInst.setNodeInstId(lastNodeInstId);
        nextNodeInst.setPrevNodeInstId(curNodeInstId);
        nextNodeInst.setRunToken(nodeInst.getRunToken() + "." + NodeInstance.RUN_TOKEN_ISOLATED);
        nextNodeInst.setUserCode(userCode);
        nextNodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        nextNodeInst.setTransPath("");
        nodeInstanceDao.saveNewObject(nextNodeInst);
        return nextNodeInst;
    }

    @Override
    public NodeInstance duplicateMultiNodeInst(String flowInstId, String multiNodeCode, String createUser,
                                               String userCode, String unitCode) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listNodeByNodecode(flowInst.getFlowCode(),
                flowInst.getFlowVersion(), multiNodeCode);

        if (nodeList == null || nodeList.isEmpty()) {
            return null;
        }

        flowInstanceDao.fetchObjectReference(flowInst, "flowNodeInstances");
        List<NodeInstance> activeNodes = flowInst.getActiveNodeInstances();
        if (activeNodes == null || activeNodes.isEmpty()) {
            return null;
        }
        for (NodeInstance inst : activeNodes) {
            //通过令牌 check node in loop
            int dotPos = inst.getRunToken().lastIndexOf('.');
            int loopInd = -1;
            if (dotPos > 0) {
                String ind = inst.getRunToken().substring(dotPos + 1);
                if (StringRegularOpt.isDigit(ind)) {
                    loopInd = NumberBaseOpt.parseInteger(ind, -1);
                }
            }
            if (loopInd >= 0) {
                for (NodeInfo node : nodeList) {
                    if (Strings.CS.equals(node.getNodeId(), inst.getNodeId())) {
                        // 找到了对应的 节点，复制这个节点
                        String lastNodeInstId = UuidOpt.getUuidAsString32();
                        NodeInstance nextNodeInst = new NodeInstance();
                        nextNodeInst.copy(inst);
                        nextNodeInst.setNodeInstId(lastNodeInstId);
                        nextNodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
                        nextNodeInst.setUserCode(userCode);
                        nextNodeInst.setUnitCode(unitCode);
                        nextNodeInst.setLastUpdator(createUser);
                        nextNodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                        nextNodeInst.setDeadlineTime(nextNodeInst.getDeadlineTime());
                        nextNodeInst.setWarningTime(nextNodeInst.getWarningTime());
                        int tokenInd = flowInst.fetchTheMaxMultiNodeTokenInd(node.getNodeId()) + 1;
                        nextNodeInst.setRunToken(inst.getRunToken().substring(0, dotPos) + "." + tokenInd);
                        nodeInstanceDao.saveNewObject(nextNodeInst);
                        return nextNodeInst;
                    }
                }
            }
        }
        return null;
    }
}
