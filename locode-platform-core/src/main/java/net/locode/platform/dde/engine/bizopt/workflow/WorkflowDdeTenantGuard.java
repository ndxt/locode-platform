package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.Locale;

/**
 * DDE 工作流组件的租户边界校验。
 *
 * <p>DDE 接口的业务角色权限由 DDE 自己负责；这里仅保证运行时引用的流程实体属于
 * 当前调用上下文租户，避免通过实例或节点 ID 跨租户读写数据。</p>
 */
final class WorkflowDdeTenantGuard {

    private WorkflowDdeTenantGuard() {
    }

    /**
     * "按节点操作"组件的统一前置结果：加载并校验后的节点、流程实例与当前操作用户。
     * {@code error} 非 null 表示前置校验失败（数据不存在 / 无当前用户），调用方直接返回该错误。
     */
    record NodeOperationContext(NodeInstance nodeInstance, FlowInstance flowInstance,
                                UserInfo currentUser, ResponseData error) {

        static NodeOperationContext fail(ResponseData error) {
            return new NodeOperationContext(null, null, null, error);
        }
    }

    /**
     * "按节点操作"组件的统一前置步骤：加载节点与所属流程实例、校验租户归属
     * （内部走 {@link #assertNode}，越界仍抛异常）、解析当前操作用户。
     *
     * <p>"数据不存在 / 无当前用户"属参数类错误，返回错误响应而非抛异常，
     * 避免触发 DDE 引擎的节点重试逻辑，与各组件原有行为一致。</p>
     *
     * @param context      DDE 数据操作上下文
     * @param runtimeQuery 运行时查询服务
     * @param nodeInstId   节点实例 ID（须非空，由调用方先行校验）
     * @param requireUser  是否要求当前用户非空（写操作传 true）
     * @return 操作上下文；error 非 null 时其余字段为 null
     */
    static NodeOperationContext prepareNodeOperation(DataOptContext context,
                                                     FlowRuntimeQueryService runtimeQuery,
                                                     String nodeInstId, boolean requireUser) {
        NodeInstance nodeInstance = runtimeQuery.getNodeInstById(nodeInstId);
        FlowInstance flowInstance = nodeInstance == null ? null
            : runtimeQuery.getFlowInstById(nodeInstance.getFlowInstId());
        if (nodeInstance == null || flowInstance == null) {
            return NodeOperationContext.fail(makeErrorResponse(context,
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID, "error.604.data_not_found"));
        }
        assertNode(context, flowInstance, nodeInstance);
        UserInfo currentUser = context.getCurrentUser();
        if (requireUser && currentUser == null) {
            return NodeOperationContext.fail(makeErrorResponse(context,
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID, "error.701.field_is_blank", "currentUser"));
        }
        return new NodeOperationContext(nodeInstance, flowInstance, currentUser, null);
    }

    static String requireTopUnit(DataOptContext context) {
        String topUnit = context == null ? null : context.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                message(context, "workflow.611.dde_topunit_required"));
        }
        return topUnit;
    }

    static void assertFlow(DataOptContext context, FlowInstance flowInstance) {
        String topUnit = requireTopUnit(context);
        if (flowInstance == null || StringUtils.isBlank(flowInstance.getTopUnit())
                || !Strings.CS.equals(topUnit, flowInstance.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                message(context, "workflow.403.flow_not_belong_to_tenant"));
        }
    }

    static void assertNode(DataOptContext context, FlowInstance flowInstance, NodeInstance nodeInstance) {
        assertFlow(context, flowInstance);
        if (nodeInstance == null || !Strings.CS.equals(flowInstance.getFlowInstId(), nodeInstance.getFlowInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                message(context, "workflow.403.node_not_belong_to_flow"));
        }
    }

    private static ResponseData makeErrorResponse(DataOptContext context, int code,
                                                  String messageCode, Object... args) {
        return ResponseData.makeErrorMessage(code, message(context, messageCode, args));
    }

    private static String message(DataOptContext context, String messageCode, Object... args) {
        Locale locale = context == null || context.getLocale() == null
            ? Locale.getDefault() : context.getLocale();
        return I18nSupport.getMessage(messageCode, locale, args);
    }
}
