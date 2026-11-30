package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.GeneralAlgorithm;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.compiler.VariableFormula;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowEventInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.*;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@Slf4j
public class FlowScriptRuntimeImpl implements FlowScriptRuntime {

    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;
    @Autowired
    FlowVariableDao flowVariableDao;
    @Autowired
    private FlowVariableService flowVariableService;
    @Autowired
    private FlowTeamService flowTeamService;
    @Autowired
    private FlowOrganizeService flowOrganizeService;
    @Autowired
    private FlowEventManager flowEventManager;
    @Autowired
    private NotificationCenter notificationCenter;
    /**
     * 关闭节点能力统一委托 {@link FlowExecutionService#closeNodeInstanceInside}。
     * Execution→Script（自动节点脚本执行）为正常依赖方向，Script→Execution 为反向依赖，用 @Lazy 破环。
     */
    @Autowired
    @Lazy
    private FlowExecutionService flowExecutionService;

    private boolean beginFunction(VariableFormula formula){
        String currWord = formula.skipAWord();
        if (!"(".equals(currWord)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.script_missing_left_paren"));
        }
        return true;
    }

    /**
     * 记录脚本函数被静默跳过的原因（参数为空、业务对象不存在等），
     * 保持"跳过"行为不变的同时让配置错误可观察、可定位。
     */
    private void logSkippedFunction(String funcName, FlowInstance flowInst, NodeInstance nodeInst, String reason) {
        if (log.isWarnEnabled()) {
            log.warn("流程脚本函数 {} 被跳过：{}。流程实例 {}，节点实例 {}。",
                funcName, reason,
                flowInst == null ? null : flowInst.getFlowInstId(),
                nodeInst == null ? null : nodeInst.getNodeInstId());
        }
    }

    private boolean endFunction(VariableFormula formula){
        if (!formula.seekToRightBracket()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.script_missing_right_paren"));
        }
        return true;
    }

    private Object getAFunctionParam(VariableFormula formula){
        Object object =  formula.calcFormula();
        String separatorString = formula.skipAWord();
        if(!",".equals(separatorString)) {
            formula.writeBackAWord(separatorString);
        }
        return object;
    }

    private List<Object> getAllFunctionParams(VariableFormula formula){
        Object object =  formula.calcFormula();
        String separatorString = formula.skipAWord();
        List<Object> params = new ArrayList<>(8);
        params.add(object);
        while(",".equals(separatorString)) {
            object =  formula.calcFormula();
            params.add(object);
            separatorString = formula.skipAWord();
        }
        formula.writeBackAWord(separatorString);
        return params;
    }

    /**
     * 运行流程脚本，流程脚本包括以下几个函数
     * setValue(字符串常量 name, 表达式 formula); // 计算变量
     * saveValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到流程的变量表中
     * saveSuperValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到流程的上级分支的变量表中
     * saveGlobalValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到流程的全局变量表中
     * saveParentValue(字符串常量 name, 表达式 formula); // 计算变量，并保存到父流程对应的节点中
     * setNextOptUser(表达式 user); // 设置下一个交互节点的操作人员
     * closeNodes(字符串常量 nodeCode); //根据环节代码关闭节点
     * closeAllIsolatedNodes();// 关闭所有游离节点
     * closeAllOtherNodes(); // 关闭所有其他节点，非本节点全部关闭
     * deleteFlowWorkTeam(字符串常量 roleCode);//清除角色
     * assignFlowWorkTeam(字符串常量 roleCode, 表达式 users);// 设置办件角色
     * deleteFlowOrganize(字符串常量 roleCode);// 清除机构组
     * assignFlowOrganize(字符串常量 roleCode, 表达式 units);// 设置办件机构
     * runIf(condition, functionA , functionB) // 条件控制语句
     * event(字符串常量 eventName[, 表达式 param]); // 向本流程发送流程事件
     * parentEvent(字符串常量 eventName[, 表达式 param]); // 向父流程发送流程事件
     * sendMessage(表达式 receivers, 表达式 subject, 表达式 content); // 发送系统通知消息
     * @param script  执行的脚本
     * @param flowInst 流程实例
     * @param nodeInst 节点实例
     * @param varTrans 变量
     * @param options  运行参数
     * @return 所有变量列表
     */
    @Override
    public Map<String, Object> runFlowScript(String script, FlowInstance flowInst, NodeInstance nodeInst,
                                             FlowVariableTranslate varTrans, FlowOptParamOptions options) {
        VariableFormula formula = new VariableFormula();
        Map<String, Object> retValueMap = new HashMap<>(16);
        formula.setFormula(script);
        formula.setTrans(varTrans);

        //Function<Object[], Object> func =  (arObjs) -> this::closeAllIsolatedNodes(flowInst) ;

        while (true) {
            LeftRightPair<String, Object> value = runWorkflowFunction(flowInst, nodeInst,
                    formula, varTrans, options);
            if (value != null) {
                retValueMap.put(value.getLeft(), value.getRight());
            }

            String separatorString = formula.skipAWord();
            while (Strings.CS.equalsAny(separatorString, ",", ";","(", ")")) {
                separatorString = formula.skipAWord();
            }
            if (StringUtils.isBlank(separatorString)) {
                break;
            }
            formula.writeBackAWord(separatorString);
        }
        return retValueMap;

    }


