package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowEventManager;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowTimedTask;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;

/**
 * 流程引擎中的定时任务
 */
@Component("flowTimedTask")
public class FlowTimedTaskImpl implements FlowTimedTask {

    private static final Logger logger = LoggerFactory.getLogger(FlowTimedTaskImpl.class);

    /**
     * 超时动作重试上限（R-C 零 DDL 方案，决策点 4：常量定义；间隔=下个调度周期约 10 分钟）——
     * 失败保持 TIMER_STATUS 原状（T/W）由 listExpire* 下轮重扫，warningType='R' 追加记录计数，
     * 超限置 E 止损并写 'D' 死信。
     */
    private static final int MAX_EXPIRE_RETRY = 5;

    /**
     * 事件认领超时：事件被置为"处理中"（P）超过该时长仍未到终态，视为处理实例崩溃，
     * 下一批次开始时重新置回待处理（N）入队。
     */
    private static final long EVENT_CLAIM_TIMEOUT_MILLIS = 10 * 60 * 1000L;

    /** 当前定时任务批次的追踪 ID；@Scheduled 默认单线程串行，同一次 doFlowTimerJob 内各 step 共享 */
    private String currentCorrelationId;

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
    private FlowEventManager flowEventManager;

    @Autowired
    private FlowExecutionService flowExecutionService;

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

                saveFlowWarning("W", "N", flowInst.getFlowInstId(),
                    nodeInst.getNodeInstId(), null, null, message, nodeInst.getUserCode());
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

                    saveFlowWarning("W", "P", flowInst.getFlowInstId(), null,
                        flowInst.getModuleId(), stageInfo.getStageCode(), message,
                        StringBaseOpt.castObjectToString(users));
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

