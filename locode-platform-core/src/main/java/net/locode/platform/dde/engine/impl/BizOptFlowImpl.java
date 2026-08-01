package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.file.FileIOOpt;
import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.BizOptFlow;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.*;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.*;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.HttpRespondData;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import net.locode.platform.resource.transaction.TransactionScope;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 业务流执行引擎
 *
 * @author codefan@sina.com
 */
@Service("bizOptFlow")
public class BizOptFlowImpl implements BizOptFlow {

    protected static final Logger logger = LoggerFactory.getLogger(BizOptFlowImpl.class);
    public static final String RETURN_RESULT_ALL_DATASET = "model";
    public static final String RETURN_RESULT_STATE = "state";
    public static final String RETURN_RESULT_DATASET = "data";
    public static final String RETURN_RESULT_ORIGIN = "raw";
    public static final String RETURN_RESULT_ERROR = "error";
    public static final String RETURN_RESULT_FILE = "file";
    public static final String RETURN_RESULT_INNER_DATA = "dump";

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    private final Map<String, BizOperation> allOperations;

    public BizOptFlowImpl() {
        allOperations = new HashMap<>(150);
    }

    @PostConstruct
    public void init() {
        allOperations.put(ConstantValue.OPT_TYPE_START, (bizModel, bizOptNode, dataOptContext) -> ResponseData.successResponse);
        //--------添加 文件获取函数，用于 excel中的图片加载
        DataSetOptUtil.extendFuncs.put("loadFile", (trans,a) -> {
            try {
                String topUnit = StringBaseOpt.castObjectToString(trans.getVarValue("__topUnit"));
                InputStream is = fileManager.loadFileStream(topUnit, StringBaseOpt.castObjectToString(a[0]));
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

    private DataOptResult runInner(IOptApiInfo optApiInfo, DataOptContext dataOptContext) throws Exception {
        BizModel bizModel = new BizModel();
        bizModel.setCallStackData(dataOptContext.getCallStackData());
        JSONObject extProps = optApiInfo.getExtProps();
        JSONObject executionLimits = extProps == null ? null : extProps.getJSONObject("executionLimits");
        if (executionLimits != null) {
            dataOptContext.applyExecutionLimits(DataOptExecutionLimits.fromJson(executionLimits));
        }
        for (Map.Entry<String, DatasetDescriptor> entry :
            DatasetSchemaPropsSupport.readDeclaredDescriptors(optApiInfo.getSchemaProps()).entrySet()) {
            bizModel.recordDatasetDescriptor(entry.getKey(), entry.getValue());
        }
        DataOptStep dataOptStep = optApiInfo.attainDataOptStep();
        dataOptContext.setExitWhenError(optApiInfo.getExitWhenError());
        String transactionErrorPolicy = optApiInfo.getTransactionErrorPolicy();
        if (StringUtils.isNotBlank(transactionErrorPolicy)
            && !DataOptContext.TRANSACTION_POLICY_COMMIT_PARTIAL.equalsIgnoreCase(transactionErrorPolicy.trim())
            && !DataOptContext.TRANSACTION_POLICY_ROLLBACK_ON_ERROR.equalsIgnoreCase(transactionErrorPolicy.trim())) {
            logger.warn("未知 DDE 事务错误策略，回退到 commitPartial: apiId={}, policy={}",
                optApiInfo.getOptApiId(), transactionErrorPolicy);
        }
        dataOptContext.setTransactionErrorPolicy(transactionErrorPolicy);
        dataOptContext.setOptApiInfo(optApiInfo);
        dataOptContext.setLogLevel(optApiInfo.getLogLevel());
        runModule(bizModel, dataOptStep, dataOptContext);
        return bizModel.getOptResult();
    }

    @Override
    public DataOptResult run(IOptApiInfo optApiInfo, DataOptContext dataOptContext) throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            DataOptResult result = runInner(optApiInfo, dataOptContext);
            if (result.hasErrors() && dataOptContext.isRollbackOnError()) {
                scope.rollback(new ObjectException(ResponseData.ERROR_OPERATION,
                    "DDE 流程包含节点错误，事务策略要求回滚"));
                return result;
            }
            scope.commit();
            return result;
        } catch (Exception | Error exception) {
            scope.rollback(exception);
            throw exception;
        } finally {
            scope.close();
        }
    }

    /**
     * 模块调用，以前是顺序结构，现在已经修改为 顺序结构和拓扑排序的方式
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
        dataOptContext.checkExecutionAllowed();
        long executionSequence = dataOptContext.nextNodeExecution();
        //根据节点类型分别调用不同的子函数
        OptNode stepNode = dataOptStep.peekCurrentStep();//.getJSONObject("properties");
        String stepType = stepNode.getType();
        //返回节点 return
        if (ConstantValue.OPT_TYPE_RETURN_RESULT.equals(stepType)) {
            //bizModel.getOptResult().setResultObject(returnResult(bizModel, dataOptStep));
            returnResult(bizModel, dataOptStep, dataOptContext);
            //debug 时把返回结果也记录到日志中
            if (ConstantValue.LOGLEVEL_TYPE_DEBUG == dataOptContext.getLogLevel() ||
                    (ConstantValue.LOGLEVEL_TYPE_INFO == dataOptContext.getLogLevel()
                            && ConstantValue.LOGLEVEL_TYPE_DEBUG == stepNode.getLogLevel()) ) {
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(bizModel.getOptResult().toResponseData().toJSONString());
            }
            dataOptStep.setEndStep();
            return;
        }
        //分支节点
        if (ConstantValue.OPT_TYPE_BRANCH.equals(stepType)) {
            calcBranchStep(bizModel, dataOptStep, dataOptContext);
            return;
        }
        // 模块调用
        if (ConstantValue.OPT_TYPE_CALL_MODULE.equals(stepType)) {
            // 先将第一个api的请求数据暂存起来，等模块调度结束后需要恢复回去，
            // 这样做的目的是为了解决另第二个api的参数不能影响到第一个api的参数 参数的作用域不同
            Map<String, Object> stackData = bizModel.dumpStackData();
            moduleSchedule(bizModel, dataOptStep, dataOptContext);
            bizModel.restoreStackData(stackData);
        } else if (ConstantValue.OPT_TYPE_CYCLE.equals(stepType)) {
            //当节点为“结束循环”时，将对应的循环节点信息set到json中
            runCycle(bizModel, dataOptStep, dataOptContext);
        } else {
            runOneStepOpt(bizModel, dataOptStep, dataOptContext, executionSequence);
        }

        //断点调试，指定节点数据返回； 除了通过 断点判断 还可以通过 step 判断（计步骤）；
        if (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType())) {
            boolean isBreak = dataOptContext.getBreakStepNo() != -1 ?
                    dataOptContext.getStepNo() >= dataOptContext.getBreakStepNo() :
                Strings.CS.equals(dataOptContext.getDebugId(), stepNode.getId());

            if (isBreak) {
                String currentNodeId = stepNode.getId();
                JSONObject bizData = new JSONObject();
                JSONObject dump = new JSONObject();
                dump.put("allNodeData", bizModel.getBizData());
                dump.put("stackData", bizModel.dumpStackData());
                //添加计步器
                bizData.put("stepNo", dataOptContext.getStepNo());
                bizData.put("currentNodeId", currentNodeId);
                bizData.put("currentNodeType", stepType);
                bizData.put("currentNodeName", stepNode.getName());
                //添加当前节点数据
                Object currentNodeData = bizModel.getDataSet(currentNodeId);
                if (currentNodeData == null) {
                    currentNodeData =
                        CollectionsOpt.createHashMap("message",
                            messageSource.getMessage("dde.705.no_data_was_generated", null, dataOptContext.getLocale()));
                }
                bizData.put("currentNodeData", currentNodeData);
                bizData.put("dump", dump);
                //添加断点调试的返回结果
                bizModel.getOptResult().setResultObject(bizData);
                dataOptStep.setEndStep();
                return;
            }
        }

        if (dataOptStep.isEndStep()) {
            return;
        }
        dataOptContext.plusStepNo();
        //stepNo ++
        //如果API不能允许报错，报错就中断
        if (dataOptContext.getExitWhenError() && bizModel.getOptResult().hasErrors()) {
            //报错 不能返回数据 returnResult(bizModel, dataOptStep);
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_CODE_AND_MESSAGE);
            dataOptStep.setEndStep();
            // 抛出异常让 run() 的 catch 块统一执行 rollbackAndRelease，
            // 避免此处 rollback 后 run() 又 commit 导致连接已释放的冲突
            throw new ObjectException(ResponseData.ERROR_OPERATION,
                bizModel.getOptResult().getLastError() != null
                    ? bizModel.getOptResult().getLastError().getMessage()
                    : messageSource.getMessage("dde.704.biz_exec_error_rollback", null, dataOptContext.getLocale()));
        }
    }

    // 返回节点
    private void returnResult(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) {
        OptNode stepNode = dataOptStep.popCurrentStep();//.getJSONObject("properties");
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        String resultType = OptNodeParamUtil.getStringParam(stepNode, varTrains, "resultType", RETURN_RESULT_ALL_DATASET);// BuiltInOperation.getJsonFieldString(stepNode, "resultOptions", RETURN_RESULT_ALL_DATASET);

        //仅仅返回状态
        if (!bizModel.getOptResult().hasErrors() && RETURN_RESULT_STATE.equals(resultType)) {
            bizModel.getOptResult().setResultObject(ResponseData.makeSuccessResponse());
            bizModel.getOptResult().setResultType(DataOptResult.RETURN_CODE_AND_MESSAGE);
            return;//bizModel.getOptResult().getLastError();
        }
        if (RETURN_RESULT_DATASET.equals(resultType) || RETURN_RESULT_ORIGIN.equals(resultType)) {
            Object returnData = OptNodeParamUtil.getParam(stepNode, varTrains, "returnData");
            //返回session数据 不允许通过这API接口返回，直接调用 平台接口
            if (returnData == null) {
                bizModel.getOptResult().setStepResponse(stepNode.getId(),
                    ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale())));
                //添加错误日志
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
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
            //返回文件，相比老系统去掉自动压缩的特性，如果返回多个文件请先用zip组件对文件列表进行压缩
            FileDataSet fileInfo = OptNodeParamUtil.getFileParam(stepNode, varTrains, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "returnData");
            if (fileInfo == null) {
                CallApiLogDetail detailLog = BizOptUtil.createLogDetail(stepNode, dataOptContext);
                detailLog.setLogInfo(messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.file_dataset_not_found", null, dataOptContext.getLocale()));
            }
            bizModel.getOptResult().setResultFile(fileInfo.getData());
            return;
        }
        //返回异常信息
        if (RETURN_RESULT_ERROR.equals(resultType)) {
            Object returnData = OptNodeParamUtil.getParam(stepNode, varTrains, "returnData");
            HttpRespondData json = HttpRespondData.valueOf(returnData);
            ResponseData response = json.toResponseData();
            if (response.getCode() >= 400 && (ConstantValue.LOGLEVEL_TYPE_DEBUG == dataOptContext.getLogLevel() ||
                    (ConstantValue.LOGLEVEL_TYPE_INFO == dataOptContext.getLogLevel()
                            && ConstantValue.LOGLEVEL_TYPE_DEBUG == stepNode.getLogLevel()) ) ) {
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
        OptNode stepNode = dataOptStep.popCurrentStep();
        String stepId = stepNode.getId();
        List<LinkEdge> linksJson = dataOptStep.getNextLinks(stepId);
        if (linksJson == null || linksJson.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.opt_flow_next_node_missing", new Object[]{stepId}, dataOptContext.getLocale()));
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
                        // 替换时先 pop 之前 push 的节点，避免栈中残留错误分支
                        if(found) dataOptStep.popCurrentStep();
                        dataOptStep.addNextStep(edge.getTargetNodeId());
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
                dataOptStep.addNextStep(edge.getTargetNodeId());
                return;
            }
        }
        // logger.error("当前分支节点("+stepId+")的" + linksJson.size() + "个分支中没有符合业务逻辑的分支、也没有else分支。");
        throw new ObjectException(stepNode,
            ResponseData.ERROR_POSTCONDITION_FAILED, //705
            messageSource.getMessage("dde.705.no_follow_up_node", new Object[]{stepId}, dataOptContext.getLocale()));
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
        //弹出循环节点
        OptNode cycleNode = dataOptStep.popCurrentStep();
        //完成循环节点
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        //循环节点的下个节点信息
        //OptNode startNode = dataOptStep.getNextStep(cycleNode.getId());
        Object iter = null;
        List<Object> expendTree;
        //提取出需要操作的数据
        int rangeBegin=0, rangeEnd=1, rangeStep=1;
        String cycleType = OptNodeParamUtil.getStringParam(cycleNode, varTrains, "cycleType", ConstantValue.CYCLE_TYPE_FOR_EACH);
        if (ConstantValue.CYCLE_TYPE_RANGE.equals(cycleType)) {
            // 计算 range 的设置值
            rangeBegin = OptNodeParamUtil.getIntParam(cycleNode, varTrains, "rangeBegin", 0);
            rangeEnd = OptNodeParamUtil.getIntParam(cycleNode, varTrains, "rangeEnd", 0);
            rangeStep = OptNodeParamUtil.getIntParam(cycleNode, varTrains, "rangeStep", 1);
            // rangeStep=0 会导致无限循环，强制修正
            if(rangeStep == 0) rangeStep = (rangeEnd >= rangeBegin) ? 1 : -1;
            if(rangeEnd < rangeBegin && rangeStep>0) rangeStep = -1;
            if(rangeEnd > rangeBegin && rangeStep<0) rangeStep = 1;
            iter = rangeBegin;
        } else {
            Object refObject = OptNodeParamUtil.getParam(cycleNode, varTrains, "loopObject");
            Collection<?> searchData = CollectionsOpt.objectToList(refObject);
            //CYCLE_TYPE_TRAVERSE_TREE = traverseTree; breadthFirst｜depthFirst ；childrenField ：children
            if (searchData != null) {
                if (ConstantValue.CYCLE_TYPE_TRAVERSE_TREE.equals(cycleType)) {
                    boolean breadthFirst = "breadthFirst".equals(OptNodeParamUtil.getStringParam(cycleNode, varTrains, "traverseType", "depthFirst"));
                    String childrenField = OptNodeParamUtil.getStringParam(cycleNode, varTrains,"childrenField", "children");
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
        int maxLoopTimes = OptNodeParamUtil.getIntParam(cycleNode, varTrains, "maxLoopTimes", 10000);
        int loopTimes = 0;
        while (iter != null) {
            // 循环计数在迭代开始时递增，确保 maxLoopTimes=N 时最多执行 N 次
            loopTimes++;
            if (loopTimes > maxLoopTimes) {
                throw new ObjectException(ObjectException.RUN_FUNC_NOT_CORRECT,
                        messageSource.getMessage("dde.611.cycle_max_loop_exceeded", new Object[]{maxLoopTimes}, dataOptContext.getLocale()));
            }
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
            //新的一轮循环，设置起始节点； 将循环节点后的节点压入栈中
            dataOptStep.completeOptNode(cycleNode.getId());
            boolean endCycle = false;
            while (true) {
                //获取节点信息
                if (dataOptStep.isEndStep()) {
                    break;
                }
                OptNode step = dataOptStep.peekCurrentStep();
                String stepType = step.getType();
                if (ConstantValue.OPT_TYPE_FINISH_CYCLE.equals(stepType)) {
                    // 这儿记录循环结束节点
                    dataOptStep.popCurrentStep();
                    cycleEndNode = step;
                    break; // 一个循环结束（内循环）， 继续下一个循环
                }
                if (ConstantValue.OPT_TYPE_JUMP_OUT_CYCLE.equals(stepType)) {
                    // break or continue
                    String breakType = OptNodeParamUtil.getStringParam(step, varTrains, "endType", ConstantValue.CYCLE_JUMP_CONTINUE);
                    endCycle = ConstantValue.CYCLE_JUMP_BREAK.equals(breakType);
                    dataOptStep.popCurrentStep();
                    break; // break 内循环 继续循环
                }
                //执行节点操作，并设置该节点的下个节点信息
                runStep(bizModel, dataOptStep, dataOptContext);
            } // while (true) 内层循环
            // endCycle: 遇到 break 跳出循环
            // debug模式下 runStep 可能调用 setEndStep() 清空栈，此时也需要退出外层循环
            if (endCycle || (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType()) && dataOptStep.isEndStep())) {
                break;
            }
            //获取下一个迭代数据，继续循环
            if (ConstantValue.CYCLE_TYPE_RANGE.equals(cycleType)) {
                iter = (Integer) iter + rangeStep;
            }
        } // while (iter != null) 外层循环
        if (cycleEndNode == null) {
            dataOptStep.seekToCycleEnd(cycleNode.getId());
            cycleEndNode = dataOptStep.popCurrentStep();
        }
        dataOptStep.completeOptNode(cycleEndNode.getId());
    }

    private void runOneStepOpt(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext,
                               long executionSequence) throws Exception {
        Date runBeginTime = DatetimeOpt.currentUtilDate();// 获取当期时间
        OptNode bizOptNode = dataOptStep.popCurrentStep();//.getJSONObject("properties");
        String optType = bizOptNode.getType();
        BizOperation opt = allOperations.get(optType);
        if (opt == null) {
            throw new ObjectException(ObjectException.FUNCTION_NOT_SUPPORT,
                messageSource.getMessage("dde.613.component_not_found", new Object[]{optType}, dataOptContext.getLocale()));
        }
        ResponseData responseData;
        try {
            responseData = runOptWithRetry(opt, bizModel, bizOptNode, dataOptContext);
        } catch (Exception runOptException) {
            //记录异常日志信息
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            String errMsg = ObjectException.extortExceptionMessage(runOptException);
            detailLog.setLogInfo(SensitiveDataRedactor.redactText(errMsg));
            detailLog.setRunBeginTime(runBeginTime);
            if (bizOptNode.isExceptionAsError()) {
                if (runOptException instanceof ObjectException objectException) {
                    responseData = ResponseData.makeErrorMessageWithData(objectException.getObjectData(),
                        objectException.getExceptionCode(), objectException.getMessage());
                } else if (runOptException instanceof TransactionOutcomeException transactionException) {
                    responseData = ResponseData.makeErrorMessageWithData(
                        transactionException.getOutcome().toMap(), ResponseData.ERROR_PROCESS_FAILED,
                        transactionException.getMessage());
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
        recordDatasetDescriptor(bizModel, bizOptNode);
        recordNodeOutcome(bizModel, bizOptNode, responseData, runBeginTime,
            executionSequence, dataOptContext);
        // 记录日志 debug 模式下的 日志 需要特殊处理的 分散到各个 业务节点中
        if (ConstantValue.LOGLEVEL_TYPE_DEBUG == dataOptContext.getLogLevel() ||
                (ConstantValue.LOGLEVEL_TYPE_INFO == dataOptContext.getLogLevel()
                        && ConstantValue.LOGLEVEL_TYPE_DEBUG == bizOptNode.getLogLevel()) ) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            Map<String, Object> jsonObject = CollectionsOpt.objectToMap(responseData.getData());
            if (jsonObject != null) {
                detailLog.setSuccessPieces(NumberBaseOpt.castObjectToInteger(jsonObject.get("success"), 0));
                detailLog.setErrorPieces(NumberBaseOpt.castObjectToInteger(jsonObject.get("error"), 0));
            }
            if (ConstantValue.OPT_TYPE_START.equals(optType)) {
                detailLog.setLogInfo(dataOptContext.toDebugString());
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
                    DatasetDescriptor descriptor = bizModel.getDatasetDescriptor(bizOptNode.getId());
                    if (descriptor != null && Boolean.TRUE.equals(descriptor.getSensitive())) {
                        detailLog.setLogInfo("[sensitive dataset omitted]");
                    } else {
                        DataOptRedactionPolicy policy = dataOptContext.getRedactionPolicy();
                        if (descriptor != null && descriptor.hasSensitivePaths()) {
                            policy = policy == null ? new DataOptRedactionPolicy() : policy.copy();
                            for (String path : descriptor.getSensitivePaths()) {
                                policy.addSensitiveFieldName(path);
                            }
                        }
                        detailLog.setLogInfo(DataSetOptUtil.toDebugString(dataSet, policy));
                    }
                } else {
                    detailLog.setLogInfo(SensitiveDataRedactor.toSafeJson(
                        responseData, dataOptContext.getRedactionPolicy()));
                }
            }
            detailLog.setRunBeginTime(runBeginTime);
        }
        populateLastDetail(bizModel, dataOptContext);
        //正确返回也要设置运行结果
        bizModel.getOptResult().setStepResponse(bizOptNode.getId(), responseData);
        // 节点执行完成，将后续节点压入栈中（置于 runOpt 之后：节点真正完成后再推进后继）
        dataOptStep.completeOptNode(bizOptNode.getId());
    }

    private void recordDatasetDescriptor(BizModel bizModel, OptNode node) {
        Object data = bizModel.getDataSet(node.getId());
        if (data == null) {
            return;
        }
        DatasetDescriptor observed = DatasetDescriptor.forDataset(node.getId(), data);
        DatasetDescriptor declared = bizModel.getDatasetDescriptor(node.getId());
        if (declared != null) {
            observed.setDeclaredShape(declared.getDeclaredShape());
            observed.setSchemaHint(declared.getSchemaHint());
            observed.setSourceRef(declared.getSourceRef());
            observed.setSchemaVersion(declared.getSchemaVersion());
            observed.setRepeatable(declared.getRepeatable());
            observed.setPageable(declared.getPageable());
            observed.setSensitive(declared.getSensitive());
            observed.setSensitivePaths(declared.getSensitivePaths());
        }
        bizModel.recordDatasetDescriptor(node.getId(), observed);
    }

    private void recordNodeOutcome(BizModel bizModel, OptNode node, ResponseData response,
                                   Date runBeginTime, long executionSequence,
                                   DataOptContext dataOptContext) {
        NodeExecutionMetrics metrics = new NodeExecutionMetrics();
        Object output = bizModel.getDataSet(node.getId());
        metrics.setOutputCount(DatasetDescriptor.inferRowCount(output));
        metrics.setOutputBytes(output == null ? 0 : JSON.toJSONBytes(output).length);
        metrics.setRetryAttempts(dataOptContext.getCurrentNodeRetryAttempts());
        metrics.setDurationMillis(Math.max(0,
            DatetimeOpt.currentUtilDate().getTime() - runBeginTime.getTime()));
        if (response != null && response.getData() != null) {
            Map<String, Object> responseData = CollectionsOpt.objectToMap(response.getData());
            if (responseData != null) {
                metrics.setSuccessCount(NumberBaseOpt.castObjectToInteger(responseData.get("success"), 0));
                metrics.setErrorCount(NumberBaseOpt.castObjectToInteger(responseData.get("error"), 0));
                metrics.setWarningCount(NumberBaseOpt.castObjectToInteger(responseData.get("warning"), 0));
            }
        }
        NodeOutcome outcome = new NodeOutcome();
        outcome.setRunId(dataOptContext.getRunId());
        outcome.setNodeId(node.getId());
        outcome.setNodeType(node.getType());
        outcome.setExecutionSequence(executionSequence);
        outcome.setResponseCode(response == null ? ResponseData.ERROR_OPERATION : response.getCode());
        outcome.setStatusClass(statusClass(response, dataOptContext));
        outcome.setMetrics(metrics);
        bizModel.getOptResult().recordNodeOutcome(outcome);
    }

    private void populateLastDetail(BizModel bizModel, DataOptContext context) {
        CallApiLog callApiLog = context.getCallApiLog();
        NodeOutcome outcome = bizModel.getOptResult().getLastNodeOutcome();
        if (callApiLog == null || outcome == null || callApiLog.getDetailLogs() == null
            || callApiLog.getDetailLogs().isEmpty()) {
            return;
        }
        CallApiLogDetail detail = callApiLog.getDetailLogs().get(callApiLog.getDetailLogs().size() - 1);
        if (!outcome.getNodeId().equals(detail.getOptNodeId())) {
            return;
        }
        NodeExecutionMetrics metrics = outcome.getMetrics();
        detail.setStatusClass(outcome.getStatusClass());
        detail.setRunEndTime(DatetimeOpt.currentUtilDate());
        detail.setDurationMillis(metrics == null ? 0L : metrics.getDurationMillis());
        if (metrics != null) {
            detail.setInputPieces(metrics.getInputCount());
            detail.setOutputPieces(metrics.getOutputCount());
            detail.setWarningPieces(metrics.getWarningCount());
            detail.setRetryAttempts(metrics.getRetryAttempts());
            detail.setSuccessPieces(NumberBaseOpt.castObjectToInteger(metrics.getSuccessCount(), 0));
            detail.setErrorPieces(NumberBaseOpt.castObjectToInteger(metrics.getErrorCount(), 0));
        }
    }

    private static String statusClass(ResponseData response, DataOptContext context) {
        if (context.getCancellationToken() != null && context.getCancellationToken().isCancelled()) {
            return NodeOutcome.STATUS_CANCELLED;
        }
        if (context.isDeadlineExceeded()) {
            return NodeOutcome.STATUS_DEADLINE_EXCEEDED;
        }
        if (context.isLimitExceeded()) {
            return NodeOutcome.STATUS_LIMIT_EXCEEDED;
        }
        if (response == null) {
            return NodeOutcome.STATUS_SYSTEM_ERROR;
        }
        if (response.getCode() == ResponseData.RESULT_OK
            || response.getCode() == ResponseData.HTTP_OK) {
            return NodeOutcome.STATUS_SUCCESS;
        }
        if (response.getCode() == ResponseData.ERROR_FIELD_INPUT_NOT_VALID
            || response.getCode() == ResponseData.ERROR_FIELD_INPUT_CONFLICT
            || response.getCode() == ResponseData.ERROR_POSTCONDITION_FAILED) {
            return NodeOutcome.STATUS_BUSINESS_REJECTED;
        }
        if (response.getCode() == ResponseData.ERROR_PRECONDITION_FAILED) {
            return NodeOutcome.STATUS_CONFIG_ERROR;
        }
        if (response.getCode() == ResponseData.ERROR_BAD_PROCESS_DATASCOPE
            || response.getCode() == ResponseData.ERROR_BAD_PROCESS_POWER) {
            return NodeOutcome.STATUS_RESOURCE_ERROR;
        }
        return NodeOutcome.STATUS_SYSTEM_ERROR;
    }

    /**
     * 包装节点的 runOpt，按节点配置的 retryCount/retryInterval/retryBackoff 做失败重试。
     * 仅对可重试的瞬时异常（如 IOException）重试；业务/致命错误立即抛出。
     * 重试耗尽后抛出最后一次异常，交回 runOneStepOpt 原有 catch 逻辑（isExceptionAsError / __last_error 记录）。
     */
    private ResponseData runOptWithRetry(BizOperation opt, BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        int attempts = bizOptNode.getRetryCount() + 1;
        if (attempts > 1 && !bizOptNode.isRetrySafe()) {
            logger.warn("DDE 节点未声明 retrySafe，忽略 retryCount 以避免重复副作用: nodeId={}, type={}",
                bizOptNode.getId(), bizOptNode.getType());
            attempts = 1;
        }
        Exception lastException = null;
        dataOptContext.setCurrentNodeRetryAttempts(0);
        for (int i = 0; i < attempts; i++) {
            dataOptContext.setCurrentNodeRetryAttempts(i);
            dataOptContext.checkExecutionAllowed();
            bizModel.beginCopyOnWrite();
            try {
                ResponseData response = opt.runOpt(bizModel, bizOptNode, dataOptContext);
                validateOutputLimits(bizModel, bizOptNode, dataOptContext);
                if (response == null || response.getCode() == ResponseData.RESULT_OK
                    || response.getCode() == ResponseData.HTTP_OK) {
                    bizModel.commitCopyOnWrite();
                } else {
                    bizModel.rollbackCopyOnWrite();
                }
                return response;
            } catch (Exception e) {
                bizModel.rollbackCopyOnWrite();
                lastException = e;
                // 事务 scope 已持有资源时禁止自动重试：第一次操作可能已经产生部分
                // 写入或远端副作用，继续复用同一 scope 会导致重复执行。
                if (!isRetryable(e) || i == attempts - 1
                        || AbstractSourceConnectThreadHolder.hasActiveResources()) {
                    break;
                }
                long wait = calcRetryBackoff(bizOptNode.getRetryInterval(), bizOptNode.getRetryBackoff(), i);
                if (wait > 0) {
                    Thread.sleep(wait);
                }
            }
        }
        throw lastException;
    }

    private static void validateOutputLimits(BizModel bizModel, OptNode node,
                                             DataOptContext context) {
        Object output = bizModel.getDataSet(node.getId());
        if (output == null || context.getExecutionLimits() == null) {
            return;
        }
        long rowCount = DatasetDescriptor.inferRowCount(output);
        if (context.getExecutionLimits().exceeds(rowCount,
            context.getExecutionLimits().getMaxOutputRows())) {
            context.setLimitExceeded(true);
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                "DDE 节点输出行数超过限额: " + node.getId());
        }
        long byteSize = JSON.toJSONBytes(output).length;
        if (context.getExecutionLimits().exceeds(byteSize,
            context.getExecutionLimits().getMaxBytes())) {
            context.setLimitExceeded(true);
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED,
                "DDE 节点输出大小超过限额: " + node.getId());
        }
    }

