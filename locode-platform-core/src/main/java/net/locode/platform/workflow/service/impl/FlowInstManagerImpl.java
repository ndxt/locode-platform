package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowQueryType;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowInstManager;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 流程管理业务实现类
 *
 * @author codefan@sina.com
 * @version 2.0
 */
@Service
@Transactional
public class FlowInstManagerImpl implements FlowInstManager {
    private final static Logger logger = LoggerFactory.getLogger(FlowInstManagerImpl.class);
    private static final Set<String> MANAGED_FLOW_STATES = Set.of(
        FlowInstance.FLOW_STATE_NORMAL,
        FlowInstance.FLOW_STATE_PAUSE,
        FlowInstance.FLOW_STATE_COMPLETE,
        FlowInstance.FLOW_STATE_FORCE);
    private static final Set<String> MANAGED_NODE_STATES = Set.of(
        NodeInstance.NODE_STATE_NORMAL,
        NodeInstance.NODE_STATE_PAUSE,
        NodeInstance.NODE_STATE_COMPLETE,
        NodeInstance.NODE_STATE_FORCE);

    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;
    @Autowired
    NodeInfoDao flowNodeDao;
    @Autowired
    FlowInfoDao flowInfoDao;
    @Autowired
    FlowStageDao flowStageDao;
    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;
    @Autowired
    private FlowOrganizeDao flowOrganizeDao;
    @Autowired
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowWarningDao flowWarningDao;
    @Autowired
    private FlowEventDao flowEventDao;
    @Autowired
    private WorkCalendarManager workDayManager;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired(required = false)
    private OperationLogWriter optLogManager;

