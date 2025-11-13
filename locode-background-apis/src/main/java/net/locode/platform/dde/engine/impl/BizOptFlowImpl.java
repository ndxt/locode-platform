package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.file.FileIOOpt;
import jakarta.annotation.PostConstruct;
import jakarta.validation.constraints.NotNull;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.BizOptFlow;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.*;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.HttpReceiveJSON;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;

/**
 * 业务流
 *
 * @author codefan@sina.com
 */
@Service("bizOptFlow")
public class BizOptFlowImpl implements BizOptFlow {

    protected static final Logger logger = LoggerFactory.getLogger(BizOptFlowImpl.class);
    public static final String RETURN_RESULT_ALL_DATASET = "1";
    public static final String RETURN_RESULT_STATE = "2";
    public static final String RETURN_RESULT_DATASET = "3";
    //RETURN_DATA_AS_RAW
    public static final String RETURN_RESULT_ORIGIN = "4";
    public static final String RETURN_RESULT_ERROR = "5";
    public static final String RETURN_RESULT_FILE = "6";
    public static final String RETURN_RESULT_INNER_DATA = "7";

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private MetaObjectService metaObjectService;

    @Autowired
    private FileInfoOpt fileInfoOpt;

    @Autowired
    @NotNull
    private OperationLogWriter operationLogWriter;

    private final Map<String, BizOperation> allOperations;

    public BizOptFlowImpl() {
        allOperations = new HashMap<>(150);
    }

    @PostConstruct
    public void init() {
        //allOperations.put(ConstantValue.SCHEDULER, (bizModel1, bizOptNode1, dataOptContext) -> BuiltInOperation.runStart(bizModel1, bizOptNode1));//模块调度
        allOperations.put("start", (bizModel, bizOptNode, dataOptContext) -> ResponseData.successResponse);

        //--------添加 文件获取函数，用于 excel中的图片加载
        DataSetOptUtil.extendFuncs.put("loadFile", (trans,a) -> {
            try {
                InputStream is = fileInfoOpt.loadFileStream(StringBaseOpt.castObjectToString(a[0]));
                return FileIOOpt.readBytesFromInputStream(is);
            } catch (IOException e) {
                return null;
            }
        });
    }

    @Override
    public void registerOperation(String key, BizOperation opt) {
        allOperations.put(key, opt);
    }

    private DataOptResult runInner(IOptApiInfo dataPacket, DataOptContext dataOptContext) throws Exception {
        //LOGID name
        BizModel bizModel = new BizModel(dataOptContext.getLogId());
        bizModel.setCallStackData(dataOptContext.getCallStackData());
        DataOptStep dataOptStep = dataPacket.attainDataOptStep();
        dataOptContext.setNeedRollback(dataPacket.getNeedRollback());
        dataOptContext.setModuleId(dataPacket.getModuleId());
        dataOptContext.setLogLevel(dataPacket.getLogLevel());
        dataOptContext.setOptApiId(dataPacket.getOptApiId());
        dataOptContext.setAppId(dataPacket.getAppId());
        runModule(bizModel, dataOptStep, dataOptContext);
        return bizModel.getOptResult();
    }

    @Override
    public DataOptResult run(OptApiInfo dataPacket, DataOptContext dataOptContext) throws Exception {
        try {
            DataOptResult result = runInner(dataPacket, dataOptContext);
            AbstractSourceConnectThreadHolder.commitAndRelease();
            return result;
        } catch (Exception exception) {
            AbstractSourceConnectThreadHolder.rollbackAndRelease();
            throw exception;
        }
    }

