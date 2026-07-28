package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.*;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableTranslate;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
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

@Service
@Transactional
public class FlowEngineImpl implements FlowEngine {

    private static final Logger logger = LoggerFactory.getLogger(FlowEngineImpl.class);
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
    private FlowWarningDao flowWarningDao;
    @Autowired
    private  FlowStageDao flowStageDao;
    @Autowired
    private WorkCalendarManager workCalendarManager;
    @Autowired
    private FlowInstManager flowInstManager;
    @Autowired
    private FlowRoutingService flowRoutingService;
    @Autowired
    private FlowAssigneeResolver flowAssigneeResolver;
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


    /**
     * 创建流程实例或子流程实例
     *
     * @param options     NewFlowInstanceOptions   流程编码
     *                    param nodeInstId 节点实例编号 ,节点编号不为0表示为子流程
     *                    param userCode   用户编码
     *                    param unitCode   机构编码
     * @return FlowInstance
     */
    @Override
    public FlowInstance createInstance(CreateFlowOptions options, WorkflowExecutionContext context) {
        if (options == null || StringUtils.isBlank(options.getFlowCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程代码不能为空");
        }
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流执行上下文不能为空");
        }
        logger.info("工作流创建流程 flowCode={}, topUnit={}, operator={}, correlationId={}",
            options.getFlowCode(), context.getTopUnit(),
            context.getOperator() == null ? null : context.getOperator().getUserCode(),
            context.getCorrelationId());
        // 归属字段由可信上下文强制派生，调用方无法通过 options 注入
        options.setTopUnit(context.requireTopUnit());
        if (context.getOperator() != null) {
            options.setSessionUser(context.getOperator());
        }
        if (context.getLocale() != null) {
            options.setClientLocale(context.getLocale());
        }
        if (context.getLoginInfo() != null) {
            options.setLoginInfo(context.getLoginInfo());
        }
        int flowVersion = options.getFlowVersion() == null || options.getFlowVersion() < 1
            ? flowInfoDao.getLastVersion(options.getFlowCode()) : options.getFlowVersion();
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(options.getFlowCode(), flowVersion);
        if (flowInfo == null) {
            throw new ObjectException(WorkflowException.FlowDefineError,
                getI18nMessage("error.604.flow_not_found", options.getClientLocale(), options.getFlowCode()));
        }
        // 校验可信租户与流程定义租户一致
        if (!StringUtils.equals(options.getTopUnit(), flowInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程租户与当前执行租户不一致");
        }
        options.setFlowVersion(flowVersion);
        //查询重复的流程
        HashMap<String, Object> conditions = new HashMap<>(8);
        conditions.put("flowCode", options.getFlowCode());
        conditions.put("instState", "N");
        conditions.put("topUnit", options.getTopUnit());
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
            instance = flowExecutionService.createInstanceInside(options, new ObjectTranslate(
                    CollectionsOpt.unionTwoMap(
                            options.getVariables(), options.getGlobalVariables())));
        }
        // 记录日志
        return instance;
    }


    @Override
    public FlowInstance getFlowInstById(String flowInstId) {
        return flowInstanceDao.getObjectWithReferences(flowInstId);
    }

    @Override
    public List<FlowInstance> listAllFlowInstByOptTag(String flowOptTag) {
        return flowInstanceDao.listAllFlowInstByOptTag(flowOptTag);
    }

    @Override
    public void updateFlowInstModuleInfo(String flowInstId, String flowOptName, String flowOptTag) {
        flowInstanceDao.updateFlowInstModuleInfo(flowInstId, flowOptName, flowOptTag);
    }

    /**
     * 设置节点实例参数
     *
     * @param nodeInstId 节点实例id
     * @param nodeParam  节点实例参数
     */
    @Override
    public void updateNodeInstanceParam(String nodeInstId, String nodeParam) {
        nodeInstanceDao.updateNodeInstParam(nodeInstId, nodeParam);
    }