    /**
     * 查看工作流程实例状态或进度
     */
    @Override
    public Map<String, Object> viewFlowInstance(String flowInstId) {
        FlowInstance wfInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        FlowInfo wfDef = flowInfoDao.getFlowDefineWithReferencesById(wfInst.getFlowCode(), wfInst.getFlowVersion());
        Map<String, String> nodeState = new HashMap<>();
        Map<String, Integer> nodeInstCount = new HashMap<>();
        Map<String, NodeInfo> nodeMap = new HashMap<>();
        Map<String, String> transState = new HashMap<>();
        Map<String, FlowTransition> transMap = new HashMap<>();
        List<NodeInfo> nodeSet = wfDef.getNodeList();
        boolean findTran = true;
        String benginNodeId = "";
        String endNodeID = "";
        for (NodeInfo node : nodeSet) {
            nodeState.put(node.getNodeId(), "ready");
            if (node.getNodeType().equals(NodeInfo.NODE_TYPE_START)) {
                nodeState.put(node.getNodeId(), "complete");
                benginNodeId = node.getNodeId();
            } else if (node.getNodeType().equals(NodeInfo.NODE_TYPE_END)) {
                endNodeID = node.getNodeId();
            }
            nodeInstCount.put(node.getNodeId(), 0);
            nodeMap.put(node.getNodeId(), node);
        }
        //System.out.println(benginNodeId);
        //flowDefDao.fetchObjectReferences(wfDef);
        List<FlowTransition> transSet = wfDef.getTransList();
        for (FlowTransition trans : transSet) {
            //首节点必然通过
            if (trans.getStartNodeId().equals(benginNodeId)) {
                transState.put(String.valueOf(trans.getTransId()), "1");
            } else {
                transState.put(String.valueOf(trans.getTransId()), "-1");
            }
            transMap.put(String.valueOf(trans.getTransId()), trans);
        }
        //flowInstanceDao.fetchObjectReferences(wfInst);
        List<NodeInstance> nodeInstSet = wfInst.getFlowNodeInstances();
        List<NodeInstance> completeNodeSet = new ArrayList<>();
        List<FlowTransition> completeTrans = new ArrayList<>();
        for (NodeInstance nodeInst : nodeInstSet) {
            if (nodeInst.getNodeState().equals("N")
                || nodeInst.getNodeState().equals("W")) {
                nodeState.put(nodeInst.getNodeId(), "waiting");
            } else {
                String ns = nodeState.get(nodeInst.getNodeId());
                if (nodeInst.getNodeState().equals("P") && !"waiting".equals(ns)) {
                    nodeState.put(nodeInst.getNodeId(), "suspend");
                }
                if ("ready".equals(ns)) {
                    if (nodeInst.getNodeState().equals("F")) {
                        nodeState.put(nodeInst.getNodeId(), "suspend");
                    } else if (nodeInst.getNodeState().equals("C")) {
                        if (nodeInst.getNodeId().equals(endNodeID)) {
                            findTran = false;
                        }
                        nodeState.put(nodeInst.getNodeId(), "complete");
                        completeNodeSet.add(nodeInst);
                    }
                }
                //流程被退回后 被看作是 已经被强制结束
                if ("B".equals(nodeInst.getNodeState())) {
                    nodeState.put(nodeInst.getNodeId(), "suspend");
                }
                //节点状态等于C，被看作 节点已经完成
                if ("C".equals(nodeInst.getNodeState())) {
                    nodeState.put(nodeInst.getNodeId(), "complete");
                }
            }
            Integer nc = nodeInstCount.get(nodeInst.getNodeId());
            nodeInstCount.put(nodeInst.getNodeId(), (nc == null) ? 1 : nc + 1);

            String transPath = nodeInst.getTransPath();
            if (transPath == null && nodeInstSet.size() > 1) {
                continue;
            }
            if (StringUtils.isNotBlank(transPath)) {
                String[] transs = transPath.split(",");
                for (String strTransId : transs) {
                    transState.put(strTransId, "1");
                    FlowTransition trans = transMap.get(strTransId);
                    completeTrans.add(trans);
                    if (trans != null) {
                        NodeInfo node = nodeMap.get(trans.getStartNodeId());
                        if (node != null && NodeInfo.NODE_TYPE_ROUTE.equals(node.getNodeType())) {
                            nodeState.put(trans.getStartNodeId(), "complete");
                            //nc = nodeInstCount.get(trans.getStartNodeId());
                            //nodeInstCount.put(trans.getStartNodeId(), (nc==null)?1:nc+1);
                        }
                        node = nodeMap.get(trans.getEndNodeId());
                        if (node != null && NodeInfo.NODE_TYPE_ROUTE.equals(node.getNodeType())) {
                            nodeState.put(trans.getEndNodeId(), "complete");
                            nc = nodeInstCount.get(trans.getEndNodeId());
                            nodeInstCount.put(trans.getEndNodeId(), (nc == null) ? 1 : nc + 1);
                        }
                    }
                }
            }
            //由于没有办结节点生成，所以最后一条线需要寻找最后一个节点，根据线的startnodeid来判断
            //这里需要判断最后一个节点是路由节点的情况
            if (findTran) {
                //循环所有的线
                for (FlowTransition trans : transSet) {
                    if (nodeInst.getNodeId().equals(trans.getStartNodeId()) && trans.getEndNodeId().equals(endNodeID) && "C".equals(wfInst.getInstState())) {
                        //如果流程结束,那么最后一条线要自动画上
                        transState.put(String.valueOf(trans.getTransId()), "1");
                        findTran = false;
                        break;
                    }
                }
            }
        }
        //判断最后的节点和线是否已经找到
        if (findTran) {
            //如果办结节点之前的是路由节点，找到其节点、线集合
            List<Map<NodeInfo, FlowTransition>> finalTrans = new ArrayList<>();
            for (FlowTransition trans : transSet) {
                if (trans.getEndNodeId().equals(endNodeID)
                    && "C".equals(wfInst.getInstState())) {
                    //第一次循环找到办结节点前面的路由节点
                    //循环所有的节点定义
                    for (NodeInfo node : nodeSet) {
                        if (trans.getStartNodeId().equals(node.getNodeId())) {
                            //如果最后一个节点之前的节点是路由节点
                            if (NodeInfo.NODE_TYPE_ROUTE.equals(node.getNodeType())) {
                                Map<NodeInfo, FlowTransition> map = new HashMap<>();
                                map.put(node, trans);
                                finalTrans.add(map);
                                break;
                            }
                        }
                    }
                }
            }
            //找到路由节点之后，寻找路由节点的上一条线
            if (!finalTrans.isEmpty()) {
                loop:
                //循环路由节点和线
                for (Map<NodeInfo, FlowTransition> map : finalTrans) {
                    //循环节点node
                    for (NodeInfo no : map.keySet()) {
                        //循环已办结的节点
                        for (NodeInstance ni : completeNodeSet) {
                            //判断已办结节点和路由节点的关系,找到已办结节点和路由的连接线，确定哪一个路由是真正完成的
                            for (FlowTransition trans : transSet) {
                                //如果连接线的开始等于已完成节点，结束等于路由节点，判断这个连接线完成，路由节点完成
                                if (trans.getStartNodeId().equals(ni.getNodeId())
                                    && trans.getEndNodeId().equals(no.getNodeId())) {
                                    //如果有已完成的线，查找一下已完成的所有线的开始节点是否有跟我们上面查出来的有重复
                                    //有重复的话说明矛盾，并不是我们要的结果
                                    if (!completeTrans.isEmpty()) {
                                        boolean trueTrans = true;
                                        for (FlowTransition tr : completeTrans) {
                                            //添加结束节点的判断，如果结束节点不重复
                                            //那么说明并不冲突矛盾，因为存在同一节点路由经过不同流转得情况
                                            //问题在于结束节点没有准确找到，可以根据节点次数来判断
                                            if (trans.getStartNodeId().equals(tr.getStartNodeId())
                                                && (!trans.getEndNodeId().equals(tr.getEndNodeId())
                                                || trans.getEndNodeId().equals(endNodeID))) {
                                                trueTrans = false;
                                            }
                                        }
                                        if (trueTrans) {
                                            transState.put(String.valueOf(trans.getTransId()), "1");
                                            transState.put(String.valueOf(map.get(no).getTransId()), "1");
                                            nodeState.put(no.getNodeId(), "complete");
                                            findTran = false;
                                            break loop;
                                        }
                                    } else {
                                        //如果没有已完成的线，那么找到的这个线就是需要标记完成的线
                                        transState.put(String.valueOf(trans.getTransId()), "1");
                                        transState.put(String.valueOf(map.get(no).getTransId()), "1");
                                        nodeState.put(no.getNodeId(), "complete");
                                        findTran = false;
                                        break loop;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        List<Map<String, Object>> nodes = new ArrayList<>();
        for (Map.Entry<String, String> ns : nodeState.entrySet()) {
            nodes.add(CollectionsOpt.createHashMap("id", ns.getKey(),
                "inststate", ns.getValue(), "instcount", nodeInstCount.get(ns.getKey())));
        }
        List<Map<String, Object>> steps = new ArrayList<>();
        for (Map.Entry<String, String> ts : transState.entrySet()) {
            steps.add(CollectionsOpt.createHashMap("id", ts.getKey(),
                "inststate", ts.getValue()));
        }
        return CollectionsOpt.createHashMap("nodes", nodes, "steps", steps);
    }


    /**
     * 更新流程实例状态，同时需更新所有节点实例状态
     * TODO 需要更新 pause_time 恢复的时候自动延长计时，这个需要论证业务上是否可行
     *
     * @param flowInstId 实例编号
     * @param state      N 正常/  C 完成/ P 暂停  挂起  / F 因为流程强行结束二结束 /
     * @param managerUser   操作用户
     */
    private int updateInstanceState(String flowInstId, String state, UserInfo managerUser,
                                    String admindesc) {

        if (!MANAGED_FLOW_STATES.contains(state)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程状态不正确: " + state);
        }

        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程实例不存在: " + flowInstId);
        }
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        Date updateTime = DatetimeOpt.currentUtilDate();
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);

        String actionDesc = "U";
        if (FlowInstance.FLOW_STATE_PAUSE.equals(state) && FlowInstance.FLOW_STATE_NORMAL.equals(flowInst.getInstState())) {
            flowInst.setInstState(state);
            //TODO 同时 挂起计时
            actionDesc = "挂起流程；";
        }
        // 只能结束未完成的流程
        else if (FlowInstance.FLOW_STATE_FORCE.equals(state) && !FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState())
            && !FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            actionDesc = "强制结束流程；";
        }
            // 只能挂起正常的流程
        else if (FlowInstance.FLOW_STATE_NORMAL.equals(state)
            && FlowInstance.FLOW_STATE_PAUSE.equals(flowInst.getInstState())) {
            //TODO 同时 恢复计时
            actionDesc = "唤醒流程；";
        }
        // 不正确的操作
        if ("U".equals(actionDesc)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不允许从状态 " + flowInst.getInstState() + " 转换为 " + state);
        }

        // 更新流程实例状态
        flowInst.setInstState(state);
        if (FlowInstance.FLOW_STATE_NORMAL.equals(state)) {
            for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
                if (NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState())) {
                    //|| "F".equals(nodeInst.getNodeState())) {
                    nodeInst.setNodeState(state);
                    nodeInst.setLastUpdateTime(updateTime);
                    nodeInst.setLastUpdator(updateUser);
                    nodeInstanceDao.updateObject(nodeInst);
                }
            }
        } else if (FlowInstance.FLOW_STATE_PAUSE.equals(state)) { // 更新挂起的节点
            for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
                if (NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState())) {
                    //|| "S".equals(nodeInst.getNodeState())) {
                    nodeInst.setNodeState(state);
                    nodeInst.setLastUpdateTime(updateTime);
                    nodeInst.setLastUpdator(updateUser);
                    nodeInstanceDao.updateObject(nodeInst);
                }
            }
        }
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "更改流程状态为" + state + ";" + admindesc);
        //String loginIp = managerUser != null ? managerUser.getLoginIp() : "";
        managerAct.newObject(actionDesc + admindesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowState");//.loginIp(loginIp);
        OperationLogCenter.log(managerAct);
        return 1;
    }

    public long updateNodeInstState(String nodeInstId, String newState,
                                    UserInfo managerUser) {
        if (!MANAGED_NODE_STATES.contains(newState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "节点状态不正确: " + newState);
        }
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "节点实例不存在: " + nodeInstId);
        }