    /**
     * TODO 模块调用，现在是顺序结构，需要修改为 拓扑排序的方式
     * @param bizModel 业务模型
     * @param dataOptStep 步骤
     * @param dataOptContext 上下文
     * @throws Exception 异常
     */
    private void runModule(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {
        dataOptStep.setStartStep();
        while (true) {
            if (dataOptStep.isEndStep()) {
                return;
            }
            runStep(bizModel, dataOptStep, dataOptContext);
        }
    }

    private void runStep(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {
        OptNode stepNode = dataOptStep.getCurrentStep();//.getJSONObject("properties");
        String stepType = stepNode.getType();
        //返回节点
        if (ConstantValue.RESULTS.equals(stepType)) {
            //bizModel.getOptResult().setResultObject(returnResult(bizModel, dataOptStep));
            returnResult(bizModel, dataOptStep, dataOptContext);
            //debug 时把返回结果也记录到日志中
            if ((ConstantValue.LOGLEVEL_CHECK_DEBUG & dataOptContext.getLogLevel()) != 0) {
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(bizModel.getOptResult().toResponseData().toJSONString());
            }
            dataOptStep.setEndStep();
            return;
        }
        if (ConstantValue.BRANCH.equals(stepType)) {
            calcBranchStep(bizModel, dataOptStep, dataOptContext);
            return;
        }
        // 模块调用
        if (ConstantValue.SCHEDULER.equals(stepType)) {
            // 先将第一个api的请求数据暂存起来，等模块调度结束后需要恢复回去，
            // 这样做的目的是为了解决另第二个api的参数不能影响到第一个api的参数 参数的作用域不同
            Map<String, Object> stackData = bizModel.dumpStackData();
            moduleSchedule(bizModel, dataOptStep, dataOptContext);
            bizModel.restoreStackData(stackData);
        } else if (ConstantValue.CYCLE.equals(stepType)) {
            //当节点为“结束循环”时，将对应的循环节点信息set到json中
            runCycle(bizModel, dataOptStep, dataOptContext);
        } else {
            runOneStepOpt(bizModel, dataOptStep, dataOptContext);
        }

        if (dataOptStep.isEndStep()) {
            return;
        }

        //断点调试，指定节点数据返回； 除了通过 断点判断 还可以通过 step 判断（计步骤）；
        if (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType())) {
            boolean isBreak = dataOptContext.getBreakStepNo() != -1 ?
                dataOptStep.getStepNo() >= dataOptContext.getBreakStepNo() :
                StringUtils.equals(dataOptContext.getDebugId(), stepNode.getId());

            if (isBreak) {
                String currentNodeId = stepNode.getId();
                JSONObject bizData = new JSONObject();
                JSONObject dump = new JSONObject();
                dump.put("allNodeData", bizModel.getBizData());
                dump.put("stackData", bizModel.dumpStackData());
                //添加计步器
                bizData.put("stepNo", dataOptStep.getStepNo());
                //添加当前节点数据
                Object currentNodeData = bizModel.getDataSet(currentNodeId);
                if (currentNodeData == null) {
                    currentNodeData =
                        CollectionsOpt.createHashMap("message",
                            dataOptContext.getI18nMessage("dde.705.no_data_was_generated"));
                }
                bizData.put("currentNodeData", currentNodeData);
                bizData.put("dump", dump);
                //添加断点调试的返回结果
                bizModel.getOptResult().setResultObject(bizData);
                dataOptStep.setEndStep();
                return;
            }
        }
        dataOptStep.setNextStep();
        dataOptContext.plusStepNo();
        //stepNo ++
        //如果API不能允许报错，报错就中断
        if (ConstantValue.TRUE.equals(dataOptContext.getNeedRollback()) && bizModel.getOptResult().hasErrors()) {
            // bizModel.getOptResult().getLastError().getCode() == ResponseData.ERROR_OPERATION) {
            //报错 不能返回数据 returnResult(bizModel, dataOptStep);
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_CODE_AND_MESSAGE);
            //bizModel.getOptResult().setResultObject(bizModel.getOptResult().getLastError());
            dataOptStep.setEndStep();
            AbstractSourceConnectThreadHolder.rollbackAndRelease();
        }
    }