    @Override
    public Map<String, Object> runFlowScriptWithTranslate(String script, FlowInstance flowInst,
                                                          NodeInstance nodeInst, FlowOptParamOptions options) {
        // 变量翻译器构造依赖 DAO（父流程链/变量/机构/办件角色装载），收敛在服务层内完成
        FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
            nodeInst, flowInstanceDao, flowInst, flowVariableDao,
            flowOrganizeService, flowTeamService, options);
        return runFlowScript(script, flowInst, nodeInst, flowVarTrans, options);
    }

    public LeftRightPair<String, Object> runWorkflowFunction(FlowInstance flowInst, NodeInstance nodeInst,
                                                             VariableFormula formula, FlowVariableTranslate varTrans, FlowOptParamOptions options){
        String currWord = formula.skipAWord();
        if(StringUtils.isBlank(currWord)) {
            return null;
        }
        //currWord = currWord.toLowerCase(Locale.ROOT);
        //String funcName = currWord.toLowerCase();
        switch (currWord){
            case "setValue":
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if(name !=null && value !=null) {
                    varTrans.setInnerVariable(StringBaseOpt.castObjectToString(name), nodeInst.getRunToken(), value);
                    return new LeftRightPair<>(StringBaseOpt.castObjectToString(name),  value);
                }
                logSkippedFunction("setValue", flowInst, nodeInst, "name 或 value 参数为空");
            }
            break;
            case "saveValue":
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if(name !=null && value !=null) {
                    LeftRightPair<String, Object> retPair = new LeftRightPair<>(StringBaseOpt.castObjectToString(name),  value);
                    varTrans.setInnerVariable(retPair.getLeft(), nodeInst.getRunToken(), value);
                    flowVariableService.saveFlowNodeVariable(nodeInst.getFlowInstId(), nodeInst.getRunToken(),
                            retPair.getLeft(),  value);
                    return retPair;
                }
                logSkippedFunction("saveValue", flowInst, nodeInst, "name 或 value 参数为空");
            }
            break;

            case "saveGlobalValue":
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if(name !=null && value !=null) {
                    LeftRightPair<String, Object> retPair = new LeftRightPair<>(StringBaseOpt.castObjectToString(name),  value);
                    varTrans.setInnerVariable(retPair.getLeft(), NodeInstance.RUN_TOKEN_GLOBAL, value);
                    flowVariableService.saveFlowNodeVariable(nodeInst.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL,
                            retPair.getLeft(),  value);
                    return retPair;
                }
                logSkippedFunction("saveGlobalValue", flowInst, nodeInst, "name 或 value 参数为空");
            }
            break;

            case "saveSuperValue":
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if(name !=null && value !=null) {
                    String token = NodeInstance.calcSuperToken(nodeInst.getRunToken());
                    if(StringUtils.isBlank(token)){
                        token = NodeInstance.RUN_TOKEN_GLOBAL;
                    }
                    LeftRightPair<String, Object> retPair = new LeftRightPair<>(StringBaseOpt.castObjectToString(name),  value);
                    varTrans.setInnerVariable(retPair.getLeft(), token, value);
                    flowVariableService.saveFlowNodeVariable(nodeInst.getFlowInstId(), token,
                            retPair.getLeft(),  value);
                    return retPair;
                }
                logSkippedFunction("saveSuperValue", flowInst, nodeInst, "name 或 value 参数为空");
            }
            break;

            case "saveParentValue": // 设置父流程变量
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if(name == null || value == null){
                    logSkippedFunction("saveParentValue", flowInst, nodeInst, "name 或 value 参数为空");
                } else if(StringUtils.isBlank(flowInst.getPreNodeInstId())){
                    logSkippedFunction("saveParentValue", flowInst, nodeInst, "流程没有父节点（preNodeInstId 为空）");
                } else {
                    NodeInstance preNodeInst = nodeInstanceDao.getObjectWithReferences(flowInst.getPreNodeInstId());
                    if(preNodeInst == null){
                        logSkippedFunction("saveParentValue", flowInst, nodeInst, "父节点实例不存在: " + flowInst.getPreNodeInstId());
                        return null;
                    }
                    String token = preNodeInst.getRunToken();
                    if(StringUtils.isBlank(token)){
                        token = NodeInstance.RUN_TOKEN_GLOBAL;
                    }
                    LeftRightPair<String, Object> retPair = new LeftRightPair<>(StringBaseOpt.castObjectToString(name),  value);
                    flowVariableService.saveFlowNodeVariable(preNodeInst.getFlowInstId(), token,
                            retPair.getLeft(),  value);
                    return retPair;
                }
            }
            break;

            case "setNextOptUser": {
                if (!beginFunction(formula)) {
                    return null;
                }
                Object param = getAFunctionParam(formula);
                endFunction(formula);
                if (param != null) {
                    String lockedUser =
                            StringBaseOpt.castObjectToString(param);
                    if (StringUtils.isNotBlank(lockedUser)) {
                        return new LeftRightPair<>("_lock_user", lockedUser);
                    }
                }
            }
            break;
            case "closeNodes": { //closeNodes(nodeCode); //根据环节代码关闭节点
                if(!beginFunction(formula)){
                    return null;
                }
                Object param = getAFunctionParam(formula);
                endFunction(formula);
                if (param!=null) {
                    String nodecode = StringBaseOpt.castObjectToString(param);
                    if(StringUtils.isNotBlank(nodecode)) {
                        closeNodes(nodecode, flowInst);
                    }
                }
            }
            break;
            case "closeAllIsolatedNodes": //closeAllIsolatedNodes();// 关闭所有游离节点
                if(!beginFunction(formula)){
                    return null;
                }
                endFunction(formula);
                closeAllIsolatedNodes(flowInst);
                break;

            case "closeAllOtherNodes": //closeAllOtherNodes(); // 关闭所有其他节点，非本节点全部关闭
                if(!beginFunction(formula)){
                    return null;
                }
                endFunction(formula);
                closeAllOtherNodes(flowInst, nodeInst);
                break;

            case "deleteFlowWorkTeam":{
                if(!beginFunction(formula)){
                    return null;
                }
                Object param = getAFunctionParam(formula);
                endFunction(formula);
                if (param!=null) {
                    String roleCode = StringBaseOpt.castObjectToString(param);
                    if(StringUtils.isNotBlank(roleCode)){
                        flowTeamService.deleteFlowWorkTeam(flowInst.getFlowInstId(), roleCode, nodeInst.getRunToken(), null);
                    }
                }
                break;
            }

            case "assignFlowWorkTeam"://setFlowTeam(roleCode, users);// 设置办件角色
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if (name == null || value==null) {
                    break;
                }
                String roleCode = StringBaseOpt.castObjectToString(name);
                if(StringUtils.isNotBlank(roleCode)) {
                    flowTeamService.assignFlowWorkTeam(flowInst.getFlowInstId(), roleCode,
                            nodeInst.getRunToken(),
                            StringBaseOpt.objectToStringList(value));
                }
            }
            break;

            case "deleteFlowOrganize":{
                if(!beginFunction(formula)){
                    return null;
                }
                Object param = getAFunctionParam(formula);
                endFunction(formula);
                if (param!=null) {
                    String roleCode = StringBaseOpt.castObjectToString(param);
                    if(StringUtils.isNotBlank(roleCode)){
                        flowOrganizeService.deleteFlowOrganize(flowInst.getFlowInstId(), roleCode);
                    }
                }
                break;
            }

            case "assignFlowOrganize"://setFlowOrganize(roleCode, units);// 设置办件机构
            {
                if(!beginFunction(formula)){
                    return null;
                }
                Object name = getAFunctionParam(formula);
                Object value = getAFunctionParam(formula);
                endFunction(formula);
                if (name == null || value==null) {
                    break;
                }
                String roleCode = StringBaseOpt.castObjectToString(name);
                if(StringUtils.isNotBlank(roleCode)) {
                    flowOrganizeService.assignFlowOrganize(flowInst.getFlowInstId(), roleCode,
                            StringBaseOpt.objectToStringList(value), "来自脚本引擎的授权");
                }
            }
            break;

            case "event":{ //发送流程消息
                if(!beginFunction(formula)){
                    return null;
                }
                List<Object> params =  getAllFunctionParams(formula);
                endFunction(formula);
                if(params.isEmpty()){
                    logSkippedFunction("event", flowInst, nodeInst, "缺少 eventName 参数");
                    return null;
                }
                FlowEventInfo eventInfo = new FlowEventInfo();
                eventInfo.setFlowInstId(flowInst.getFlowInstId());
                eventInfo.setSenderUser(GeneralAlgorithm.nvl(nodeInst.getUserCode(), "system"));
                eventInfo.setEventName(StringBaseOpt.castObjectToString(params.get(0)));
                if(params.size()>1) {
                    eventInfo.setEventParam(StringBaseOpt.castObjectToString(params.get(1)));
                }
                flowEventManager.saveNewEvent(eventInfo);
                break;
            }

            case "parentEvent":{ //发送流程消息
                if(!beginFunction(formula)){
                    return null;
                }
                List<Object> params =  getAllFunctionParams(formula);
                endFunction(formula);
                if(params.isEmpty()){
                    logSkippedFunction("parentEvent", flowInst, nodeInst, "缺少 eventName 参数");
                    return null;
                }
                FlowEventInfo eventInfo = new FlowEventInfo();
                eventInfo.setFlowInstId(flowInst.getPreInstId());
                eventInfo.setSenderUser(GeneralAlgorithm.nvl(nodeInst.getUserCode(), "system"));
                eventInfo.setEventName(StringBaseOpt.castObjectToString(params.get(0)));
                if(params.size()>1) {
                    eventInfo.setEventParam(StringBaseOpt.castObjectToString(params.get(1)));
                }
                flowEventManager.saveNewEvent(eventInfo);

                break;
            }

            case "sendMessage":{ //发送通知消息
                if(!beginFunction(formula)){
                    return null;
                }
                List<Object> params =  getAllFunctionParams(formula);
                endFunction(formula);
                if(params.size()<3){
                    logSkippedFunction("sendMessage", flowInst, nodeInst, "需要 receivers/subject/content 三个参数");
                    return null;
                }
                notificationCenter.sendMessage("system", StringBaseOpt.objectToStringList(params.get(0)),
                        NoticeMessage.create().topUnit(flowInst.getTopUnit()).module("workflow").method("submit").subject(
                                        StringBaseOpt.castObjectToString(params.get(1)))
                                .content(
                                        Pretreatment.mapTemplateString(StringBaseOpt.castObjectToString(params.get(2)), varTrans)));

                break;
            }

            case "runIf":{
                if(!beginFunction(formula)){
                    return null;
                }
                Object condition = getAFunctionParam(formula);
                if(BooleanBaseOpt.castObjectToBoolean(condition, false)){
                    LeftRightPair<String, Object> trueRet =
                            runWorkflowFunction( flowInst,  nodeInst, formula, varTrans, options);
                    endFunction(formula);
                    return trueRet;
                } else {
                    formula.skipAOperand();
                    String aWord = formula.skipAWord();
                    if(",".equals(aWord)) {
                        LeftRightPair<String, Object> falseRet =
                                runWorkflowFunction(flowInst, nodeInst, formula, varTrans, options);
                        endFunction(formula);
                        return falseRet;
                    } // else ")".equals(aWord);
                }
            }
            break;

            default:
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.611.unknown_script_func", currWord));
        }

        return null;
    }

    private void closeNodes(String nodeCode, FlowInstance flowInst) {
        if(flowInst.getFlowNodeInstances().isEmpty()){
            flowInstanceDao.fetchObjectReference(flowInst, "flowNodeInstances");
        }
        List<NodeInstance> activeNodes = flowInst.getActiveNodeInstances();
        for(NodeInstance ni : activeNodes){
            String nc = ni.getNodeCode();
            if(nc!=null) {
                nodeInstanceDao.fetchObjectReference(ni, "node");
                nc = ni.getNodeCode();
            }
            if(Strings.CS.equals(nodeCode, nc)){
                flowExecutionService.closeNodeInstanceInside(List.of(ni), DatetimeOpt.currentUtilDate(),
                        "system", NodeInstance.NODE_STATE_FORCE);
            }
        }
    }

    public void closeAllIsolatedNodes(FlowInstance flowInst) {
        if(flowInst.getFlowNodeInstances().isEmpty()){
            flowInstanceDao.fetchObjectReference(flowInst, "flowNodeInstances");
        }
        List<NodeInstance> activeNodes = flowInst.getActiveNodeInstances();
        for(NodeInstance ni : activeNodes){
            if (ni.getRunToken().contains(NodeInstance.RUN_TOKEN_ISOLATED)) {
                flowExecutionService.closeNodeInstanceInside(List.of(ni), DatetimeOpt.currentUtilDate(),
                        "system", NodeInstance.NODE_STATE_FORCE);
            }
        }
    }

    private void closeAllOtherNodes( FlowInstance flowInst, NodeInstance nodeInst) {
        if(flowInst.getFlowNodeInstances().isEmpty()){
            flowInstanceDao.fetchObjectReference(flowInst, "flowNodeInstances");
        }
        List<NodeInstance> activeNodes = flowInst.getActiveNodeInstances();
        for(NodeInstance ni : activeNodes){
            if (! Strings.CS.equals(ni.getRunToken(), nodeInst.getRunToken())) {
                flowExecutionService.closeNodeInstanceInside(List.of(ni), DatetimeOpt.currentUtilDate(),
                        "system", NodeInstance.NODE_STATE_FORCE);
            }
        }
    }

}