        // 设置最后更新时间和更新人
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        nodeInst.setLastUpdator(updateUser);
        nodeInst.setLastUpdateTime(new Date(System.currentTimeMillis()));
        /*
         * N 正常  B 已回退    C 完成   F被强制结束
         * P 暂停   W 等待子流程返回   S 等等前置节点（可能是多个）完成
         */
        String actionDesc = "U";
        // 超时挂起
        if (NodeInstance.NODE_STATE_PAUSE.equals(newState)
                && NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState())) {
            actionDesc = "挂起节点。";
        }
        // 只能结束未完成的节点
        else if (NodeInstance.NODE_STATE_FORCE.equals(newState)
            && !NodeInstance.NODE_STATE_COMPLETE.equals(nodeInst.getNodeState())
            && !NodeInstance.NODE_STATE_FORCE.equals(nodeInst.getNodeState())) {
            actionDesc = "强制结束节点。";
        }
            // 只能唤醒挂起、超时挂起、失效的节点
        else if (NodeInstance.NODE_STATE_NORMAL.equals(newState)
            && (NodeInstance.NODE_STATE_SUSPEND.equals(nodeInst.getNodeState())
            || NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState()))) {
            actionDesc = "唤醒节点；";
        }
        // 不正确的操作
        if ("U".equals(actionDesc)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不允许从节点状态 " + nodeInst.getNodeState() + " 转换为 " + newState);
        }
        nodeInst.setNodeState(newState);
        nodeInstanceDao.updateObject(nodeInst);

        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 1;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, nodeInst,
            "唤醒流程节点；" + actionDesc, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeState");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }


    @Override
    public long suspendNodeInstance(String nodeInstId, UserInfo managerUser) {
        // FlowOptUtils.sendMsg(nodeInstId, null, managerUser.getUserCode());
        return updateNodeInstState(nodeInstId, "P", managerUser);
    }

    @Override
    public long activizeNodeInstance(String nodeInstId, UserInfo managerUser) {
        return updateNodeInstState(nodeInstId, NodeInstance.NODE_STATE_NORMAL, managerUser);
    }

    /**
     * 强制修改流程的节点状态
     *
     * @param nodeInstId 节点实例编号
     * @param newState 节点状态
     */
    @Override
    public void updateNodeState(String nodeInstId, String newState, UserInfo managerUser) {
        updateNodeInstState(nodeInstId, newState, managerUser);
    }

    /**
     * 设置流程期限
     *
     * @param nodeInstId     流程节点实例编号
     * @param timeLimit      新的流程期限 5D3h
     * @param managerUser .getUserCode() 管理人员代码
     * @return 1 成功，0 失败
     */
    @Override
    public long resetNodeTimelimt(String nodeInstId, String timeLimit,
                                  UserInfo managerUser, String topUnit) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return 0;
        }
        NodeInfo node = flowNodeDao.getObjectById(nodeInst.getNodeId());
        if(node == null) return 0;
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 1;
        Date today = DatetimeOpt.currentUtilDate();
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(
                nodeInst, flowInstanceDao, flowInst, flowVariableDao, this, FlowOptParamOptions.create());
        nodeInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans,
                topUnit, today, timeLimit, workDayManager, false));
        nodeInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, topUnit,
            nodeInst.getDeadlineTime(), node.getWarningParam(), workDayManager, true));

        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        // 设置最后更新时间和更新人
        nodeInstanceDao.updateObject(nodeInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst,
            "重置节点期限：" + new DateTimeSpan(timeLimit).getTimeSpanDesc(), null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }


    @Override
    public JSONArray listFlowInstance(WorkflowQueryCondition condition,
                                      PageDesc pageDesc) {
        // toFilterMap 内部强制校验 topUnit，并按查询类型映射 state / 时间字段
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.FLOW);
        JSONArray result = flowInstanceDao.listObjectsByPropertiesAsJson(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc) {
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.NODE);
        JSONArray result = nodeInstanceDao.listNodeInstances(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray statFlowInstances(WorkflowStatsCondition condition) {
        Map<String, Object> filterMap = condition.getQuery().toFilterMap(WorkflowQueryType.FLOW);
        List<String> groupBy = condition.normalizedGroupBy(WorkflowQueryType.FLOW);
        JSONArray result = flowInstanceDao.statFlowInstances(filterMap, groupBy);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray statFlowNodeInstances(WorkflowStatsCondition condition) {
        Map<String, Object> filterMap = condition.getQuery().toFilterMap(WorkflowQueryType.NODE);
        List<String> groupBy = condition.normalizedGroupBy(WorkflowQueryType.NODE);
        JSONArray result = nodeInstanceDao.statNodeInstances(filterMap, groupBy);
        return result == null ? new JSONArray() : result;
    }

/**
     * 更新流程实例状态，同时需更新所有节点实例状态
     *
     * @param flowInstId     实例编号
     * @param managerUser .getUserCode() 操作用户
     */
    @Override
    @Transactional
    public int stopInstance(String flowInstId, UserInfo managerUser,
                            String admindesc) {

        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(flowInstId);
        if (flowInst == null) {
            return 0;
        }

        // 只能结束未完成的流程
        if (FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState()) ||
            FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能再次终止");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser != null ? managerUser.getUserCode() : "admin";
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);

        flowInst.setFlowInstId(flowInstId);

        // 更新流程实例状态
        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        for (NodeInstance nodeInst : flowInst.getFlowNodeInstances()) {
            if (NodeInstance.NODE_STATE_NORMAL.equals(nodeInst.getNodeState()) ||
                NodeInstance.NODE_STATE_PAUSE.equals(nodeInst.getNodeState()) ||
                NodeInstance.NODE_STATE_SUSPEND.equals(nodeInst.getNodeState())) {
                nodeInst.setNodeState(NodeInstance.NODE_STATE_FORCE);
                nodeInst.setLastUpdateTime(updateTime);
                nodeInst.setLastUpdator(updateUser);
                nodeInstanceDao.updateObject(nodeInst);
            }
        }
        //String loginIp = managerUser != null ? managerUser.getLoginIp() : "";
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                updateUser, flowInstId, "强制结束流程;" + admindesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowState");//.loginIp(loginIp);
        OperationLogCenter.log(managerAct);

        return 1;
    }

    /**
     * 挂起一个流程，同时将其所有的活动节点也挂起
     */
    @Override
    public int suspendInstance(String flowInstId, UserInfo managerUser,
                               String admindesc) {
        return updateInstanceState(flowInstId, "P", managerUser, admindesc);
    }

    /**
     * 激活一个 挂起的或者无效的流程
     */
    @Override
    public int activateInstance(String flowInstId, UserInfo managerUser,
                                String adminDesc) {
        return updateInstanceState(flowInstId, "N", managerUser, adminDesc);
    }

    @Override
    public void updateFlowInstUnit(String flowInstId, String unitCode, UserInfo managerUser) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return;
        }
        flowInst.setUnitCode(unitCode);
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "修改流程机构代码：" + unitCode)
            .unit(unitCode).application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowInfo");//.loginIp(managerUser.getLoginIp());
        //managerAct.setNodeInstId(nodeinstid);
        OperationLogCenter.log(managerAct);
    }

    @Override
    public void updateNodeInstUnit(String nodeInstId, String unitCode, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return;
        }
        nodeInst.setUnitCode(unitCode);
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "修改节点：" + nodeInstId + "机构代码：" + unitCode, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeInfo");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
    }

    /**
     * 更改节点的角色信息
     */
    @Override
    public void updateNodeRoleInfo(String nodeInstId, String roleType, String roleCode, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return;
        }
        nodeInst.setRoleType(roleType);
        nodeInst.setRoleCode(roleCode);
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst,
            "修改节点：" + nodeInstId + "角色代码为：" + roleType + ":" + roleCode + "。", null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeInfo");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
    }


    /**
     * 设置流程期限
     *
     * @param flowInstId     流程实例编号
     * @param timeLimit      新的流程期限 5D3h
     * @param managerUser .getUserCode() 管理人员代码
     * @param admindesc      流程期限更改原因说明
     * @return 0:失败 1:成功
     */
    @Override
    public long resetFlowTimeLimit(String flowInstId, String timeLimit,
                                   UserInfo managerUser, String admindesc) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return 0;
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(
                null, flowInstanceDao, flowInst, flowVariableDao, this, FlowOptParamOptions.create());
        Date today = DatetimeOpt.currentUtilDate();
        flowInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans,
            flowInst.getTopUnit(), today, timeLimit, workDayManager, false));
        flowInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(),
            flowInst.getDeadlineTime(), flowInfo.getWarningParam(), workDayManager, true));

        flowInst.setLastUpdateTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());

        flowInstanceDao.updateObject(flowInst);
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId,
            "更改流程期限：" +
                new DateTimeSpan(timeLimit).getTimeSpanDesc() + ";" + admindesc)
            .unit(flowInst.getUnitCode()).application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public String forceDissociateRuning(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null || (!"N".equals(nodeInst.getNodeState())))
            return null;//大小于
