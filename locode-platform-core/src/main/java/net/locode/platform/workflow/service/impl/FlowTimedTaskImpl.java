package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowEngine;
import net.locode.platform.workflow.service.FlowTimedTask;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * 流程引擎中的定时任务
 */
@Component("flowTimedTask")
public class FlowTimedTaskImpl implements FlowTimedTask {

    private static final Logger logger = LoggerFactory.getLogger(FlowTimedTaskImpl.class);

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Autowired
    private RunOptApi runOptApi;

    @Autowired
    private NodeInfoDao nodeInfoDao;

    @Autowired
    private FlowWarningDao flowWarningDao;
    /**
     * 这个map需要更换会系统的通知中心
     */
    @Autowired
    private NotificationCenter notificationCenter;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private FlowInfoDao flowInfoDao;

    @Autowired
    private FlowEventDao flowEventDao;

    @Autowired
    private FlowEngine flowEngine;

    @Autowired
    private FlowStageDao flowStageDao;

    @Autowired
    private FlowStageDefineDao flowStageDefineDao;

    private void doNodeAlertWarning() {
        List<NodeInstance> activeNodes =  nodeInstanceDao.listWarningNodeInstance();
        if (activeNodes == null || activeNodes.isEmpty()) {
            return;
        }
        for (NodeInstance nodeInst : activeNodes){
            NodeInfo nodeInfo = nodeInfoDao.getObjectById(nodeInst.getNodeId());
            if(nodeInfo == null) continue;
            if(!NodeInfo.TIME_EXPIRE_OPT_NONE.equals(nodeInfo.getExpireOpt())){
                FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
                if(flowInst == null) continue;

                String message = "业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ")的" +
                        nodeInfo.getNodeName() + "(" + nodeInst.getNodeInstId() + ") 节点超时预警，请尽快处理。";
                NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit()).subject("节点预报警提示")
                        .content(message)
                        .module("workflow").method("warning").tag(String.valueOf(nodeInst.getNodeInstId()));

                notificationCenter.sendMessage("system", nodeInst.getUserCode(), noticeMessage);

                FlowWarning flowWarning = new FlowWarning();
                flowWarning.setWarningType("W");
                flowWarning.setObjType("N");
                flowWarning.setFlowInstId(flowInst.getFlowInstId());
                flowWarning.setNodeInstId(nodeInst.getNodeInstId());
                flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                flowWarning.setWarningMsg(message);
                flowWarning.setSendUsers(nodeInst.getUserCode());
                flowWarningDao.saveNewObject(flowWarning);
            }
            if(NodeInfo.TIME_EXPIRE_OPT_NONE.equals(nodeInfo.getExpireOpt()) ||
                    NodeInfo.TIME_EXPIRE_OPT_NOTIFY.equals(nodeInfo.getExpireOpt()) ){
                nodeInst.setTimerStatus("E");
            } else {
                nodeInst.setTimerStatus("W");
            }
            nodeInstanceDao.updateNodeTimerStatus(nodeInst.getNodeInstId(), nodeInst.getTimerStatus());
        }
    }

    private void doStageAlertWarning() {
        List<FlowStage> activeStages =  flowStageDao.listWarningStageInstance();
        if (activeStages == null || activeStages.isEmpty()) {
            return;
        }
        for (FlowStage stageInst : activeStages) {
            FlowStageDefine stageInfo = flowStageDefineDao.getStageDefineById(stageInst.getModuleId() ,stageInst.getStageCode());
            if(stageInfo == null) continue;
            if (!NodeInfo.TIME_EXPIRE_OPT_NONE.equals(stageInfo.getExpireOpt())) {
                List<NodeInstance> activeNodes = nodeInstanceDao.listActiveTimerNodeByFlowStage(
                        stageInst.getFlowInstId(), stageInst.getStageCode());
                if (activeNodes != null && !activeNodes.isEmpty()) {
                    FlowInstance flowInst = flowInstanceDao.getObjectById(stageInst.getFlowInstId());
                    if(flowInst == null) continue;
                    List<String> users = new ArrayList<>();
                    String message = "业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ") 的阶段" +
                            stageInfo.getStageName() + "(" + stageInfo.getStageCode() + ") 超时预警。";
                    for (NodeInstance nodeInst : activeNodes) {

                        NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit()).subject("流程阶段预报警提示")
                                .content(message + "请尽快处理和您相关业务（" + nodeInst.getNodeInstId() + ")")
                                .module("workflow").method("warning").tag(String.valueOf(nodeInst.getNodeInstId()));

                        notificationCenter.sendMessage("system", nodeInst.getUserCode(), noticeMessage);
                        users.add(nodeInst.getUserCode());
                    }

                    FlowWarning flowWarning = new FlowWarning();
                    flowWarning.setWarningType("W");
                    flowWarning.setObjType("P");//阶段
                    flowWarning.setFlowInstId(flowInst.getFlowInstId());
                    //flowWarning.setNodeInstId(stageInfo.getStageCode());
                    flowWarning.setModuleId(flowInst.getModuleId());
                    flowWarning.setStageCode(stageInfo.getStageCode());
                    flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                    flowWarning.setWarningMsg(message);
                    flowWarning.setSendUsers(StringBaseOpt.castObjectToString(users));
                    flowWarningDao.saveNewObject(flowWarning);
                }
            }
            if (NodeInfo.TIME_EXPIRE_OPT_NONE.equals(stageInfo.getExpireOpt()) ||
                    NodeInfo.TIME_EXPIRE_OPT_NOTIFY.equals(stageInfo.getExpireOpt())) {
                stageInst.setTimerStatus("E");
            } else {
                stageInst.setTimerStatus("W");
            }
            flowStageDao.updtStageTimerStatus(stageInst.getFlowInstId(), stageInst.getModuleId(), stageInst.getTimerStatus());
        }
    }

    private void doFlowAlertWarning() {
        List<FlowInstance> activeFlows = flowInstanceDao.listWarningFLowInstance();
        if (activeFlows == null || activeFlows.isEmpty()) {
            return;
        }
        for (FlowInstance flowInst : activeFlows) {
            FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());
            if (flowInfo == null) continue;
            if (!NodeInfo.TIME_EXPIRE_OPT_NONE.equals(flowInfo.getExpireOpt())) {
                List<String> users = new ArrayList<>();
                List<NodeInstance> activeNodes = nodeInstanceDao.listActiveTimerNodeByFlow(flowInst.getFlowInstId());
                if (activeNodes != null && !activeNodes.isEmpty()) {
                    String message = "业务" + flowInst.getFlowOptName() + "(" + flowInst.getFlowInstId() + ") 超时预警。";
                    for (NodeInstance nodeInst : activeNodes) {

                        NoticeMessage noticeMessage = NoticeMessage.create().topUnit(flowInst.getTopUnit()).subject("流程预报警提示")
                                .content(message + "请尽快处理和您相关业务（" + nodeInst.getNodeInstId()+ ")")
                                .module("workflow").method("warning").tag(String.valueOf(nodeInst.getNodeInstId()));

                        notificationCenter.sendMessage("system", nodeInst.getUserCode(), noticeMessage);
                        users.add(nodeInst.getUserCode());
                    }

                    FlowWarning flowWarning = new FlowWarning();
                    flowWarning.setWarningType("W");
                    flowWarning.setObjType("F");//流程
                    flowWarning.setModuleId(flowInst.getModuleId());
                    flowWarning.setFlowInstId(flowInst.getFlowInstId());
                    flowWarning.setNodeInstId(flowInst.getFlowInstId());
                    flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                    flowWarning.setWarningMsg(message);
                    flowWarning.setSendUsers(StringBaseOpt.castObjectToString(users));
                    flowWarningDao.saveNewObject(flowWarning);
                }
                if (NodeInfo.TIME_EXPIRE_OPT_NONE.equals(flowInfo.getExpireOpt()) ||
                        NodeInfo.TIME_EXPIRE_OPT_NOTIFY.equals(flowInfo.getExpireOpt())) {
                    flowInst.setTimerStatus("E");
                } else {
                    flowInst.setTimerStatus("W");
                }
                flowInstanceDao.updtFlowTimerStatus(flowInst.getFlowInstId(), flowInst.getTimerStatus());
            }
        }
    }

    private void doNodeExpiredOpt() {
        List<NodeInstance> activeNodes = nodeInstanceDao.listExpireNodeInstance();
        if (activeNodes == null || activeNodes.isEmpty()) {
            return;
        }
        for (NodeInstance nodeInst : activeNodes){
            NodeInfo nodeInfo = nodeInfoDao.getObjectById(nodeInst.getNodeId());
            FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
            if(nodeInfo == null || flowInst == null) continue;

            try {
                if(NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(nodeInfo.getExpireOpt()) ||
                        NodeInfo.TIME_EXPIRE_OPT_SUBMIT.equals(nodeInfo.getExpireOpt()) ||
                        NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(nodeInfo.getExpireOpt())){
                    String message = "OK！";
                    //* N：通知（预警）， O:不处理 ， X：挂起， E：终止（流程）， C：完成（强制提交,提交失败就挂起）
                    if (NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(nodeInfo.getExpireOpt())) {
                        message = "节点超时，自动终止流程";
                        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
                        flowInstanceDao.updateObject(flowInst);
                    } else if (NodeInfo.TIME_EXPIRE_OPT_SUBMIT.equals(nodeInfo.getExpireOpt())) {
                        message = "节点超时，自动提交节点";
                        SubmitOptOptions submitOptOptions = SubmitOptOptions.create();
                        submitOptOptions.nodeInst(nodeInst.getNodeInstId())
                                .user(nodeInst.getUserCode()).unit(nodeInst.getUnitCode()).tenant(flowInst.getTopUnit());
                        flowEngine.submitOpt(submitOptOptions, WorkflowExecutionContext.builder()
                                .topUnit(flowInst.getTopUnit())
                                .applicationId(flowInst.getApplicationId())
                                .system(true).build());
                    } else {//if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(nodeInfo.getExpireOpt())) {
                        JSONObject params = JSONObject.from(flowInst);
                        params.putAll(JSONObject.from(nodeInfo));
                        params.putAll(JSONObject.from(nodeInst));
                        logger.info("节点超时，自动运行api网关{}，参数:{}", nodeInfo.getExpireCallApi(), params);
                        Object obj = runOptApi.directCallApi(nodeInfo.getExpireCallApi(), params);
                        message = "节点超时，自动运行api网关:" + JSON.toJSONString(obj);
                    }

                    FlowWarning flowWarning = new FlowWarning();
                    flowWarning.setWarningType("E");
                    flowWarning.setObjType("N");
                    flowWarning.setFlowInstId(flowInst.getFlowInstId());
                    flowWarning.setNodeInstId(nodeInst.getNodeInstId());
                    flowWarning.setModuleId(flowInst.getModuleId());
                    flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                    flowWarning.setWarningMsg(message);
                    flowWarning.setSendUsers("system");
                    flowWarningDao.saveNewObject(flowWarning);
                }
            } catch (Exception e) {
                // 单项失败不中断整批：记日志后仍置 E，避免下次重复触发 submitOpt/API（与 doTimerSyncNodeEvent 一致）
                logger.error("节点超时处理失败，flowInstId={}, nodeInstId={}",
                    flowInst.getFlowInstId(), nodeInst.getNodeInstId(), e);
            }
            nodeInst.setTimerStatus("E");
            nodeInstanceDao.updateNodeTimerStatus(nodeInst.getNodeInstId(), nodeInst.getTimerStatus());
        }
    }

    private void doFlowExpiredOpt() {
        List<FlowInstance> activeFlows = flowInstanceDao.listExpireFlowInstance();
        if (activeFlows == null || activeFlows.isEmpty()) {
            return;
        }
        for (FlowInstance flowInst : activeFlows) {
            FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowInst.getFlowCode(), flowInst.getFlowVersion());
            if (flowInfo == null) continue;
            try {
                if (NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(flowInfo.getExpireOpt()) ||
                        NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(flowInfo.getExpireOpt())) {
                    String message = "OK！";
                    if (NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(flowInfo.getExpireOpt())) {
                        message = "流程超时，自动终止流程";
                        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
                        flowInstanceDao.updateObject(flowInst);
                    } else { // if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(flowInfo.getExpireOpt())){
                        JSONObject params = JSONObject.from(flowInst);
                        logger.info("流程超时，自动运行api网关{}，参数:{}", flowInfo.getExpireCallApi(), params);
                        Object obj = runOptApi.directCallApi(flowInfo.getExpireCallApi(), params);
                        message = "流程超时，自动运行api网关:" +JSON.toJSONString(obj);
                    }
                    FlowWarning flowWarning = new FlowWarning();
                    flowWarning.setWarningType("E");
                    flowWarning.setObjType("F");//流程
                    flowWarning.setModuleId(flowInst.getModuleId());
                    flowWarning.setFlowInstId(flowInst.getFlowInstId());
                    flowWarning.setNodeInstId(flowInst.getFlowInstId());
                    flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                    flowWarning.setWarningMsg(message);
                    flowWarning.setSendUsers("system");
                    flowWarningDao.saveNewObject(flowWarning);
                }
            } catch (Exception e) {
                // 单项失败不中断整批：记日志后仍置 E，避免下次重复触发 API（与 doTimerSyncNodeEvent 一致）
                logger.error("流程超时处理失败，flowInstId={}", flowInst.getFlowInstId(), e);
            }
            flowInst.setTimerStatus("E");
            flowInstanceDao.updtFlowTimerStatus(flowInst.getFlowInstId(), flowInst.getTimerStatus());
        }
    }

    private void doStageExpiredOpt() {
        List<FlowStage> activeStages =  flowStageDao.listExpireStageInstance();
        if (activeStages == null || activeStages.isEmpty()) {
            return;
        }
        for (FlowStage stageInst : activeStages) {
            FlowStageDefine stageInfo = flowStageDefineDao.getStageDefineById(stageInst.getModuleId(), stageInst.getStageCode());
            if (stageInfo == null) continue;
            // 判断是否有执行的节点
            int activeTimerNodes = nodeInstanceDao.countActiveTimerNodeByFlowStage(
                    stageInst.getFlowInstId(), stageInst.getStageCode());

            try {
                if ( activeTimerNodes>0 &&
                        (NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(stageInfo.getExpireOpt()) ||
                                NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(stageInfo.getExpireOpt())) ) {
                    FlowInstance flowInst = flowInstanceDao.getObjectById(stageInst.getFlowInstId());
                    String message = "OK！";
                    if (NodeInfo.TIME_EXPIRE_OPT_END_FLOW.equals(stageInfo.getExpireOpt())) {
                        message = "阶段超时，自动终止流程";
                        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
                        flowInstanceDao.updateObject(flowInst);
                    } else if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(stageInfo.getExpireOpt())) {
                        JSONObject params = JSONObject.from(flowInst);
                        params.putAll(JSONObject.from(stageInfo));
                        params.putAll(JSONObject.from(stageInst));
                        logger.info("阶段超时，自动运行api网关{}，参数:{}", stageInfo.getExpireCallApi(), params);
                        Object obj = runOptApi.directCallApi(stageInfo.getExpireCallApi(), params);
                        message = "阶段超时，自动运行api网关:" +JSON.toJSONString(obj);
                    }
                    FlowWarning flowWarning = new FlowWarning();
                    flowWarning.setWarningType("E");
                    flowWarning.setObjType("P");//阶段
                    flowWarning.setModuleId(flowInst.getModuleId());
                    flowWarning.setFlowInstId(stageInst.getFlowInstId());
                    //flowWarning.setNodeInstId(stageInfo.getModuleId());
                    flowWarning.setStageCode(stageInfo.getStageCode());
                    flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
                    flowWarning.setWarningMsg(message);
                    flowWarning.setSendUsers("system");
                    flowWarningDao.saveNewObject(flowWarning);
                }
            } catch (Exception e) {
                // 单项失败不中断整批：记日志后仍置 E，避免下次重复触发 API（与 doTimerSyncNodeEvent 一致）
                logger.error("阶段超时处理失败，flowInstId={}, stageCode={}",
                    stageInst.getFlowInstId(), stageInst.getStageCode(), e);
            }

            stageInst.setTimerStatus("E");
            flowStageDao.updtStageTimerStatus(stageInst.getFlowInstId(), stageInst.getModuleId(), stageInst.getTimerStatus());
        }
    }

    private void runEventTask(int maxRows) {
        // 获取所有事件 来处理
        List<FlowEventInfo> events = flowEventDao.listEventForOpt(maxRows);
        // 获取所有 时间事件的同步节点
        if (events != null && !events.isEmpty()) {
            for (FlowEventInfo eventInfo : events) {
                List<NodeInstance> nodes = nodeInstanceDao.listNodeInstByState(eventInfo.getFlowInstId(), NodeInstance.NODE_STATE_SYNC);
                boolean hasOptEvent = false;
                String successOpt = FlowEventInfo.OPT_STATE_SUCCESS;//"S";
                try {
                    if (nodes != null) {
                        for (NodeInstance nodeInst : nodes) {
                            nodeInstanceDao.fetchObjectReference(nodeInst, "node");
                            if (NodeInfo.SYNC_NODE_TYPE_MESSAGE.equals(nodeInst.getNode().getOptType())
                                    && Strings.CS.equals(eventInfo.getEventName(), nodeInst.getNode().getOptCode())) {
                                hasOptEvent = true;
                                FlowInstance eventFlowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
                                Object ret = flowEngine.submitOpt(
                                        SubmitOptOptions.create().nodeInst(nodeInst.getNodeInstId()),
                                        WorkflowExecutionContext.builder()
                                                .topUnit(eventFlowInst == null ? null : eventFlowInst.getTopUnit())
                                                .applicationId(eventFlowInst == null ? null : eventFlowInst.getApplicationId())
                                                .system(true).build());
                                eventInfo.setOptResult(StringBaseOpt.castObjectToString(ret));
                            }
                        }
                    }
                } catch (Exception e) {
                    successOpt = FlowEventInfo.OPT_STATE_FAILED;// "F";
                    eventInfo.setOptResult(e.getMessage());
                }
                eventInfo.setOptTime(DatetimeOpt.currentUtilDate());
                if (hasOptEvent) {
                    eventInfo.setOptState(successOpt);
                } else {
                    FlowInstance flowInst = flowInstanceDao.getObjectById(eventInfo.getFlowInstId());
                    if (flowInst == null || !FlowInstance.FLOW_STATE_NORMAL.equals(flowInst.getInstState())) {
                        eventInfo.setOptState(FlowEventInfo.OPT_STATE_EXPIRED);
                        eventInfo.setOptResult("流程不在正常运行状态！");
                    }
                }
                // 没有处理的也要更新一下optTime 下一个循环排在后面
                flowEventDao.updateObject(eventInfo);
            }
        }
    }

    private void doTimerSyncNodeEvent(){
        List<NodeInstance> activeNodes =  nodeInstanceDao.listNeedSubmitSyncNodeInstance();
        if (activeNodes == null || activeNodes.isEmpty()) {
            return;
        }
        for (NodeInstance nodeInst : activeNodes){
            FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInst.getFlowInstId());
            if(flowInst == null) continue;
            //自动提交
            try {
                SubmitOptOptions submitOptOptions = SubmitOptOptions.create();
                submitOptOptions.nodeInst(nodeInst.getNodeInstId())
                        .user(nodeInst.getUserCode()).unit(nodeInst.getUnitCode()).tenant(flowInst.getTopUnit());
                flowEngine.submitOpt(submitOptOptions, WorkflowExecutionContext.builder()
                        .topUnit(flowInst.getTopUnit())
                        .applicationId(flowInst.getApplicationId())
                        .system(true).build());
            } catch (Exception e){
                nodeInstanceDao.updateNodeTimerStatus(nodeInst.getNodeInstId(), FlowWarning.TIMER_STATUS_EXCEED);
                logger.error(e.getMessage(), e);
            }
        }
    }

    @Override
    public void doFlowTimerJob() {
        runTimerStep("event", () -> runEventTask(100));
        runTimerStep("sync-node", this::doTimerSyncNodeEvent);
        runTimerStep("node-warning", this::doNodeAlertWarning);
        runTimerStep("stage-warning", this::doStageAlertWarning);
        runTimerStep("flow-warning", this::doFlowAlertWarning);
        runTimerStep("node-expire", this::doNodeExpiredOpt);
        runTimerStep("stage-expire", this::doStageExpiredOpt);
        runTimerStep("flow-expire", this::doFlowExpiredOpt);
    }

    private void runTimerStep(String stepName, Runnable step) {
        try {
            step.run();
        } catch (Exception e) {
            logger.error("工作流定时任务步骤 {} 执行失败", stepName, e);
        }
    }
}