                    saveFlowWarning("W", "F", flowInst.getFlowInstId(), flowInst.getFlowInstId(),
                        flowInst.getModuleId(), null, message, StringBaseOpt.castObjectToString(users));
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
                        message = expireEndFlow(flowInst, "节点超时，自动终止流程");
                    } else if (NodeInfo.TIME_EXPIRE_OPT_SUBMIT.equals(nodeInfo.getExpireOpt())) {
                        message = "节点超时，自动提交节点";
                        SubmitOptOptions submitOptOptions = SubmitOptOptions.create();
                        submitOptOptions.nodeInst(nodeInst.getNodeInstId())
                                .user(nodeInst.getUserCode()).unit(nodeInst.getUnitCode()).tenant(flowInst.getTopUnit());
                        flowExecutionService.submitOpt(submitOptOptions, WorkflowExecutionContext.builder()
                                .correlationId(currentCorrelationId)
                                .topUnit(flowInst.getTopUnit())
                                .applicationId(flowInst.getApplicationId())
                                .system(true).build());
                    } else {//if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(nodeInfo.getExpireOpt())) {
                        message = expireCallApi("节点超时", nodeInfo.getExpireCallApi(), currentCorrelationId,
                            flowInst, nodeInfo, nodeInst);
                    }

                    saveFlowWarning("E", "N", flowInst.getFlowInstId(), nodeInst.getNodeInstId(),
                        flowInst.getModuleId(), null, message, "system");
                }
            } catch (Exception e) {
                // R-C 零 DDL 重试：失败保持 TIMER_STATUS 原状（T/W），deadline 已过由 listExpire* 下轮重扫；
                // 计数以 warningType='R' 追加记录为准，超限置 E 止损 + 'D' 死信
                int retries = flowWarningDao.countRetryWarnings(flowInst.getFlowInstId(), nodeInst.getNodeInstId());
                if (retries >= MAX_EXPIRE_RETRY) {
                    logger.error("节点超时处理失败且重试超限（{} 次），置 E 死信。flowInstId={}, nodeInstId={}",
                        retries, flowInst.getFlowInstId(), nodeInst.getNodeInstId(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_DEAD_LETTER, "N", flowInst.getFlowInstId(),
                        nodeInst.getNodeInstId(), flowInst.getModuleId(), null,
                        "重试" + retries + "次仍失败，转死信：" + e.getMessage(), "system");
                    nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
                    nodeInstanceDao.updateNodeTimerStatus(nodeInst.getNodeInstId(), nodeInst.getTimerStatus());
                } else {
                    logger.error("节点超时处理失败（第 {} 次重试将安排），flowInstId={}, nodeInstId={}",
                        retries + 1, flowInst.getFlowInstId(), nodeInst.getNodeInstId(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_RETRY, "N", flowInst.getFlowInstId(),
                        nodeInst.getNodeInstId(), flowInst.getModuleId(), null,
                        "第 " + (retries + 1) + " 次重试失败：" + e.getMessage(), "system");
                    // 不置状态：保持 T，下轮 listExpireNodeInstance 重扫重试
                }
                continue;
            }
            nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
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
                        message = expireEndFlow(flowInst, "流程超时，自动终止流程");
                    } else { // if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(flowInfo.getExpireOpt())){
                        message = expireCallApi("流程超时", flowInfo.getExpireCallApi(), currentCorrelationId, flowInst);
                    }
                    saveFlowWarning("E", "F", flowInst.getFlowInstId(), flowInst.getFlowInstId(),
                        flowInst.getModuleId(), null, message, "system");
                }
            } catch (Exception e) {
                int retries = flowWarningDao.countRetryWarnings(flowInst.getFlowInstId(), null);
                if (retries >= MAX_EXPIRE_RETRY) {
                    logger.error("流程超时处理失败且重试超限（{} 次），置 E 死信。flowInstId={}",
                        retries, flowInst.getFlowInstId(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_DEAD_LETTER, "F", flowInst.getFlowInstId(),
                        flowInst.getFlowInstId(), flowInst.getModuleId(), null,
                        "重试" + retries + "次仍失败，转死信：" + e.getMessage(), "system");
                    flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
                    flowInstanceDao.updtFlowTimerStatus(flowInst.getFlowInstId(), flowInst.getTimerStatus());
                } else {
                    logger.error("流程超时处理失败（第 {} 次重试将安排），flowInstId={}",
                        retries + 1, flowInst.getFlowInstId(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_RETRY, "F", flowInst.getFlowInstId(),
                        flowInst.getFlowInstId(), flowInst.getModuleId(), null,
                        "第 " + (retries + 1) + " 次重试失败：" + e.getMessage(), "system");
                }
                continue;
            }
            flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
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
                        message = expireEndFlow(flowInst, "阶段超时，自动终止流程");
                    } else if (NodeInfo.TIME_EXPIRE_OPT_CALL_API.equals(stageInfo.getExpireOpt())) {
                        message = expireCallApi("阶段超时", stageInfo.getExpireCallApi(), currentCorrelationId,
                            flowInst, stageInfo, stageInst);
                    }
                    saveFlowWarning("E", "P", stageInst.getFlowInstId(), null,
                        flowInst.getModuleId(), stageInfo.getStageCode(), message, "system");
                }
            } catch (Exception e) {
                int retries = flowWarningDao.countRetryWarnings(stageInst.getFlowInstId(), null);
                if (retries >= MAX_EXPIRE_RETRY) {
                    logger.error("阶段超时处理失败且重试超限（{} 次），置 E 死信。flowInstId={}, stageCode={}",
                        retries, stageInst.getFlowInstId(), stageInst.getStageCode(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_DEAD_LETTER, "P", stageInst.getFlowInstId(),
                        null, stageInst.getModuleId(), stageInst.getStageCode(),
                        "重试" + retries + "次仍失败，转死信：" + e.getMessage(), "system");
                    stageInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
                    flowStageDao.updtStageTimerStatus(stageInst.getFlowInstId(), stageInst.getModuleId(), stageInst.getTimerStatus());
                } else {
                    logger.error("阶段超时处理失败（第 {} 次重试将安排），flowInstId={}, stageCode={}",
                        retries + 1, stageInst.getFlowInstId(), stageInst.getStageCode(), e);
                    saveFlowWarning(FlowWarning.WARNING_TYPE_RETRY, "P", stageInst.getFlowInstId(),
                        null, stageInst.getModuleId(), stageInst.getStageCode(),
                        "第 " + (retries + 1) + " 次重试失败：" + e.getMessage(), "system");
                }
                continue;
            }

            stageInst.setTimerStatus(FlowWarning.TIMER_STATUS_EXCEED);
            flowStageDao.updtStageTimerStatus(stageInst.getFlowInstId(), stageInst.getModuleId(), stageInst.getTimerStatus());
        }
    }

    /**
     * 超时处理共用的"终止流程"分支：流程置 F 并落库。
     *
     * @return 操作描述（写入预警信息）
     */
    private String expireEndFlow(FlowInstance flowInst, String message) {
        flowInst.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updateObject(flowInst);
        return message;
    }

    /**
     * 超时处理共用的"调用 DDE API"分支：合并流程/定义/实例对象为参数后调用超时 API。
     *
     * @param sceneDesc 场景前缀（节点超时/流程超时/阶段超时），用于日志与预警描述
     * @return 操作描述（含 API 返回值）
     */
    private String expireCallApi(String sceneDesc, String expireCallApi, String correlationId, Object... paramSources) {
        JSONObject params = new JSONObject();
        for (Object source : paramSources) {
            if (source != null) {
                params.putAll(JSONObject.from(source));
            }
        }
        logger.info("{}，自动运行api网关{}，参数:{}", sceneDesc, expireCallApi, params);
        // R-A：批次 correlationId 作为 CallApiLog.runId
        Object obj = runOptApi.directCallApi(expireCallApi, params, correlationId);
        return sceneDesc + "，自动运行api网关:" + JSON.toJSONString(obj);
    }

    private void runEventTask(int maxRows) {
        // 恢复认领超时的事件（处理实例崩溃后停留在 P 状态）重新入队
        flowEventManager.recoverStaleClaims(
            new Date(System.currentTimeMillis() - EVENT_CLAIM_TIMEOUT_MILLIS));
        // 获取所有事件 来处理
        List<FlowEventInfo> events = flowEventManager.listEventForOpt(maxRows);
        // 获取所有 时间事件的同步节点
        if (events != null && !events.isEmpty()) {
            for (FlowEventInfo eventInfo : events) {
                // 乐观认领（N→P）：集群多实例并发调度时同一事件只被一个实例处理，
                // 被抢先认领（返回 0）的直接跳过；处理结束由下方 updateEvent 置 S/F/E 终态
                if (flowEventManager.claimEvent(eventInfo) == 0) {
                    continue;
                }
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
                                Object ret = flowExecutionService.submitOpt(
                                        SubmitOptOptions.create().nodeInst(nodeInst.getNodeInstId()),
                                        WorkflowExecutionContext.builder()
                                                .correlationId(currentCorrelationId)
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
                flowEventManager.updateEvent(eventInfo);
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
                flowExecutionService.submitOpt(submitOptOptions, WorkflowExecutionContext.builder()
                        .correlationId(currentCorrelationId)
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
        currentCorrelationId = UUID.randomUUID().toString().replace("-", "");
        logger.info("工作流定时任务批次开始 correlationId={}", currentCorrelationId);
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
            logger.error("工作流定时任务步骤 {} 执行失败 correlationId={}", stepName, currentCorrelationId, e);
        }
    }

    /**
     * 构建并保存 FlowWarning 记录（6 个预警/expire 方法的公共逻辑）。
     * 字段值由调用方精确传入（含 null），与原各自构建行为完全一致。
     */
    private void saveFlowWarning(String warningType, String objType, String flowInstId,
            String nodeInstId, String moduleId, String stageCode, String message, String sendUsers) {
        FlowWarning flowWarning = new FlowWarning();
        flowWarning.setWarningType(warningType);
        flowWarning.setObjType(objType);
        flowWarning.setFlowInstId(flowInstId);
        flowWarning.setNodeInstId(nodeInstId);
        flowWarning.setModuleId(moduleId);
        flowWarning.setStageCode(stageCode);
        flowWarning.setWarningTime(DatetimeOpt.currentUtilDate());
        flowWarning.setWarningMsg(message);
        flowWarning.setSendUsers(sendUsers);
        flowWarningDao.saveNewObject(flowWarning);
    }
}