//            return -1;
        FlowInstance flowInst = flowInstanceDao.getObjectWithReferences(nodeInst
            .getFlowInstId());
        if (flowInst == null)
            return null;//大小于
//            return -2;
        int otherRunNode = 0;
        for (NodeInstance tNode : flowInst.getFlowNodeInstances()) {
            if (!tNode.getNodeInstId().equals(nodeInstId)
                && "N".equals(tNode.getNodeState()))
                otherRunNode++;
        }
        if (otherRunNode == 0)
            return null;//大小于
//            return -3;
        nodeInst.setRunToken(nodeInst.getRunToken() + "." + NodeInstance.RUN_TOKEN_ISOLATED);
        // 设置最后更新时间和更新人
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInst.setLastUpdateTime(new Date(System.currentTimeMillis()));
        nodeInstanceDao.updateObject(nodeInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "强制节点分支为游离分支:" + nodeInstId, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeState");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return nodeInstId;
    }


    @Override
    public List<NodeInstance> listFlowActiveNodes(String wfinstid) {
        return nodeInstanceDao.listNodeInstByState(wfinstid, "N");
    }

    @Override
    public List<NodeInstance> listFlowInstNodes(String wfInstId) {
        List<NodeInstance> nodeInstList = nodeInstanceDao.listNodeInstByFlowInst(wfInstId);
        if (nodeInstList == null) {
            return Collections.emptyList();
            //"流程实例不存在,flow_inst_id:" + wfinstid);
        }
        for (NodeInstance nodeInst : nodeInstList) {
            NodeInfo node = flowNodeDao.getObjectById(nodeInst.getNodeId());
            if (node == null)
                continue;
            nodeInst.setNodeName(node.getNodeName());
            nodeInst.setOptParamsJson(JSONObject.of("applicationId", node.getApplicationId(),
                    "moduleId", node.getModuleId(),
                    "optApiId", node.getOptCode(),
                    "optParam", node.getOptParam(),
                    "flowCode", node.getFlowCode()
            ));
        }
        return nodeInstList;
    }

    /**
     * isTimer T 计时、 F 不计时 H仅环节计时 、暂停P
     */
    @Override
    public int suspendNodeInstTimer(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return -1;
        Date today = DatetimeOpt.currentUtilDate();
        nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_SUSPEND);
        nodeInst.setPauseTime(today);
        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 1;
        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "暂停节点计时:"
                + nodeInstId, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时F 、计时T(有期限)、暂停P H 仅环节计时 唤醒时要根据 wf_node 的计时类别进行修改 T 计时、有期限 F
     * 不计时 H仅环节计时
     */
    @Override
    public int activizeNodeInstTimer(String nodeInstId, UserInfo managerUser) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return 0;
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return 0;

        Date today = DatetimeOpt.currentUtilDate();
        nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);

        DateTimeSpan deadLine = DateTimeSpan.calcDateTimeSpan(nodeInst.getPauseTime(), today);
        nodeInst.setDeadlineTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), nodeInst.getDeadlineTime(), deadLine));
        nodeInst.setWarningTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), nodeInst.getWarningTime(), deadLine));

        nodeInst.setLastUpdateTime(today);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInstanceDao.updateObject(nodeInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "恢复节点计时:" + nodeInstId, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时 F、计时T(有期限)、暂停P 忽略(无期限) F
     */
    @Override
    public int suspendFlowInstTimer(String flowInstId, UserInfo managerUser) {

        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if(flowInst == null) return 0;
        Date today = DatetimeOpt.currentUtilDate();
        flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_SUSPEND);
        flowInst.setPauseTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());
        flowInst.setLastUpdateTime(today);
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "暂停流程计时: " + flowInstId)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    /**
     * isTimer 不计时N、计时T(有期限)、暂停P 忽略(无期限) F
     */
    @Override
    public int activizeFlowInstTimer(String flowInstId, UserInfo managerUser) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null)
            return 0;
        Date today = DatetimeOpt.currentUtilDate();
        flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);

        DateTimeSpan deadLine = DateTimeSpan.calcDateTimeSpan(flowInst.getPauseTime(), today);
        flowInst.setDeadlineTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), flowInst.getDeadlineTime(), deadLine));
        flowInst.setWarningTime(workDayManager
            .calcWorkingDeadline(flowInst.getTopUnit(), flowInst.getWarningTime(), deadLine));
        flowInst.setLastUpdateTime(today);
        flowInst.setLastUpdator(managerUser.getUserCode());
        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "恢复流程计时: " + flowInstId)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
        return 1;
    }

    @Override
    public List<NodeInstance> listPauseTimerNodeInst(String userCode, PageDesc pageDesc) {
        List<NodeInstance> tempList = nodeInstanceDao.listNodeInstByTimerStatus(
            userCode, FlowWarning.TIMER_STATUS_SUSPEND, pageDesc);
        return new ArrayList<>(tempList);
    }

    @Override
    public List<FlowInstance> listPauseTimerFlowInst(String userCode, PageDesc pageDesc) {
        List<FlowInstance> tempList = flowInstanceDao.listFlowInstByTimerStatus(
            userCode, FlowWarning.TIMER_STATUS_SUSPEND, pageDesc);
        return new ArrayList<>(tempList);
    }

    @Override
    public List<FlowStage> listStageInstByFlowInstId(String flowInstId) {
        return flowStageDao.listStageInstByFlowInstId(flowInstId);
    }


    @Override
    public long resetStageTimeLimit(String flowInstId, String stageId, String timeLimit,
                                    UserInfo managerUser, String adminDesc) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null)
            return 0;

        FlowStage stageInst = flowStageDao.getFlowStageById(flowInstId, stageId);
        if(stageInst == null) return 0;
        FlowStageDefine flowStage = flowStageDefineDao.getObjectById(stageInst.getModuleId());
        if(flowStage == null) return 0;
        FlowVariableTranslate varTrans = FlowOptUtils.createVariableTranslate(
                null, flowInstanceDao, flowInst, flowVariableDao, this, FlowOptParamOptions.create());
        Date today = DatetimeOpt.currentUtilDate();
        stageInst.setDeadlineTime(FlowOptUtils.calcTimeLimit(varTrans,
            flowInst.getTopUnit(), today, timeLimit, workDayManager, false));
        stageInst.setWarningTime(FlowOptUtils.calcTimeLimit(varTrans, flowInst.getTopUnit(),
            stageInst.getDeadlineTime(), flowStage.getWarningParam(), workDayManager, true));

        stageInst.setLastUpdateTime(today);

        flowInstanceDao.updateObject(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), flowInstId, "更改阶段" + stageId + "期限：" +
                new DateTimeSpan(timeLimit).getTimeSpanDesc() + ";" + adminDesc)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateStageTimer");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);

        return 1;

    }


    @Override
    public void assignFlowWorkTeam(String flowInstId, String roleCode, String runToken,
                                   List<String> userCodeSet) {
        if (userCodeSet == null) {
            return;
        }
        if(StringUtils.isBlank(runToken)){
            runToken = "T";
        }
        Date assignDate = new Date(System.currentTimeMillis());
        List<FlowWorkTeam> flowWorkTeams = flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode, runToken);
        if(flowWorkTeams != null){
            for(FlowWorkTeam team : flowWorkTeams){
                if(!userCodeSet.contains(team.getUserCode())){
                    flowWorkTeamDao.deleteObject(team);
                }
            }
        }
        for (String usercode : userCodeSet) {
            if (StringUtils.isNotBlank(usercode)) {
                boolean indb =false;
                if(flowWorkTeams != null) {
                    for (FlowWorkTeam team : flowWorkTeams) {
                        if (usercode.equals(team.getUserCode())) {
                            indb = true;
                            break;
                        }
                    }
                }
                if(!indb) {
                    flowWorkTeamDao.saveNewObject(
                            new FlowWorkTeam(flowInstId, usercode, roleCode, runToken, assignDate));
                }
            }
        }
    }

    @Override
    public void updateFlowInstanceTeamAndVar(String flowInstId, String nodeInstId,
                                             Map<String, String> flowVariables,
                                             Map<String, List<String>> flowRoleUsers){
        String runToken = NodeInstance.RUN_TOKEN_GLOBAL;
        if(StringUtils.isNotBlank(nodeInstId)){
            NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
            if(nodeInst != null) {
                runToken = nodeInst.getRunToken();
                flowInstId = nodeInst.getFlowInstId();
            }
        }
        if(StringUtils.isBlank(flowInstId)){
            return;
        }
        if(flowVariables!=null){
            for(Map.Entry<String, String> flowVariable :  flowVariables.entrySet()){
                saveFlowNodeVariable(flowInstId, runToken, flowVariable.getKey(), flowVariable.getValue());
            }
        }
        if(flowRoleUsers!=null){
            for(Map.Entry<String, List<String>> ent :flowRoleUsers.entrySet()){
                assignFlowWorkTeam(flowInstId, ent.getKey(), runToken, ent.getValue());
            }
        }
    }

    @Override
    public void assignFlowWorkTeamByNode(String nodeInstId, String roleCode,
                                         List<String> userCodeSet) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if(nodeInst == null) return;
        assignFlowWorkTeam(nodeInst.getFlowInstId(), roleCode,
                nodeInst.getRunToken(), userCodeSet);
    }

    @Override
    public void assignFlowWorkTeam(String flowInstId, String roleCode,
                                   List<String> userCodeSet) {
        assignFlowWorkTeam(flowInstId, roleCode, "T", userCodeSet);
    }


    @Override
    public void deleteFlowWorkTeam(String flowInstId, String roleCode, String userCode) {
        flowWorkTeamDao.deleteObjectsByProperties(
                CollectionsOpt.createHashMap(
                        "flowInstId", flowInstId, "userCode", userCode, "roleCode", roleCode));
    }

    @Override
    public void deleteFlowWorkTeam(String flowInstId, String roleCode) {
        flowWorkTeamDao.deleteFlowWorkTeam(flowInstId, roleCode);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId) {
        return flowWorkTeamDao.listFlowWorkTeam(flowInstId);
    }

    @Override
    public List<FlowWorkTeam> viewFlowWorkTeam(String flowInstId, String roleCode) {
        return flowWorkTeamDao.listFlowWorkTeamByRole(flowInstId, roleCode);
    }

    @Override
    public FlowVariable viewNodeVariable(String flowInstId, String runToken,
                                         String varName) {
        return flowVariableDao.getFlowVariableById(flowInstId, runToken,
                varName);
    }


    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode) {
        Date assignDate = new Date(System.currentTimeMillis());
        FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
        if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
            flowOrganizeDao.mergeObject(new FlowOrganize(flowInstId, unitCode, roleCode, assignDate));
        }

    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   List<String> unitCodeSet) {
        if (unitCodeSet == null) {
            return;
        }
        Date assignDate = new Date(System.currentTimeMillis());
        List<FlowOrganize> flowOrganizes = flowOrganizeDao.listFlowOrganizeByRole(flowInstId, roleCode);
        if(flowOrganizes != null){
            for(FlowOrganize organize : flowOrganizes){
                if(!unitCodeSet.contains(organize.getUnitCode())){
                    flowOrganizeDao.deleteObject(organize);
                }
            }
        }
        for (String unitCode : unitCodeSet) {
            if (StringUtils.isNotBlank(unitCode)) {
                boolean indb =false;
                if(flowOrganizes!=null) {
                    for (FlowOrganize organize : flowOrganizes) {
                        if (unitCode.equals(organize.getUnitCode())) {
                            indb = true;
                            break;
                        }
                    }
                }
                if(!indb) {
                    flowOrganizeDao.saveNewObject(
                            new FlowOrganize(flowInstId, unitCode, roleCode, assignDate));
                }
            }
        }
    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode, String authDesc) {
        Date assignDate = new Date(System.currentTimeMillis());
        FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
        if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
            FlowOrganize orgObj = new FlowOrganize(flowInstId, unitCode, roleCode, assignDate);
            orgObj.setAuthDesc(authDesc);
            flowOrganizeDao.mergeObject(orgObj);
        }
    }

    @Override
    public void assignFlowOrganize(String flowInstId, String roleCode,
                                   List<String> unitCodeSet, String authDesc) {
        Date assignDate = new Date(System.currentTimeMillis());
        if (unitCodeSet != null) {
            for (String unitCode : unitCodeSet) {
                if (StringUtils.isNotBlank(unitCode)) {
                    FlowOrganize dbObj = flowOrganizeDao.getFlowOrganizeById(flowInstId, unitCode, roleCode);
                    if (dbObj == null || StringBaseOpt.isNvl(dbObj.getUnitCode())) {
                        FlowOrganize orgObj = new FlowOrganize(flowInstId, unitCode, roleCode, assignDate);
                        orgObj.setAuthDesc(authDesc);
                        flowOrganizeDao.mergeObject(orgObj);
                    }
                }
            }
        }
    }

    @Override
    public void deleteFlowOrganize(String flowInstId, String roleCode,
                                   String unitCode) {
        flowOrganizeDao.deleteFlowOrganizeById(flowInstId, unitCode, roleCode);

    }

    @Override
    public void deleteFlowOrganize(String flowInstId, String roleCode) {
        flowOrganizeDao.deleteFlowOrganize(flowInstId, roleCode);
    }


    @Override
    public Map<String, List<String>> viewFlowOrganize(String flowInstId) {
        List<FlowOrganize> units = flowOrganizeDao.listFlowOrganize(flowInstId);
        Map<String, List<String>> orgs = new HashMap<>();
        if (null != units) {
            for (FlowOrganize unit : units) {
                List<String> us = orgs.get(unit.getRoleCode());
                if (us == null) {
                    us = new ArrayList<>();
                }
                us.add(unit.getUnitCode());
                orgs.put(unit.getRoleCode(), us);
            }
        }
        return orgs;
    }

    @Override
    public List<FlowOrganize> viewFlowOrganizeList(String flowInstId, String roleCode) {
        return new ArrayList<>(
                flowOrganizeDao.listFlowOrganizeByRole(flowInstId, roleCode));
    }


    /**
     * 设置流程节点上下文变量
     *
     * @param flowInstId 流程实例id
     * @param runToken   令牌
     * @param sVar       流程变量
     * @param sValue     流程值
     */
    @Override
    public void saveFlowNodeVariable(String flowInstId, String runToken, String sVar, Object sValue) {
        if(StringUtils.isBlank(sVar)){
            return;// 这个应该报错
        }
        if(StringUtils.isBlank(runToken)){
            runToken = "T";
        }
        //objstr 空时也正常更新(删除）
        String objStr = StringBaseOpt.objectToString(sValue);

        String varType = "S";
        if(StringUtils.isNotBlank(objStr) && ( sValue.getClass().isArray() || sValue instanceof Collection
                || objStr.indexOf(',') > 1 )){
            varType = "E";
        }

        FlowVariable varObj = flowVariableDao.getFlowVariableById(flowInstId, runToken, sVar);
        if (varObj == null) {
            varObj = new FlowVariable(flowInstId,
                    runToken, sVar, objStr, varType);
            flowVariableDao.saveNewObject(varObj);
        } else {
            varObj.setVarType(varType);
            varObj.setVarValue(objStr);
            flowVariableDao.updateObject(varObj);
        }
    }

    @Override
    public void saveFlowVariable(String flowInstId, String sVar, Object sValue) {
        saveFlowNodeVariable(flowInstId, NodeInstance.RUN_TOKEN_GLOBAL, sVar, sValue);
    }

    @Override
    public void saveFlowNodeVariable(String nodeInstId, String sVar, Object sValue) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            logger.error("找不到节点实例：" + nodeInstId);
            return;
        }
        String nodeToken = nodeInst.getRunToken();
        saveFlowNodeVariable(nodeInst.getFlowInstId(), nodeToken, sVar, sValue);
    }

    @Override
    public List<FlowVariable> listFlowVariables(String flowInstId) {
        List<FlowVariable> lv = flowVariableDao.listFlowVariables(flowInstId);
        if (lv == null) {
            lv = new ArrayList<>();
        }
        return lv;
    }

    @Override
    public List<FlowVariable> viewFlowVariablesByVarName(String flowInstId,
                                                         String varName) {
        return flowVariableDao.viewFlowVariablesByVarName(flowInstId, varName);
    }


    @Override
    public void deleteFlowVariable(String flowInstId, String runToken, String varName) {
        if (flowInstId == null) {
            return;
        }
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstId", flowInstId);
        if (StringUtils.isNotBlank(runToken)) {
            filterMap.put("runToken", runToken);
        }
        if (StringUtils.isNotBlank(varName)) {
            filterMap.put("varName", varName);
        }
        flowVariableDao.deleteObjectsByProperties(filterMap);
    }

    /**
     * 更新办件角色
     */
    @Override
    public void updateFlowWorkTeam(FlowWorkTeam u) {
        flowWorkTeamDao.mergeObject(u);
    }
    /**
     * 在任务列表中指定工作人员，这样就屏蔽了按照角色自动查找符合权限的人员
     */
    @Override
    public int assignNodeTask(String nodeInstId, String userCode,
                              UserInfo managerUser, String authDesc) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null)
            return -1;

        nodeInst.setTaskAssigned("S");
        nodeInst.setUserCode(userCode);
        nodeInst.setLastUpdator(managerUser.getUserCode());
        nodeInst.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        nodeInstanceDao.updateObject(nodeInst);
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
        if(flowInst == null) return -1;
        OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            managerUser.getUserCode(), nodeInst, "指定操作用户" + userCode + ":" + authDesc, null)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateNodeTask");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(wfactlog);
        return 0;
    }


    /**
     * 获取节点实例的操作日志列表
     *
     * @param flowInstId 流程实例id
     * @param topUnit    归宿租户
     * @return List<WfActionLog>
     */
    @Override
    public List<? extends OperationLog> listFlowActionLogs(String flowInstId, String topUnit) {
        if (optLogManager == null) {
            return Collections.emptyList();
        }
        Map<String, Object> filterMap =
            CollectionsOpt.createHashMap("optTag", flowInstId, "topUnit", topUnit,
                "orderBy", "optTime desc");
        /*if (!withNodeAction) {
            filterMap.put("optMethod", "flowOpt");
        }*/
        return optLogManager.listOptLog("workflow", filterMap, -1, -1);
    }

    /**
     * 获取节点实例的操作日志列表
     *
     * @param flowInstId 流程实例号
     * @param nodeInstId 节点实例好
     * @return List<WfActionLog>
     */
    @Override
    public List<? extends OperationLog> listNodeActionLogs(String flowInstId, String nodeInstId) {
        if (optLogManager == null)
            return Collections.emptyList();

        return optLogManager.listOptLog("workflow",
            CollectionsOpt.createHashMap("optTag", flowInstId,
                "oldValue", nodeInstId, "orderBy", "optTime desc"), -1, -1);
    }

    @Override
    public List<? extends OperationLog> listNodeActionLogs(String nodeInstId) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        if (nodeInst == null) {
            return Collections.emptyList();
        }
        return listNodeActionLogs(nodeInst.getFlowInstId(), nodeInstId);
    }

    /**
     * 获取用户所有的操作记录
     *
     * @param userCode 用户编号
     * @param pageDesc 和分页机制结合
     * @param lastTime if null return all
     * @return 日志列表
     */
    @Override
    public List<? extends OperationLog> listUserActionLogs(String userCode, Date lastTime,
                                                           PageDesc pageDesc) {
        if (optLogManager == null)
            return Collections.emptyList();
        Map<String, Object> filterMap =
            CollectionsOpt.createHashMap("userCode", userCode,
                "optTime_gt", lastTime, "orderBy", "optTime desc");

        List<? extends OperationLog> optLogs =
            optLogManager.listOptLog("workflow", filterMap,
                pageDesc.getRowStart(), pageDesc.getPageSize());
        pageDesc.setTotalRows(optLogManager.countOptLog("workflow", filterMap));
        return optLogs;
    }


    @Override
    public void updateFlow(FlowInstance flowInstance) {
        flowInstanceDao.updateObject(flowInstance);
    }

    @Override
    public void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName, String flowOptTag, String userCode, String unitCode) {
        flowInstanceDao.updateFlowInstModuleInfoAndUser(flowInstId, flowOptName, flowOptTag, userCode, unitCode);
    }


    @Override
    public boolean deleteFlowInstById(String flowInstId, String userCode) {
        if(StringUtils.isBlank(flowInstId) || StringUtils.isBlank(userCode)) {
            logger.info("用户 {} 或者流程 {} 参数为空。", userCode, flowInstId);
            return false;
        }
        logger.info("用户 {} 删除流程：ß {} 。", userCode, flowInstId);
        // 判断流程是否可以删除
        HashMap<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstId", flowInstId);
        //filterMap.put("userCode", userCode);
        FlowInstance flowInstance = flowInstanceDao.getObjectByProperties(filterMap);
        if (flowInstance == null) {
            logger.info("流程不存在： {}", flowInstId);
            return false;
        }
        cleanupFlowInstance(flowInstId);
        return true;
    }

    private void cleanupFlowInstance(String flowInstId) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("flowInstId", flowInstId);
        // 先清理依赖数据，再删除节点和流程实例，避免遗留孤儿数据或触发外键约束。
        flowEventDao.deleteObjectsByProperties(filterMap);
        flowWarningDao.deleteObjectsByProperties(filterMap);
        flowVariableDao.deleteObjectsByProperties(filterMap);
        flowOrganizeDao.deleteObjectsByProperties(filterMap);
        flowWorkTeamDao.deleteObjectsByProperties(filterMap);
        flowStageDao.deleteObjectsByProperties(filterMap);
        nodeInstanceDao.deleteObjectsByProperties(filterMap);
        flowInstanceDao.deleteObjectById(flowInstId);
    }

    /**
     * 获取节点实例列表
     *
     * @param searchColumn 查询字段
     * @param pageDesc       和分页机制结合
     * @return List<NodeInstance> 节点实例列表
     */
    @Override
    public List<NodeInstance> listNodeInstance(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return nodeInstanceDao.listObjectsByProperties(searchColumn, pageDesc);
    }

    /**
     * 强制修改流程状态以及相关节点实例状态
     *
     * @param flowInstId     流程实例
     * @param managerUser .getUserCode() 管理员
     * @param instState      流程状态
     * @param desc           描述
     */
    @Override
    public void updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc) {
        if (!MANAGED_FLOW_STATES.contains(instState)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程状态不正确: " + instState);
        }
        FlowInstance flowInst = flowInstanceDao.getObjectById(flowInstId);
        if (flowInst == null) {
            return;
        }

        // 只能结束未完成的流程
        if (FlowInstance.FLOW_STATE_COMPLETE.equals(flowInst.getInstState())
                || FlowInstance.FLOW_STATE_FORCE.equals(flowInst.getInstState())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "已结束流程不能修改状态");
        }

        Date updateTime = DatetimeOpt.currentUtilDate();
        String updateUser = managerUser == null ? "admin" : managerUser.getUserCode();
        // 更新流程实例状态
        flowInst.setInstState(instState);
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(updateUser);
        flowInstanceDao.updtFlowInstInfo(flowInst);
        nodeInstanceDao.updateNodeStateById(flowInst);

        OperationLog managerAct = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
            updateUser, flowInstId, "强制修改流程状态为" + instState + ";" + desc)
            .application(flowInst.getApplicationId())
                .module("workflow").method("updateFlowState");//.loginIp(managerUser.getLoginIp());
        OperationLogCenter.log(managerAct);
    }

    /**
     * 获取流程实例列表，并查询流程相关信息(fgw收文办结列表和发文办结列表)
     *
     * @param searchColumn 查询字段
     * @param pageDesc 和分页机制结合
     * @return JSONArray
     */
    @Override
    public JSONArray listFlowInstDetailed(Map<String, Object> searchColumn, PageDesc pageDesc) {
        Object flowInstIds = searchColumn.get("flowInstIds");
        if (flowInstIds != null) {
            searchColumn.put("flowInstIds", flowInstIds.toString().split(","));
        }
        // 获取流程实例数据
        List<FlowInstance> flowInstances = flowInstanceDao.listObjectsByProperties(searchColumn, pageDesc);

        if (flowInstances == null || flowInstances.isEmpty()) {
            return new JSONArray();
        }
        String topUnit = flowInstances.get(0).getTopUnit();
        JSONArray flowInstArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowInstances);
        List<String> flowInstIdList = new ArrayList<>();
        flowInstances.forEach(f -> {
            flowInstIdList.add(f.getFlowInstId());
        });
        // 获取流程机构数据
        List<FlowOrganize> flowOrganizes = flowOrganizeDao.listFlowOrganize(flowInstIdList);
        JSONArray flowOrganizeArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowOrganizes);
        // 获取流程办件角色数据
        List<FlowWorkTeam> flowWorkTeams = flowWorkTeamDao.listFlowWorkTeam(flowInstIdList);
        JSONArray flowWorkTeamArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowWorkTeams);
        if (flowOrganizeArray == null) {
            flowOrganizeArray = new JSONArray();
        }
        if (flowWorkTeamArray == null) {
            flowWorkTeamArray = new JSONArray();
        }
        Map<String, Map<String, String>> relationValues = new HashMap<>();
        for (Object item : flowOrganizeArray) {
            JSONObject json = (JSONObject) item;
            appendDetailedRelation(relationValues, json.getString("flowInstId"),
                json.getString("roleCode"), json.getString("unitName"));
        }
        for (Object item : flowWorkTeamArray) {
            JSONObject json = (JSONObject) item;
            appendDetailedRelation(relationValues, json.getString("flowInstId"),
                json.getString("roleCode"), json.getString("userName"));
        }
        for (Object item : flowInstArray) {
            JSONObject flowJson = (JSONObject) item;
            Map<String, String> values = relationValues.get(flowJson.getString("flowInstId"));
            if (values != null) {
                values.forEach(flowJson::putIfAbsent);
            }
        }
        return flowInstArray;
    }

    private void appendDetailedRelation(Map<String, Map<String, String>> relationValues,
                                        String flowInstId, String roleCode, String value) {
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(roleCode)
                || StringUtils.isBlank(value)) {
            return;
        }
        relationValues.computeIfAbsent(flowInstId, key -> new HashMap<>())
            .merge(roleCode, value, (oldValue, newValue) -> oldValue + "," + newValue);
    }

    @Override
    @Transactional
    public void deleteFlowInstByIds(List<String> flowInstIds) {
        for (String flowInstId : flowInstIds) {
            if (StringUtils.isBlank(flowInstId)) {
                continue;
            }
            cleanupFlowInstance(flowInstId);
        }
    }

    private void checkUpgradeFlowVersion(String flowCode, int newVersion, int oldVersion) {
        //检测迁移是否可行，条件 在办流程的当前节点都有对应的新节点
        String countNotMapNodes = "select count(0) as notMapNodes " +
            " from f_flow_node_instance a left join f_flow_node_info n on (a.NODE_ID=n.NODE_ID) " +
            " where a.FLOW_INST_ID in (select f.FLOW_INST_ID from" +
            "  f_flow_instance f where f.INST_STATE in ('N','P') and f.FLOW_CODE = ? and f.FLOW_VERSION = ? )" +
            " and a.NODE_STATE in ('N','P','W') " +
            " and not exists (select b.* from f_flow_node_info b where b.FLOW_CODE= ? and b.FLOW_VERSION =? and b.NODE_CODE = n.NODE_CODE)";
        long notMapNode = NumberBaseOpt.castObjectToLong(
            DatabaseOptUtils.getScalarObjectQuery(nodeInstanceDao, countNotMapNodes,
            new Object[]{flowCode, oldVersion, flowCode, newVersion}),0L);
        if(notMapNode > 0){
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                I18nSupport.getMessage("workflow.654.flow_migrate_failed"));
        }

    }

    private void innerUpgradeFlowVersion(String flowCode, int newVersion, int oldVersion) {
        //数据不完备可能出错，比较稳妥的写法是 查询出来一条一条的处理
        String sqlUpdateNodeInst = "update f_flow_node_instance a set a.NODE_ID = " +
            "(select max(b.NODE_ID) from f_flow_node_info b where b.FLOW_CODE= ? and b.FLOW_VERSION = ?" +
            " and b.NODE_CODE = (select c.NODE_CODE from f_flow_node_info c where c.NODE_ID = a.NODE_ID)) " +
            " where FLOW_INST_ID in (select f.FLOW_INST_ID from" +
                " f_flow_instance f where f.INST_STATE in ('N','P') and f.FLOW_CODE = ? and f.FLOW_VERSION = ? )" +
                " and exists (select bb.NODE_ID from f_flow_node_info bb where bb.FLOW_CODE= ? and bb.FLOW_VERSION = ?" +
                    " and bb.NODE_CODE = (select c.NODE_CODE from f_flow_node_info c where c.NODE_ID = a.NODE_ID))";
        DatabaseOptUtils.doExecuteSql(nodeInstanceDao, sqlUpdateNodeInst,
            new Object[]{flowCode, newVersion, flowCode, oldVersion, flowCode, newVersion});

        String sqlUpdateFlowInst = "update f_flow_instance f set f.FLOW_VERSION = ? " +
            "where f.INST_STATE in ('N','P') and f.FLOW_CODE= ? and f.FLOW_VERSION = ?  ";
        DatabaseOptUtils.doExecuteSql(nodeInstanceDao, sqlUpdateFlowInst,
            new Object[]{newVersion, flowCode, oldVersion});
    }

    /**
     * 流程定义时 必须用 nodeCode 进行节点标注
     * 将正在执行中的流程从一个版本迁移到另一个版本（只能在同一个流程的不通版本间迁移）
     *
     * @param flowCode   流程代码
     * @param newVersion 新的版本 如果 <=0 则替换为 最新版本
     * @param oldVersion 旧的版本， 如果 <=0 则将所有的版本 都迁移过过来
     * 返回迁移的流程实例数量
     */
    @Override
    @Transactional
    public void upgradeFlowVersion(String flowCode, int newVersion, int oldVersion,
                                   String topUnit, UserInfo managerUser) {

        if (newVersion <= 0) {
            newVersion = flowInfoDao.getLastVersion(flowCode);
        }
        if (oldVersion > 0) {
            checkUpgradeFlowVersion(flowCode, newVersion, oldVersion);
            innerUpgradeFlowVersion(flowCode, newVersion, oldVersion);
        }else {
            for (int v = newVersion - 1; v > 0; v--) {
                checkUpgradeFlowVersion(flowCode, newVersion, v);
            }
            for (int v = newVersion - 1; v > 0; v--) {
                innerUpgradeFlowVersion(flowCode, newVersion, v);
            }
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowCode, newVersion);
        OperationLog managerAct = FlowOptUtils.createActionLog(topUnit,
            managerUser.getUserCode(), flowCode, "流程" + flowCode + "版本迁移，从版本" + oldVersion + "迁移到" + newVersion)
            .application(flowInfo.getApplicationId())
                .module("workflow").method("updateFlowVersion");//.loginIp(managerUser.getLoginIp());
        managerAct.application(flowInfo.getApplicationId());
        OperationLogCenter.log(managerAct);
    }

}
