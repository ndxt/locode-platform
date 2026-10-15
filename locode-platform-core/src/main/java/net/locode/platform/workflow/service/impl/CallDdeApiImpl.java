package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Lexer;
import com.centit.support.json.DefaultJSONTransformDataSupport;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.CallDdeApi;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Map;

/**
 * @author codefan
 * 2013-7-10
 */
@Service("callDdeApi")
public class CallDdeApiImpl implements CallDdeApi {

    private static final Logger logger = LoggerFactory.getLogger(CallDdeApiImpl.class);

    @Autowired
    private RunOptApi runOptApi;

    @Override
    public boolean runAutoOperator(FlowVariableTranslate varTrans, FlowInstance flowInst, NodeInstance nodeInst,
                                   NodeInfo nodeInfo, String optUserCode, FlowOptParamOptions options) {
        if (StringUtils.isBlank(nodeInfo.getOptCode())) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("workflow.611.auto_node_no_opt_code_id", nodeInfo.getNodeId()));
        }
        Map<String, Object> params = CollectionsOpt.createHashMap(
            "flowInstId", flowInst.getFlowInstId(),
            "nodeInstId", nodeInst.getNodeInstId(),
            "preInstId",flowInst.getPreInstId(),
            "preNodeInstId", flowInst.getPreNodeInstId(),
            "userCode", optUserCode);
        if (StringUtils.isNotBlank(flowInst.getFlowOptId())) {
            if ("{".equals(Lexer.getFirstWord(flowInst.getFlowOptId()))) {
                params.putAll(JSON.parseObject(flowInst.getFlowOptId()));
            } else {
                params.put("optId", flowInst.getFlowOptId());
            }
        }

        JSONObject nodeParams = nodeInfo.getOptParam();
        if (nodeParams != null && !nodeParams.isEmpty()) {
            // optParam 为结构化 JSON 对象（D(C) 约定＝参数 JSON）：逐项变量替换后并入
            DefaultJSONTransformDataSupport jsonTransformDataSupport = new DefaultJSONTransformDataSupport(varTrans);
            Object objParams = JSONTransformer.transformer(nodeParams, jsonTransformDataSupport);
            if(objParams instanceof JSONObject jsonParams){
                params.putAll(jsonParams);
            }else{
                params.put("optParam", objParams);
            }
        }
        logger.info("自动运行api网关{}，参数:{}", nodeInfo.getOptCode(), params);
        DataOptResult result;
        try {
            // R-A：以提交链路 correlationId 作为 CallApiLog.runId，工作流与 DDE 执行明细可互查
            result = runOptApi.directCallApi(nodeInfo.getOptCode(), params,
                options == null ? null : options.getCorrelationId());
        } catch (Exception e) {
            throw new ObjectException(WorkflowException.AutoRunNodeDubboError,
                I18nSupport.getMessage("workflow.704.auto_run_node_error", nodeInst.getNodeInstId()));
        }
        // The runner returns errors as data. Only its native success envelope permits progression;
        // an unconfirmed result must not trigger automatic submission, retries or compensation.
        ResponseData response = result == null ? null : result.toResponseData();
        if (response == null || result.hasErrors()
                || response.getCode() != ResponseData.RESULT_OK && response.getCode() != ResponseData.HTTP_OK) {
            throw new ObjectException(WorkflowException.AutoRunNodeDubboError,
                I18nSupport.getMessage("workflow.704.auto_run_node_result_failed", nodeInst.getNodeInstId()));
        }
        return true;
    }
}
