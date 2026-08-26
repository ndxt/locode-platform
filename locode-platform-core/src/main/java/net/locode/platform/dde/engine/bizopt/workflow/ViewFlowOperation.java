package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowViewService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("viewFlowOperation")
public class ViewFlowOperation implements BizOperation {
    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowViewService flowViewService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 流程预览：获取流程状态图、获取流程时序图； 旧版本还有统计信息，如果需要应该单独建一个组件
     * flowInstId: "流程实例ID（必填）",
     * viewType: "查看类型（必填）：
     *         nodeList 返回所有已办节点和在办节点，供前端展示时序图,
     *         flowGraph 返回所有已办节点和在办节点和流程图json供前端展示流程状态图,
     *         lastUpdateNode 返回最近变动的节点（timeSpan 时间段内），供待办对账同步增量拉取 ",
     * timeSpan: "时间段（lastUpdateNode 可选，DateTimeSpan 格式如 30m / 1h / 2d12h，默认 30m）"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 待办列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        String viewType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "viewType", null);
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(viewType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId | viewType"}, dataOptContext.getLocale()));
        }
        FlowInstance flowInstance = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertFlow(dataOptContext, flowInstance);
        String timeSpanParam = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "timeSpan", "30m");
        Object result = switch (viewType) {
            case "nodeList" -> flowRuntimeQueryService.listFlowInstNodes(flowInstId);
            case "flowGraph" -> flowViewService.viewFlowNodeInstance(flowInstId);
            case "lastUpdateNode" -> flowRuntimeQueryService.listRecentlyUpdatedNodes(flowInstId,
                    new com.centit.support.common.DateTimeSpan(timeSpanParam));
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"viewType"}, dataOptContext.getLocale()));
        };
        if (result instanceof ResponseData response) {
            return response;
        }
        if (result != null) {
            bizModel.putDataSet(bizOptNode.getId(), result);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
