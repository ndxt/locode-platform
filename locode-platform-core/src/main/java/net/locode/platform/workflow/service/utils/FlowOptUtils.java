package net.locode.platform.workflow.service.utils;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.ExtendFunc;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.compiler.VariableTranslate;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.context.MessageSource;

import java.util.*;
import java.util.function.Supplier;

public abstract class FlowOptUtils {
    //private static final Logger logger = LoggerFactory.getLogger(FlowOptUtils.class);

    /**
     * 统一 i18n 消息获取（默认文本 "Message:&lt;code&gt;"），供各 Service 复用，
     * 消除多个 Impl 各自复制 private getI18nMessage 的重复。
     */
    public static String getI18nMessage(MessageSource messageSource, String code, Locale locale, Object... args) {
        return messageSource.getMessage(code, args, "Message:" + code, locale);
    }

    /**
     * 创建流程实例
     */
    public static FlowInstance createFlowInst(VariableTranslate varTrans, String topUnit, String unitcode, String usercode,
                                              FlowInfo wf, String flowInstId, String timeLimitStr,
                                              WorkCalendarManager workDayManager) {
        if(StringUtils.isBlank(topUnit)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.topunit_required"));
        }
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId(flowInstId);
        flowInst.setFlowCode(wf.getFlowCode());
        flowInst.setFlowVersion(wf.getFlowVersion());
        flowInst.setApplicationId(wf.getApplicationId());
        flowInst.setModuleId(wf.getModuleId());
        flowInst.setUnitCode(unitcode);
        flowInst.setUserCode(usercode);
        flowInst.setPreNodeInstId("");
        flowInst.setTopUnit(topUnit);
        flowInst.setPreInstId("");
        flowInst.setIsSubInst(false);
        flowInst.setInstState(FlowInstance.FLOW_STATE_NORMAL);// "N"
        flowInst.setCreateTime(new Date(System.currentTimeMillis()));
        String timeLimit = wf.getTimeLimit();
        if (StringUtils.isNotBlank(timeLimitStr)) {
            timeLimit = timeLimitStr;
        }
        flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_NO_LIMIT);