    /**
     * 针对 抢先类别的 节点， 锁定任务，这个任务后续只能由 他来做
     *
     * @param nodeInstId 节点实例id
     * @param userCode   用户
     */
    @Override
    public void lockNodeTask(String nodeInstId, String userCode) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if(nodeInst == null) return;
        if (!NodeInstance.TASK_ASSIGN_TYPE_STATIC.equals(nodeInst.getTaskAssigned())) {
            NodeInfo node = nodeInfoDao.getObjectById(nodeInst.getNodeId());
            //B: 动态分配
            if (NodeInfo.OPT_RUN_TYPE_DYNAMIC.equals(node.getOptType())) {
                nodeInst.setUserCode(userCode);
                nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
                nodeInstanceDao.updateObject(nodeInst);
            }
        }
    }

    @Override
    public void updateFlowInstParentNode(String flowInstId, String parentFlowInstId,
                                         String parentNodeInstId) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return;
        }
        flowInst.setPreInstId(parentFlowInstId);
        flowInst.setPreNodeInstId(parentNodeInstId);
        flowInstanceDao.updateObject(flowInst);
    }


    /**
     * 列举当前流程可以创建的所有节点
     *
     * @param flowInstId 流程实例代码
     * @return Map 节点代码， 节点名称
     */
    @Override
    public Map<String, String> listFlowNodeForCreate(String flowInstId) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("flowCode", flowInst.getFlowCode(),
                        "version", flowInst.getFlowVersion()));
        Map<String, String> nodes = new HashMap<>();
        for (NodeInfo node : nodeList) {
            if (StringUtils.isNotBlank(node.getNodeCode())) {
                nodes.put(node.getNodeCode(), node.getNodeName());
            }
        }
        return nodes;
    }

    @Override
    public List<NodeInstance> listNodeInstanceByNodeCode(String flowInstId, String nodeCode) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return null;
        }
        List<NodeInfo> nodeList = nodeInfoDao.listNodeByNodecode(flowInst.getFlowCode(),
                flowInst.getFlowVersion(), nodeCode);
        if (nodeList == null) {
            return null;
        }
        List<NodeInstance> nodeInstList = new ArrayList<>();
        for (NodeInfo node : nodeList) {
            nodeInstList.addAll(
                    flowInst.getAllNodeInstancesByNodeid(node.getNodeId()));
        }
        return nodeInstList;
    }

    @Override
    public FlowStage getFlowStageByNodeInstId(String nodeInstId) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return null;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            return null;
        }
        flowInstanceDao.fetchObjectReference(flowInst, "flowStages");
        NodeInfo nodeInfo = nodeInfoDao.getObjectById(nodeInst.getNodeId());
        if (nodeInfo == null) {
            return null;
        }
        return flowInst.getFlowStageByCode(nodeInfo.getStageCode());
    }

    @Override
    public NodeInstance getNodeInstById(String nodeInstId) {
        return nodeInstanceDao.getObjectById(nodeInstId);
    }



    /**
     * 返回下一步节点的节点实例ID
     *
     * @param options 当前节点实例编号
     * @return 节点实例编号列表
     */
    @Override
    public List<String> submitOpt(SubmitOptOptions options, WorkflowExecutionContext context) {
        if (options == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "提交流程选项不能为空");
        }
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流执行上下文不能为空");
        }
        logger.info("工作流提交节点 nodeInstId={}, topUnit={}, operator={}, correlationId={}",
            options.getNodeInstId(), context.getTopUnit(),
            context.getOperator() == null ? null : context.getOperator().getUserCode(),
            context.getCorrelationId());
        // 归属字段由可信上下文强制派生，调用方无法通过 options 注入
        options.setTopUnit(context.requireTopUnit());
        if (context.getOperator() != null) {
            options.setSessionUser(context.getOperator());
        }
        if (context.getLocale() != null) {
            options.setClientLocale(context.getLocale());
        }
        if (context.getLoginInfo() != null) {
            options.setLoginInfo(context.getLoginInfo());
        }
        return flowExecutionService.submitOptInside(options,
                new ObjectTranslate(
                        CollectionsOpt.unionTwoMap(
                                options.getVariables(), options.getGlobalVariables())), true, true, false);
    }


    /**
     * 关闭本节点分支以外的其他分支的所有节点,特指和本节点平行的分支，就是同一个父类令牌的分支
     *
     * @param nodeInstId  当前活动节点
     * @param optUserCode 操作人员
     */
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

    /**
     * 将流程回滚到上一个节点，如果是汇聚节点则不能回滚（暂不支持），如果是并行分支节点需要管理员配合挂起落空的节点
     * 暂时忽略流程的状态，但是要判断节点的状态，只有正在运行的节点（状态为N）才可以回退
     *
     * @return >0：新节点的ID,-1 找不到节点，-2找不到流程 -3 找不到上一个节点 -4 上一个流程为子流程 不允许回退 -5
     * 本节点为汇聚节点不允许回退
     * <p>
     * 新增子流程退回父流程的方法
     */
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

    /**
     * 如果后续节点是 自动运行 和哑元 节点，节点被操作的判断将会误判
     */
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

    /**
     * 目前只能提交直接向下流转的节点，暂不支持分支节点，也不支持下一个节点是汇聚类型的流转,机构自动继承上个节点的机构 强行流转无法自动运行
     * 机构和权限表达式，所以新的节点可能没有人能够对其进行操作，必需要配合任务管理来指定到具体的人
     */
    @Override
    public String forceCommit(String nodeInstId, UserInfo managerUser) {

        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return null;

        Date updateTime = DatetimeOpt.currentUtilDate();
        List<FlowTransition> transList = flowTransitionDao.getNodeTrans(nodeInst
                .getNodeId());
        if (transList == null || transList.isEmpty()) {
            //if(nodeInst.getRunToken().startsWith("R")){
            //log.info("游离节点:" + nodeInstId);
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
                    .method("updateNodeState");//.loginIp(managerUser.getLoginIp());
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
        List<String> nextNodeInstId = submitOpt(submitOptOptions,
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
                .method("updateNodeState");//.loginIp(managerUser.getLoginIp());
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
        NodeInstance startNodeInst = this.resetFlowToThisNode(
                flowInstance.fetchFirstNodeInstance() != null ? flowInstance.fetchFirstNodeInstance().getNodeInstId() : null,
                "O",
                managerUser);
        //退回首节点之后，删除流程变量
        flowInstManager.deleteFlowVariable(flowInstId, "", "");
        return startNodeInst;
    }


    /**
     * 从这个节点重新运行该流程，包括已经结束的流程
     * @param nodeInstId     节点实例id
     * @param closeNodeType  A ： auto自动，就是现在这个， N ： none 一个也不关闭，相当于新建一个， O ：others 关闭所有其他的节点
     * @param managerUser 管理人员代码
     * @return 新的节点实例
     */
    @Override
    public NodeInstance resetFlowToThisNode(String nodeInstId, String closeNodeType, UserInfo managerUser) {

        NodeInstance thisNode = nodeInstanceDao.getObjectWithReferences(nodeInstId);
        if (thisNode == null) {
            return null;
        }
//      return -1;//d大小于
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(thisNode.getFlowInstId());
        if (flowInst == null) {
            return null;
        }
//      return -2;//d大小于
        // 当前节点状态必需不能为正常，如果是正常则没有必要重置
        if (NodeInstance.NODE_STATE_NORMAL.equals(thisNode.getNodeState())) {
            //先将流程实例的状态变为正常
            flowInst.setInstState(NodeInstance.NODE_STATE_NORMAL);
            flowInstanceDao.updateObject(flowInst);
            return null;
//            return -6;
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
//            return -5;//大小于
        }

        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if ("N,W,P,S".contains(nodeInst.getNodeState())
                    && (nodeInst.getNodeId().equals(thisNode.getNodeId()))
                    && nodeInst.getRunToken().equals(thisNode.getRunToken())) {
                // 已经有一个正在运行的相同节点实例，不能重置到该节点
//                return -6;//大小于
                return null;

            }
        }

        flowInst.setInstState("N");
        // 将所有的下层正常节点都设置为 B 已回退
        String thisToken = thisNode.getRunToken();
        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        //String loginIp = managerUser != null ? managerUser.getLoginIp() : "";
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
                        //更新子流程下的所有消息为已办
                        //FlowOptUtils.sendFinishMsg(subFlowInst.getFlowInstId(), managerUser.getUserCode());
                    }
                }
                nodeInst.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
                // 设置最后更新时间和更新人
                nodeInst.setLastUpdator(updateUser);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInstanceDao.updateObject(nodeInst);
                //更新消息为已办
                // FlowOptUtils.sendMsg(nodeInst.getNodeInstId(), null, managerUser.getUserCode());
            }
        }
        /* thisNode.setNodeState(NodeInstance.NODE_STATE_ROLLBACK);
        // 设置最后更新时间和更新人
        thisNode.setLastUpdateUser(managerUser.getUserCode());
        thisNode.setLastUpdateTime(updateTime);
        nodeInstanceDao.updateObject(thisNode);
        */
        // 创建新节点
        String lastNodeInstId = UuidOpt.getUuidAsString22();