    /**
     * 判断异常是否值得重试：仅网络/IO 类瞬时异常重试，业务错误与未知异常不重试。
     */
    private static boolean isRetryable(Exception e) {
        // 文本请求直接抛出的 IOException（连接超时/读超时/连接拒绝等）
        // 文件下载等场景把 IOException 包装成 ObjectException，解包 cause 判断
        return (e instanceof IOException || e.getCause() instanceof IOException);
    }

    /**
     * 指数退避 + ±20% jitter：重试间隔 = retryInterval × backoff^attempt + random(-20%, +20%)
     */
    private static long calcRetryBackoff(long retryInterval, double retryBackoff, int attempt) {
        long raw = (long) (retryInterval * Math.pow(retryBackoff, attempt));
        long jitter = (long) (raw * 0.2);
        if (jitter <= 0) {
            return raw;
        }
        return Math.max(0, raw + ThreadLocalRandom.current().nextLong(-jitter, jitter + 1));
    }

    /*
     * 模块调度
     */
    private void moduleSchedule(BizModel bizModel, DataOptStep dataOptStep, DataOptContext dataOptContext) throws Exception {
        OptNode stepNode = dataOptStep.popCurrentStep();//.getJSONObject("properties");
        dataOptStep.completeOptNode(stepNode.getId());
        BizModelJSONTransform varTrains = new BizModelJSONTransform(bizModel);
        String apiId = OptNodeParamUtil.getStringParam(stepNode, varTrains, "optApiId",  null);
        Object callParams = OptNodeParamUtil.getParam(stepNode, varTrains, "requestParams");

        Integer logLevel = dataOptContext.getLogLevel();
        IOptApiInfo subApiInfo;
        if (ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType())) {
            OptApiDraft optApiInfoDraft = optApiDraftDao.getObjectById(apiId);
            if (optApiInfoDraft == null) {
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", new Object[]{apiId}, dataOptContext.getLocale()));
            }
            //设置子api流程的日志级别和父api流程一样，方便查看日志信息
            optApiInfoDraft.setLogLevel(logLevel);
            subApiInfo = optApiInfoDraft;
        } else {
            OptApiInfo optApiInfo = optApiInfoDao.getObjectById(apiId);
            if (optApiInfo == null) {
                throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", new Object[]{apiId}, dataOptContext.getLocale()));
            }
            optApiInfo.setLogLevel(logLevel);
            subApiInfo = optApiInfo;
        }
        String taskType = subApiInfo.getTaskType();
        if (ConstantValue.TASK_TYPE_TIMER.equals(taskType) || ConstantValue.TASK_TYPE_MSG.equals(taskType)) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                messageSource.getMessage("dde.405.cant_request_schedule_task", null, dataOptContext.getLocale()));
        }
        if (subApiInfo.isDeleted() != null && subApiInfo.isDeleted()) {
            String errorApi = subApiInfo.isDeleted()
                ? messageSource.getMessage("dde.405.api_in_recycle_bin",
                    new Object[]{subApiInfo.getOptName(), apiId}, dataOptContext.getLocale())
                : apiId;
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                messageSource.getMessage("dde.405.api_is_disable", new Object[]{errorApi}, dataOptContext.getLocale()));
        }
        DataOptContext moduleOptContext = new DataOptContext(dataOptContext.getLocale());
        moduleOptContext.setRunId(dataOptContext.getRunId() + "/" + stepNode.getId());
        moduleOptContext.setParentRunId(dataOptContext.getRunId());
        moduleOptContext.setDeadlineEpochMillis(dataOptContext.getDeadlineEpochMillis());
        moduleOptContext.setExecutionLimits(dataOptContext.getExecutionLimits());
        moduleOptContext.setCancellationToken(dataOptContext.getCancellationToken());
        moduleOptContext.setRedactionPolicy(dataOptContext.getRedactionPolicy());
        moduleOptContext.setCallApiLog(dataOptContext.getCallApiLog());
        moduleOptContext.setOptApiInfo(subApiInfo);
        moduleOptContext.setExitWhenError(dataOptContext.getExitWhenError());
        moduleOptContext.setRunType(dataOptContext.getRunType());
        //添加原始调用参数
        moduleOptContext.setStackData(ConstantValue.MODULE_CALL_TAG, callParams);
        //添加调用环境的上下文
        moduleOptContext.setStackData(ConstantValue.REQUEST_PARAMS_TAG, bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG));
        moduleOptContext.setStackData(ConstantValue.REQUEST_HEADERS_TAG, bizModel.getStackData(ConstantValue.REQUEST_HEADERS_TAG));
        moduleOptContext.setStackData(ConstantValue.REQUEST_COOKIES_TAG, bizModel.getStackData(ConstantValue.REQUEST_COOKIES_TAG));
        moduleOptContext.setStackData(ConstantValue.SESSION_DATA_TAG, dataOptContext.getCurrentUser());

        DataOptResult result = runInner(subApiInfo, moduleOptContext);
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