        if (StringUtils.isNotBlank(timeLimit) && !NodeInfo.TIME_EXPIRE_OPT_NONE.equals(wf.getExpireOpt())) {
            // 不计时F 、计时T(有期限)、暂停P  忽略(无期限) F
            flowInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);
            Date today = DatetimeOpt.currentUtilDate();
            flowInst.setDeadlineTime(calcTimeLimit(varTrans, topUnit, today, timeLimit, workDayManager, false));
            flowInst.setWarningTime(calcTimeLimit(varTrans, topUnit,
                flowInst.getDeadlineTime(), wf.getWarningParam(), workDayManager, true));
        }

        return flowInst;
    }

    public static Date calcTimeLimit(VariableTranslate varTrans, String topUnit, Date  currentDate, String timeLimitStr,
                                     WorkCalendarManager workDayManager, boolean isMinus ) {
        if(StringUtils.isBlank(timeLimitStr)) {
            return currentDate;
        }
        DateTimeSpan deadLine;
        String tlt = timeLimitStr.trim();
        if (tlt.charAt(0)=='=') {
            Object object = VariableFormula.calculate(tlt.substring(1), varTrans);
            if(object instanceof Date date){
                return date;
            }
            deadLine = DateTimeSpan.from(object);
        }else {
            deadLine = new DateTimeSpan(tlt);
        }
        if(deadLine == null) {
            return currentDate;
        }
        if(isMinus){
            deadLine.setTimeSpan( - deadLine.getTimeSpan());
        }
        return workDayManager.calcWorkingDeadline(topUnit, currentDate, deadLine);

    }

    /**
     * 将两个日期之间的自然时间差换算为工作时间
     * 用自然时间差减去区间内非工作日(整天)的时间
     * 和 WorkCalendarManager.calcWorkingDeadline 顺延非工作日的规则互逆
     */
    private static DateTimeSpan calcWorkTimeSpan(String topUnit, Date beginDate, Date endDate,
                                                 WorkCalendarManager workDayManager) {
        DateTimeSpan span = DateTimeSpan.calcDateTimeSpan(beginDate, endDate);
        if (span.isPositiveTimeSpan()) {
            int holidays = workDayManager.calcHolidays(topUnit, beginDate, endDate);
            if (holidays > 0) {
                span.setTimeSpan(span.getTimeSpan() - holidays * DateTimeSpan.DAY_MILLISECONDS);
            }
        }
        return span;
    }

    public static void calcNodeInstTimeLimit(NodeInstance nodeInst, String timeLimit,
                                             FlowInstance flowInst, NodeInstance preNodeInst,
                                             FlowInfo flowInfo, NodeInfo node,
                                             FlowVariableTranslate varTrans,
                                             WorkCalendarManager workDayManager) {
        DateTimeSpan extend = new DateTimeSpan();
        if (NodeInfo.TIME_LIMIT_INHERIT_LEAD.equals(node.getInheritType())) {
            if (preNodeInst != null // && !FlowWarning.TIMER_STATUS_NOLIMIT.equals(preNodeInst.getTimerStatus())
                && preNodeInst.getLastUpdateTime() != null && preNodeInst.getDeadlineTime() != null
                && preNodeInst.getLastUpdateTime().before(preNodeInst.getDeadlineTime())) {

                extend = calcWorkTimeSpan(flowInst.getTopUnit(),
                    preNodeInst.getLastUpdateTime(), preNodeInst.getDeadlineTime(), workDayManager);

            }
        } else if (NodeInfo.TIME_LIMIT_INHERIT_ASSIGNED.equals(node.getInheritType())) {
            //flowInst.
            List<NodeInfo> nodes = flowInfo.listNodesByNodeCode(node.getInheritNodeCode());
            NodeInstance inhertInst = null;
            for (NodeInfo thisNode : nodes) {
                NodeInstance tempInst = flowInst.findLastSameNodeInst
                    (thisNode.getNodeId(), nodeInst, nodeInst.getNodeInstId());
                //指定节点还没有实例 不继承 继承时间为0
                if (tempInst == null) {
                    continue;
                }
                if (inhertInst == null || inhertInst.getCreateTime().before(tempInst.getCreateTime()))//大小于
                    inhertInst = tempInst;
            }

            if (inhertInst != null // && !FlowWarning.TIMER_STATUS_NOLIMIT.equals(inhertInst.getTimerStatus())
                && inhertInst.getLastUpdateTime() != null && inhertInst.getDeadlineTime() != null
                && inhertInst.getLastUpdateTime().before(inhertInst.getDeadlineTime())) {

                extend = calcWorkTimeSpan(flowInst.getTopUnit(),
                    inhertInst.getLastUpdateTime(), inhertInst.getDeadlineTime(), workDayManager);

            }
        }

        Date today = DatetimeOpt.currentUtilDate();
        nodeInst.setDeadlineTime(calcTimeLimit(varTrans, flowInst.getTopUnit(), today, timeLimit, workDayManager, false));
        if(extend.isPositiveTimeSpan()){
            nodeInst.setDeadlineTime(workDayManager.calcWorkingDeadline(
                flowInst.getTopUnit(), nodeInst.getDeadlineTime(), extend));
        }
        nodeInst.setWarningTime(calcTimeLimit(varTrans, flowInst.getTopUnit(),
            nodeInst.getDeadlineTime(), node.getWarningParam(), workDayManager, true));
    }

    /**
     * 创建节点实例
     * 同时生产创建节点日志
     * N 正常  B 已回退    C 完成   F被强制结束
     * P 暂停   W 等待子流程返回   S 等等前置节点（可能是多个）完成
     */
    public static NodeInstance createNodeInst(String unitcode, String createUser,
                                              FlowInstance flowInst, NodeInstance preNodeInst,
                                              FlowInfo flowInfo, NodeInfo node, FlowTransition trans,
                                              FlowVariableTranslate varTrans,
                                              WorkCalendarManager workDayManager) {
        NodeInstance nodeInst = new NodeInstance();
        nodeInst.setFlowInstId(flowInst.getFlowInstId());
        Date updateTime = DatetimeOpt.currentUtilDate();
        nodeInst.setNodeId(node.getNodeId());
        nodeInst.setUnitCode(unitcode);
        nodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        nodeInst.setTaskAssigned(NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        //给一个默认的令牌 T
        nodeInst.setRunToken(NodeInstance.RUN_TOKEN_GLOBAL);
        nodeInst.setLastUpdator(createUser);
        nodeInst.setCreateTime(updateTime);
        nodeInst.setLastUpdateTime(updateTime);
        nodeInst.setRoleCode(node.getRoleCode());
        nodeInst.setRoleType(node.getRoleType());
        nodeInst.setStageCode(node.getStageCode());
        //计算节点的期限

        if(preNodeInst!=null) {
            nodeInst.setPrevNodeInstId(preNodeInst.getNodeInstId());
        }

        //计算节点的期限
        //I ： 未设置（ignore 默认 ）、N 无 (无期限 none ) 、 F 每实例固定期限 fix 、C 节点固定期限  cycle。
        // I 忽略，N 无，F 固定期限，C 循环
        String timeLimit, timeLimitType;
        if (trans==null || trans.getLimitType() == null || NodeInfo.TIME_LIMIT_TYPE_IGNORE.equals(trans.getLimitType())) {
            timeLimit = node.getTimeLimit();
            timeLimitType = node.getLimitType();
        } else {
            timeLimit = trans.getTimeLimit();
            timeLimitType = trans.getLimitType();
        }

        if(Strings.CS.equalsAny(timeLimitType, NodeInfo.TIME_LIMIT_TYPE_FIX, NodeInfo.TIME_LIMIT_TYPE_CYCLE)){
            nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);
            if (NodeInfo.TIME_LIMIT_TYPE_CYCLE.equals(timeLimitType)) {
                NodeInstance sameInst = flowInst.findLastSameNodeInst(nodeInst.getNodeId(), nodeInst, nodeInst.getNodeInstId());
                if (sameInst != null) {
                    nodeInst.setDeadlineTime(sameInst.getDeadlineTime());
                    nodeInst.setWarningTime(sameInst.getWarningTime());
                    // 是否需要重复预警
                    // nodeInst.setTimerStatus(sameInst.getTimerStatus());
                } else {
                    calcNodeInstTimeLimit(nodeInst, timeLimit,
                        flowInst, preNodeInst, flowInfo, node, varTrans, workDayManager);
                }
            } else if (NodeInfo.TIME_LIMIT_TYPE_FIX.equals(timeLimitType)) {
                //nodeInst.setTimeLimit( new DateTimeSpan(timeLimit).toNumber() );
                calcNodeInstTimeLimit(nodeInst, timeLimit,
                    flowInst, preNodeInst, flowInfo, node, varTrans, workDayManager);
            }
        } else {
            nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_NO_LIMIT);
        }
        return nodeInst;
    }

     /**
     * @param usercode 操作用户
     * @param flowInstId 流程实例ID
     * @param logDetail 操作说明
     * @return ActionLog
     */
     public static OperationLog createActionLog(String topUnit, String usercode,
                                                String flowInstId, String logDetail) {
         return OperationLog.create().topUnit(topUnit)
             .module("workflow").tag(flowInstId)
             .user(usercode).content(logDetail);
     }
    /**
     * @param usercode 操作用户
     * @param nodeInst 流程节点实例
     * @param node 节点信息
     * @param logDetail 操作说明
     * @return ActionLog
     */
    public static OperationLog createActionLog(String topUnit, String usercode,
                                               NodeInstance nodeInst, String logDetail, NodeInfo node) {
        OperationLog actionLog = createActionLog(topUnit, usercode,
             nodeInst.getFlowInstId(), logDetail)
            .unit(nodeInst.getUnitCode())
            .oldObject(nodeInst.getNodeInstId());
        if (node != null) {
            actionLog.setNewValue(usercode + ":" + node.getRoleType() + ":" + node.getRoleCode());
        }
        return actionLog;
    }

    /**
     * @param flowInst 流程实例
     * @param endType  C 完成 F强制结束
     */
    public static void endInstance(FlowInstance flowInst, String endType, String userCode, FlowInstanceDao flowInstanceDao) {
        flowInst.setInstState(endType);
        Date updateTime = DatetimeOpt.currentUtilDate();
        flowInst.setLastUpdateTime(updateTime);
        flowInst.setLastUpdator(userCode);
        for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
            //if("N".equals(ni.getNodeState())||"P".equals(ni.getNodeState())
            //||"S".equals(ni.getNodeState())||"W".equals(ni.getNodeState())){
            if ("W".equals(ni.getNodeState())) { //结束子流程
                FlowInstance subFlowInst = flowInstanceDao.getObjectById(ni.getSubFlowInstId());
                if (subFlowInst != null && !"F,C".contains(subFlowInst.getInstState())) {
                    endInstance(subFlowInst, "F", userCode, flowInstanceDao);
                    flowInstanceDao.updateObject(subFlowInst);
                }
            }
        }
    }

    public static FlowVariableTranslate createVariableTranslate(
            NodeInstance nodeInstance, FlowInstanceDao flowInstanceDao, FlowInstance flowInstance,
            FlowVariableDao flowVariableDao, FlowOrganizeService flowOrganizeService,
            FlowTeamService flowTeamService,
            FlowOptParamOptions options) {
        assert flowInstance != null;
        FlowVariableTranslate flowVarTrans = new FlowVariableTranslate(nodeInstance, flowInstance);
        List<String> flowInstPath = new ArrayList<>();
        FlowInstance tempInstance = flowInstance;
        while(tempInstance!=null) {
            flowInstPath.add(tempInstance.getFlowInstId());
            if(StringUtils.isBlank(tempInstance.getPreInstId())){
                tempInstance = null;
            }else{
                tempInstance = flowInstanceDao.getObjectById(tempInstance.getPreInstId());
            }
        }

        if(StringUtils.isNotBlank(flowInstance.getFlowGroupId())){
            flowInstPath.add(flowInstance.getFlowGroupId());
        }

        if (nodeInstance == null) {
            // 创建流程实例的时候，nodeInstance为null
            nodeInstance = new NodeInstance();
        }else {
            flowVarTrans.setInnerVariable("__DP", nodeInstance.getRunToken(), nodeInstance.getUnitCode());
            flowVarTrans.setInnerVariable("__UP", nodeInstance.getRunToken(), nodeInstance.getUserCode());
        }
        // 添加内置变量
        flowVarTrans.setInnerVariable("__DF", nodeInstance.getRunToken(), flowInstance.getUnitCode());
        flowVarTrans.setInnerVariable("__UF", nodeInstance.getRunToken(), flowInstance.getUserCode());
        // 优先加载本流程的变量
        if(options != null && options.getVariables() != null && !options.getVariables().isEmpty()) {
            for(Map.Entry<String, Object> ent : options.getVariables().entrySet()) {
                flowVarTrans.setInnerVariable(ent.getKey(), nodeInstance.getRunToken(), ent.getValue());
            }
        }

        if(options != null && options.getGlobalVariables() != null && !options.getGlobalVariables().isEmpty()) {
            for(Map.Entry<String, Object> ent : options.getGlobalVariables().entrySet()) {
                flowVarTrans.setInnerVariable(ent.getKey(), NodeInstance.RUN_TOKEN_GLOBAL, ent.getValue());
            }
        }

        List<FlowVariable> flowVariables = new ArrayList<>(64);
        for (String s : flowInstPath) {
            List<FlowVariable> tempVariables = flowVariableDao.listFlowVariables(s);
            if (tempVariables != null && !tempVariables.isEmpty()) {
                flowVariables.addAll(tempVariables);
            }
        }
        // 加载变量的默认值
        List<FlowVariable> defaultVariables = flowVariableDao.listFlowDefaultVariables(
            flowInstance.getFlowInstId(), flowInstance.getModuleId());
        if(defaultVariables != null && !defaultVariables.isEmpty()){
            flowVariables.addAll(defaultVariables);
        }
        flowVarTrans.setFlowVariables(flowVariables);

        Map<String, List<String>> flowOrgs = new HashMap<>(64);
        for(int i = flowInstPath.size()-1; i>=0; i--){
            Map<String, List<String>> tempOrgs = flowOrganizeService.viewFlowOrganize(flowInstPath.get(i));
            if (tempOrgs != null && !tempOrgs.isEmpty())
                flowOrgs.putAll(tempOrgs);
        }
        flowVarTrans.setFlowOrganizes(flowOrgs);

        List<FlowWorkTeam> flowTeams =  new ArrayList<>(64);
        for(int i = flowInstPath.size()-1; i>=0; i--){
            List<FlowWorkTeam> tempTeams = flowTeamService.viewFlowWorkTeam(flowInstPath.get(i));
            if (null!=tempTeams)
                flowTeams.addAll(tempTeams);
        }
        flowVarTrans.setFlowWorkTeam(flowTeams);

        return flowVarTrans;
    }

    public static Map<String, ExtendFunc> createExtendFuncMap(Supplier<UserUnitFilterCalcContext> supplierContent) {
        Map<String, ExtendFunc> extendFuncs = new HashMap<>(12);
        extendFuncs.put(
            "userRank",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                return context.getUserRank(StringBaseOpt.castObjectToString(a[0]));
            }
        );
        extendFuncs.put(
            "userType",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                UserInfo ui = context.getUserInfoByCode(StringBaseOpt.castObjectToString(a[0]));
                if (ui == null) {
                    return "";
                }
                return ui.getUserType();
            }
        );
        extendFuncs.put(
            "unitType",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                UnitInfo ui = context.getUnitInfoByCode(StringBaseOpt.castObjectToString(a[0]));
                if (ui == null) {
                    return "";
                }
                return ui.getUnitType();
            }
        );

        extendFuncs.put(
            "userUnits",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                List<UserUnit> userUnits =
                    context.listUserUnits(StringBaseOpt.castObjectToString(a[0]));
                return CollectionsOpt.mapCollectionToSet(userUnits, UserUnit::getUnitCode);
            }
        );
        extendFuncs.put(
            "unitUsers",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                List<UserUnit> userUnits =
                    context.listUnitUsers(StringBaseOpt.castObjectToString(a[0]));
                return CollectionsOpt.mapCollectionToSet(userUnits, UserUnit::getUserCode);
            }
        );

        extendFuncs.put(
            "userRoles",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                String userCode = StringBaseOpt.castObjectToString(a[0]);
                String userType = SysUserFilterEngine.ROLE_TYPE_XZ;
                if (a.length > 1) {
                    userType = StringBaseOpt.castObjectToString(a[1]);
                }
                if (SysUserFilterEngine.ROLE_TYPE_SYSTEM.equals(userType)) {
                    List<UserRole> roles = context.listUserRoles(userCode);
                    return CollectionsOpt.mapCollectionToSet(roles, UserRole::getRoleCode);
                } else if (SysUserFilterEngine.ROLE_TYPE_GW.equals(userType)) {
                    List<UserUnit> userUnits = context.listUserUnits(userCode);
                    return CollectionsOpt.mapCollectionToSet(userUnits, UserUnit::getUserStation);
                } else {
                    List<UserUnit> userUnits = context.listUserUnits(userCode);
                    return CollectionsOpt.mapCollectionToSet(userUnits, UserUnit::getUserRank);
                }
            }
        );
        extendFuncs.put(
            "calcUnits",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                return UserUnitCalcEngine.calcUnitsByExp(context, StringBaseOpt.castObjectToString(a[0]));
            }
        );
        extendFuncs.put(
            "calcUsers",
            (trans, a) -> {
                UserUnitFilterCalcContext context = supplierContent.get();
                if (a == null || a.length < 1) {
                    return null;
                }
                return UserUnitCalcEngine.calcOperators(context, StringBaseOpt.castObjectToString(a[0]));
            }
        );
        return extendFuncs;
    }

    public static Map<String, ExtendFunc> createExtendFuncMap(UserUnitFilterCalcContext calcContext) {
        return createExtendFuncMap( () -> calcContext);
    }
}