//        String lastNodeInstId = nodeInstanceDao.getNextNodeInstId();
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
                nextNodeInst, flowInstanceDao, flowInst, flowVariableDao, flowInstManager, CreateFlowOptions.create());
        FlowOptUtils.calcNodeInstTimeLimit(nextNodeInst, nodedef.getTimeLimit(),
                flowInst, null, flowInfo, nodedef, varTrans, workCalendarManager);
        flowInst.addNodeInstance(nextNodeInst);
        flowInstanceDao.updateObject(flowInst);
        nodeInstanceDao.saveNewObject(nextNodeInst);
        //FlowOptUtils.sendMsg("", nextNodeInsts, managerUser.getUserCode());
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                        updateUser, nextNodeInst, "重新运行节点：" + nodeInstId, nodedef)
                .application(flowInst.getApplicationId()).module(flowInst.getModuleId())
                .method("updateNodeInfo");//.loginIp(loginIp);
        OperationLogCenter.log(managerAct);
        return nextNodeInst;
    }


    private Set<NodeInfo> viewRouterNextNodeInside(
            FlowInstance flowInst,
            NodeInstance preNodeInst,
            NodeInfo currNode, FlowOptParamOptions options, FlowVariableTranslate varTrans) {
        Set<NodeInfo> nextNodes = new HashSet<>();
        Set<FlowTransition> trans = flowRoutingService.selectTransitions(flowInst,
                preNodeInst, preNodeInst.getRunToken(), currNode, options, varTrans);

        for (FlowTransition tran : trans) {
            NodeInfo tempNode = nodeInfoDao.getObjectById(tran.getEndNodeId());
            if(tempNode == null) continue;
            if (NodeInfo.NODE_TYPE_OPT.equals(tempNode.getNodeType())) {
                nextNodes.add(tempNode);
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(tempNode.getNodeType())) {
                nextNodes.addAll(
                        viewRouterNextNodeInside(flowInst,
                                preNodeInst, tempNode, options, varTrans));
            }
        }
        return nextNodes;
    }

    private FlowInstance getFlowInstanceWithNodeInfo(String flowInstId) {
        FlowInstance flowInstance = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInstance != null) {
            if (flowInstance.getFlowNodeInstances() != null) {
                for (NodeInstance nodeInstance : flowInstance.getFlowNodeInstances()) {
                    NodeInfo node = nodeInfoDao.getObjectById(nodeInstance.getNodeId());
                    if (node != null) {
                        nodeInstance.setNodeName(node.getNodeName());
                    }
                    nodeInstance.setFlowOptName(flowInstance.getFlowOptName());
                    nodeInstance.setFlowOptId(flowInstance.getFlowOptId());
                }
            }
        }
        return flowInstance;
    }

    @Override
    public Set<NodeInfo> viewNextNode(SubmitOptOptions options) {
        //根据上级节点实例编号获取节点所在父流程实例信息
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(options.getNodeInstId());
        if (nodeInst == null) {
            logger.error("找不到节点实例：" + options.getNodeInstId());
            return null;
        }
        FlowInstance flowInst = getFlowInstanceWithNodeInfo(nodeInst.getFlowInstId());
        if (flowInst == null) {
            logger.error("找不到流程实例：" + nodeInst.getFlowInstId());
            return null;
        }

        NodeInfo currNode = nodeInfoDao.getObjectById(nodeInst.getNodeId());
        Set<NodeInfo> nextNodes = new HashSet<>();
        NodeInfo nextNode = flowRoutingService.selectNextNodeByNodeId(currNode.getNodeId());
        if (nextNode != null) {
            if (NodeInfo.NODE_TYPE_OPT.equals(nextNode.getNodeType())) {
                nextNodes.add(nextNode);
            } else if (NodeInfo.NODE_TYPE_ROUTE.equals(nextNode.getNodeType())) {
                FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                        nodeInst, flowInstanceDao, flowInst, flowVariableDao, flowInstManager, null);
                // 分支节点的条件
                VariableTranslate varTrans = new ObjectTranslate(
                        CollectionsOpt.unionTwoMap(options.getVariables(), options.getGlobalVariables()));
                flowVarTrans.setFlowVarTrans(varTrans);
                nextNodes = viewRouterNextNodeInside(flowInst, nodeInst, nextNode, options, flowVarTrans);
            }
        }
        return nextNodes;
    }

    @Override
    public Set<String> viewNextNodeOperator(String nextNodeId, SubmitOptOptions options) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(options.getNodeInstId());
        if (nodeInst == null) {
            logger.error("找不到节点实例：" + options.getNodeInstId());
            return null;
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if (flowInst == null) {
            logger.error("找不到流程实例：" + nodeInst.getFlowInstId());
            return null;
        }

        //判断是否为 结束节点 A:开始 B:首节点 C:一般 D:分支 E:汇聚 F结束
        NodeInfo nextNode = nodeInfoDao.getObjectById(nextNodeId);
        //判断是否为子流程 A:一般 B:抢先机制 C:多人操作 S:子流程
        if (!NodeInfo.NODE_TYPE_SUBFLOW.equals(nextNode.getNodeType())) {
            FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
                    nodeInst, flowInstanceDao, flowInst, flowVariableDao, flowInstManager, null);
            VariableTranslate varTrans = new ObjectTranslate(
                    CollectionsOpt.unionTwoMap(options.getVariables(), options.getGlobalVariables()));
            flowVarTrans.setFlowVarTrans(varTrans);

            LeftRightPair<Set<String>, Set<String>> unitAndUser =
                    flowAssigneeResolver.calcNodeUnitAndOperator(flowInst, nodeInst, nodeInst.getRunToken(),
                            nextNode, SubmitOptOptions.create().user(options.getUserCode()).unit(options.getUnitCode()),
                            flowVarTrans);

            return unitAndUser.getRight();
        }

        return new HashSet<>();
    }

    /**
     * 加签,并指定到人
     * <p>
     * 用户手动创建一个节点实例，当前节点实例挂起，等这个新建的节点实例运行完提交时，当前节点实例继续运行.
     * 同一个节点可以创建多个前置节点，当所有的前置节点都执行提交后，现有的节点才被唤醒
     *
     * @param flowInstId    流程实例号
     * @param curNodeInstId 当前节点实例号
     * @param nodeCode      节点环节代码，这个节点在这个流程中必需唯一
     * @param userCode      指定用户
     * @param unitCode      指定机构
     * @return 节点实例
     */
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


    /**
     * 创建孤立节点  知会、关注
     * <p>
     * 用户手动创建一个节点实例，当前节点实例挂起，等这个新建的节点实例运行完提交时，当前节点实例继续运行.
     * 同一个节点可以创建多个前置节点，当所有的前置节点都执行提交后，现有的节点才被唤醒
     *
     * @param flowInstId    流程实例号
     * @param curNodeInstId 当前节点实例号
     * @param nodeCode      节点环节代码，这个节点在这个流程中必需唯一
     * @param userCode      指定用户
     * @param createUser    创建用户
     * @param unitCode      指定机构
     * @return 节点实例
     */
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

    @Override
    public List<FlowWarning> listFlowWarning(Map<String, Object> filterMap,
                                             PageDesc pageDesc) {
        return new ArrayList<>(
                flowWarningDao.listObjectsByProperties(filterMap, pageDesc));
    }

    @Override
    public List<FlowWarning> listFlowWarningByInst(String flowInstId,
                                                   PageDesc pageDesc) {
        return new ArrayList<>(
                flowWarningDao.listFlowWarningByInst(flowInstId, pageDesc));
    }

    @Override
    public List<FlowWarning> listFlowWarningByNodeInst(String nodeInstId,
                                                       PageDesc pageDesc) {
        return new ArrayList<>(
                flowWarningDao.listFlowWarningByNodeInst(nodeInstId, pageDesc));
    }

    @Override
    public List<FlowWarning> listFlowWarningByWarningCode(String warningCode,
                                                          PageDesc pageDesc) {
        return new ArrayList<>(
                flowWarningDao.listFlowWarningByWarningCode(warningCode, pageDesc));
    }


}