    // 返回节点
    private void returnResult(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) {
        OptNode stepNode = dataOptStep.getCurrentStep();//.getJSONObject("properties");
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        String resultType = stepNode.getStringParam(varTrains, "resultType", RETURN_RESULT_ALL_DATASET);// BuiltInOperation.getJsonFieldString(stepNode, "resultOptions", RETURN_RESULT_ALL_DATASET);

        //仅仅返回状态
        if (!bizModel.getOptResult().hasErrors() && RETURN_RESULT_STATE.equals(resultType)) {
            bizModel.getOptResult().setResultObject(ResponseData.makeSuccessResponse());
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_CODE_AND_MESSAGE);
            return;//bizModel.getOptResult().getLastError();
        }
        if (RETURN_RESULT_DATASET.equals(resultType) || RETURN_RESULT_ORIGIN.equals(resultType)) {
            Object returnData = stepNode.getParam(varTrains, "returnData");
            //返回session数据 不允许通过这API接口返回，直接调用 平台接口
            if (returnData == null) {
                bizModel.getOptResult().setStepResponse(stepNode.getId(),
                    ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        dataOptContext.getI18nMessage("dde.604.data_source_not_found")));
                //添加错误日志
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(dataOptContext.getI18nMessage("dde.604.data_source_not_found"));
                return;
            }
            bizModel.getOptResult().setResultObject(returnData);
            //这段代码是为了兼容以前的文件类型返回值，后面应该不需要了
            if (RETURN_RESULT_DATASET.equals(resultType)) {
                bizModel.getOptResult().setResultType(DataOptResult.RETURN_OPT_DATA);
            } else {
                bizModel.getOptResult().setResultType(DataOptResult.RETURN_DATA_AS_RAW);
            }
            return;
        }
        if (RETURN_RESULT_FILE.equals(resultType)) {
            FileDataSet fileInfo = stepNode.getFileParam(varTrains, fileInfoOpt, "returnData");
            if (fileInfo == null) {
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(dataOptContext.getI18nMessage("dde.604.data_source_not_found"));
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.file_dataset_not_found"));
            }
            bizModel.getOptResult().setResultFile(fileInfo.getData());
            return;
        }
        //返回异常信息
        if (RETURN_RESULT_ERROR.equals(resultType)) {
            Object returnData = stepNode.getParam(varTrains, "returnData");
            HttpReceiveJSON json = HttpReceiveJSON.valueOf(returnData);
            ResponseData response = json.toResponseData();
            if (response.getCode() >= 400 && (ConstantValue.LOGLEVEL_CHECK_DEBUG & dataOptContext.getLogLevel()) != 0) {
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(response.toJSONString());
            }
            bizModel.getOptResult().setStepResponse(stepNode.getId(), response);
            bizModel.getOptResult().setResultObject(response);// .addLastStepResult("return", response);
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_CODE_AND_MESSAGE);
            return;
        }
        //返回内部数据，用于调试
        if (RETURN_RESULT_INNER_DATA.equals(resultType)) {
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_DATA_AS_RAW);
            Map<String, Object> returnData = new HashMap<>();
            returnData.put("bizData", bizModel.getBizData());
            returnData.put("stackData", bizModel.getStackData());
            bizModel.getOptResult().setResultObject(returnData);
            return;
        }

        bizModel.getOptResult().setResultObject(bizModel.getBizData());
        bizModel.getOptResult().setResultType(DataOptResult.RETURN_OPT_DATA);
    }

    private void calcBranchStep(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) {
        OptNode stepNode = dataOptStep.getCurrentStep();
        String stepId = stepNode.getId();
        List<LinkEdge> linksJson = dataOptStep.getNextLinks(stepId);
        if (linksJson == null || linksJson.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                dataOptContext.getI18nMessage("dde.604.opt_flow_next_node_missing", stepId));
        }
        boolean found = false;
        String stepTag = null;
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        for (LinkEdge edge : linksJson) {
            String expression = edge.getExpression();
            if (StringUtils.isNotBlank(expression) && !ConstantValue.ELSE.equalsIgnoreCase(expression)) {
                if (!found || StringUtils.compare(stepTag, edge.getStepOrder(), false) > 0) {
                    Object calculate = varTrains.attainExpressionValue( expression);
                    if (BooleanBaseOpt.castObjectToBoolean(calculate, false)) {
                        stepNode = dataOptStep.getOptStep(edge.getEndNodeId());
                        dataOptStep.setCurrentStep(stepNode);
                        stepTag = edge.getStepOrder();
                        found = true;
                    }
                }
            }
        }
        if (found) {
            return;
        }
        for (LinkEdge edge : linksJson) {
            if (ConstantValue.ELSE.equalsIgnoreCase(edge.getExpression())) {
                stepNode = dataOptStep.getOptStep(edge.getEndNodeId());
                dataOptStep.setCurrentStep(stepNode);
                return;
            }
        }
        // logger.error("当前分支节点("+stepId+")的" + linksJson.size() + "个分支中没有符合业务逻辑的分支、也没有else分支。");
        // dataOptStep.setEndStep();
        throw new ObjectException(stepNode,
            ResponseData.ERROR_POSTCONDITION_FAILED, //705
            dataOptContext.getI18nMessage("dde.705.no_follow_up_node", stepId));
    }

    private Integer getRangeSet(String expression, BizModelJSONTransform varTrains, Integer defaultValue) {
        if (StringUtils.isBlank(expression)) {
            return defaultValue;
        }
        if (StringRegularOpt.isNumber(expression)) {
            return NumberBaseOpt.castObjectToInteger(expression);
        }
        return NumberBaseOpt.castObjectToInteger(
            VariableFormula.calculate(expression, varTrains), defaultValue);
    }

    private void runCycle(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {
        OptNode cycleNode = dataOptStep.getCurrentStep();
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        //循环节点的下个节点信息
        OptNode startNode = dataOptStep.getNextStep(cycleNode.getId());
        Object iter = null;
        List<Object> expendTree;
        //提取出需要操作的数据
        int rangeBegin=0, rangeEnd=1, rangeStep=1;
        String cycleType = cycleNode.getStringParam(varTrains, "cycleType", ConstantValue.CYCLE_TYPE_FOR_EACH);
        if (ConstantValue.CYCLE_TYPE_RANGE.equals(cycleType)) {
            // 计算 range 的设置值
            rangeBegin = cycleNode.getIntParam(varTrains, "rangeBegin", 0);
            rangeEnd = cycleNode.getIntParam(varTrains, "rangeEnd", 0);
            rangeStep = cycleNode.getIntParam(varTrains, "rangeStep", 1);
            if(rangeEnd < rangeBegin && rangeStep>0) rangeStep = -1;
            if(rangeEnd > rangeBegin && rangeStep<0) rangeStep = 1;
            iter = rangeBegin;
        } else {
            Object refObject = cycleNode.getParam(varTrains, "loopObject");
            Collection<?> searchData = CollectionsOpt.objectToList(refObject);
            //CYCLE_TYPE_TRAVERSE_TREE = traverseTree; breadthFirst｜depthFirst ；childrenField ：children
            if (searchData != null) {
                if (ConstantValue.CYCLE_TYPE_TRAVERSE_TREE.equals(cycleType)) {
                    boolean breadthFirst = "breadthFirst".equals(cycleNode.getStringParam(varTrains, "traverseType", "depthFirst"));
                    String childrenField = cycleNode.getStringParam(varTrains,"childrenField", "children");
                    if (StringUtils.isBlank(childrenField)) {
                        iter = searchData.iterator();
                    } else if (!searchData.isEmpty()) {
                        if (breadthFirst) { //广度优先遍历
                            expendTree = CollectionsOpt.breadthFirstTraverseForest(searchData, childrenField);
                        } else { // 深度优先遍历
                            expendTree = CollectionsOpt.depthFirstTraverseForest(searchData, childrenField);
                        }
                        iter = expendTree.iterator();
                    }
                } else {
                    iter = searchData.iterator();
                }
            }
        }
        OptNode cycleEndNode = null;
        int maxLoopTimes = cycleNode.getIntParam(varTrains, "maxLoopTimes", 10000);
        int loopTimes = 0;
        while (iter != null) {
            //rang循环
            if (ConstantValue.CYCLE_TYPE_RANGE.equals(cycleType)) {
                boolean isRangeEnd = ( rangeStep > 0 && (Integer) iter >= rangeEnd) || (rangeStep < 0 && (Integer) iter <= rangeEnd);
                if (isRangeEnd) {
                    break;
                }
                bizModel.putDataSet(cycleNode.getId(), iter);
            } else {
                //foreach循环 和 search tree
                //noinspection unchecked
                if (!((Iterator<Object>) iter).hasNext()) {
                    break;
                }
                //noinspection unchecked
                Object value = ((Iterator<Object>) iter).next();
                bizModel.putDataSet(cycleNode.getId(), value);
            }
            //新的一轮循环，设置起始节点
            dataOptStep.setCurrentStep(startNode);
            boolean endCycle = false;
            while (true) {
                //获取节点信息
                if (dataOptStep.isEndStep()) {
                    break;
                }
                OptNode step = dataOptStep.getCurrentStep();
                String stepType = step.getType();
                if (ConstantValue.CYCLE_FINISH.equals(stepType)) {
                    // 这儿记录循环结束节点
                    cycleEndNode = step;
                    break; // 一个循环结束（内循环）， 继续下一个循环
                }
                if (ConstantValue.CYCLE_JUMP_OUT.equals(stepType)) {
                    // break or continue
                    String breakType = step.getStringParam(varTrains, "endType", ConstantValue.CYCLE_JUMP_CONTINUE);
                    endCycle = ConstantValue.CYCLE_JUMP_BREAK.equals(breakType);
                    break; // break 内循环 继续循环
                }
                //执行节点操作，并设置该节点的下个节点信息
                runStep(bizModel, dataOptStep, dataOptContext);
            }
            if (endCycle || dataOptStep.isEndStep()) { // break; dataOptStep.isEndStep() debug模式会有这样的情况
                break;
            }
            //获取下一个迭代数据，继续循环
            if (ConstantValue.CYCLE_TYPE_RANGE.equals(cycleType)) {
                iter = (Integer) iter + rangeStep;
            }
            loopTimes++;
            if (loopTimes > maxLoopTimes) {
                throw new ObjectException(ObjectException.RUN_FUNC_NOT_CORRECT,
                        "循环执行超过最大循环次数值:"+maxLoopTimes+",请检查是否进入死循环！");
            }
        }
        if (!dataOptStep.isEndStep()) {
            if (cycleEndNode != null) {
                dataOptStep.setCurrentStep(cycleEndNode);
            } else {
                dataOptStep.seekToCycleEnd(cycleNode.getId());
            }
        }
    }

    private void runOneStepOpt(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {
        Date runBeginTime = DatetimeOpt.currentUtilDate();// 获取当期时间
        OptNode bizOptNode = dataOptStep.getCurrentStep();//.getJSONObject("properties");
        String optType = bizOptNode.getType();
        BizOperation opt = allOperations.get(optType);
        if (opt == null) {
            throw new ObjectException(ObjectException.FUNCTION_NOT_SUPPORT,
                dataOptContext.getI18nMessage("dde.613.component_not_found", optType));
        }
        ResponseData responseData;
        try {
            responseData = opt.runOpt(bizModel, bizOptNode, dataOptContext);
        } catch (Exception runOptException) {
            //记录异常日志信息
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            String errMsg = ObjectException.extortExceptionMessage(runOptException);
            detailLog.setLogInfo(errMsg);
            detailLog.setRunBeginTime(runBeginTime);
            if (bizOptNode.isExceptionAsError()) {
                if (runOptException instanceof ObjectException objectException) {
                    responseData = ResponseData.makeErrorMessageWithData(objectException.getObjectData(),
                        objectException.getExceptionCode(), objectException.getMessage());
                } else {
                    responseData = ResponseData.makeErrorMessageWithData(
                        CollectionsOpt.createHashMap("exception", runOptException.getClass().getName(),
                            "trace", ObjectException.extortExceptionMessage(runOptException)),
                        ResponseData.ERROR_OPERATION,
                        runOptException.getMessage());
                }
            } else {
                //添加 异常处理流程
                throw runOptException;
            }
        }

        // 记录日志 debug 模式下的 日志 需要特殊处理的 分散到各个 业务节点中
        if ( (ConstantValue.LOGLEVEL_CHECK_DEBUG & dataOptContext.getLogLevel()) != 0) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            Map<String, Object> jsonObject = CollectionsOpt.objectToMap(responseData.getData());
            if (jsonObject != null) {
                detailLog.setSuccessPieces(NumberBaseOpt.castObjectToInteger(jsonObject.get("success"), 0));
                detailLog.setErrorPieces(NumberBaseOpt.castObjectToInteger(jsonObject.get("error"), 0));
            }

            if ("start".equals(optType)) {
                detailLog.setLogInfo(JSON.toJSONString(dataOptContext.getContextData()));
            } else {
                Object dataSet = bizModel.getDataSet(bizOptNode.getId());
                /*if ("append".equals(optType) || "desensitize".equals(optType)) { // 派生 和 脱敏
                    dataSet = bizModel.getDataSet(bizOptNode.getString("source"));
                } else if (ConstantValue.ASSIGNMENT.equals(optType)) { // 赋值
                    dataSet = bizModel.getDataSet(bizOptNode.getString("target"));
                } else {
                    dataSet = bizModel.getDataSet(bizOptNode.getId());
                }*/
                if (dataSet != null) {
                    detailLog.setLogInfo(DataSetOptUtil.toDebugString(dataSet));
                } else {
                    detailLog.setLogInfo(responseData.toJSONString());
                }
            }
            detailLog.setRunBeginTime(runBeginTime);
        }
        //正确返回也要设置运行结果
        bizModel.getOptResult().setStepResponse(bizOptNode.getId(), responseData);
    }

    /**
     * 模块调度
     */
    private void moduleSchedule(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {

        OptNode stepNode = dataOptStep.getCurrentStep();//.getJSONObject("properties");
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        String apiId = stepNode.getStringParam(varTrains, "optApiId",  null);
        Object callParams = stepNode.getParam(varTrains, "requestParams");

        Integer logLevel = dataOptContext.getLogLevel();
        IOptApiInfo IOptApiInfo;
        if (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType())) {
            OptApiDraft dataPacketDraft = optApiDraftDao.getObjectById(apiId);
            //设置子api流程的日志级别和父api流程一样，方便查看日志信息
            dataPacketDraft.setLogLevel(logLevel);
            IOptApiInfo = dataPacketDraft;
        } else {
            OptApiInfo dataPacket = optApiInfoDao.getObjectById(apiId);
            dataPacket.setLogLevel(logLevel);
            IOptApiInfo = dataPacket;
        }
        String taskType = IOptApiInfo.getTaskType();
        if (ConstantValue.TASK_TYPE_TIME.equals(taskType) || ConstantValue.TASK_TYPE_MSG.equals(taskType)) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                dataOptContext.getI18nMessage("dde.405.cant_request_schedule_task"));
        }
        if (IOptApiInfo.isDeleted() != null && IOptApiInfo.isDeleted()) {
            String errorPacket = apiId;
            if(IOptApiInfo.isDeleted()){
                errorPacket ="接口："+IOptApiInfo.getOptName() + "("+ apiId + ")在回收站中。";
            }
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                dataOptContext.getI18nMessage("dde.405.api_is_disable", errorPacket));
        }
        DataOptContext moduleOptContext = new DataOptContext(dataOptContext.getMessageSource(), dataOptContext.getLocale());
        moduleOptContext.setCallApiLog(dataOptContext.getCallApiLog());
        moduleOptContext.setModuleId(dataOptContext.getModuleId());
        moduleOptContext.setNeedRollback(dataOptContext.getNeedRollback());
        moduleOptContext.setRunType(dataOptContext.getRunType());
        //添加原始调用参数
        moduleOptContext.setStackData(ConstantValue.MODULE_CALL_TAG, callParams);
        //添加调用环境的上下文
        moduleOptContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG));
        moduleOptContext.setStackData(ConstantValue.REQUEST_HEADERS_TAG, bizModel.getStackData(ConstantValue.REQUEST_HEADERS_TAG));
        moduleOptContext.setStackData(ConstantValue.REQUEST_COOKIES_TAG, bizModel.getStackData(ConstantValue.REQUEST_COOKIES_TAG));
        moduleOptContext.setStackData(ConstantValue.APPLICATION_INFO_TAG, bizModel.getStackData(ConstantValue.APPLICATION_INFO_TAG));
        moduleOptContext.setStackData(ConstantValue.SESSION_DATA_TAG, bizModel.fetchCurrentUserDetail());
        moduleOptContext.setTopUnit(dataOptContext.getTopUnit());

        DataOptResult result = runInner(IOptApiInfo, moduleOptContext);
        Object resultData = result.getResultData();
        bizModel.putDataSet(stepNode.getId(), resultData);

        if (resultData instanceof ResponseData responseData) {
            if (responseData.getCode() != ResponseData.RESULT_OK && responseData.getCode() != ResponseData.HTTP_OK) {
                bizModel.getOptResult().setStepResponse(
                    stepNode.getId(), responseData);
                return;
            }
        }

        bizModel.getOptResult().setStepResponse(
            stepNode.getId(), BizOptUtil.createResponseSuccessData(1));
    }
}
