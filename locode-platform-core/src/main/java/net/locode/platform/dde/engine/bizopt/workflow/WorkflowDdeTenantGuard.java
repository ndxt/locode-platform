package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.apache.commons.lang3.StringUtils;

/**
 * DDE 工作流组件的租户边界校验。
 *
 * <p>DDE 接口的业务角色权限由 DDE 自己负责；这里仅保证运行时引用的流程实体属于
 * 当前调用上下文租户，避免通过实例或节点 ID 跨租户读写数据。</p>
 */
final class WorkflowDdeTenantGuard {

    private WorkflowDdeTenantGuard() {
    }

    static String requireTopUnit(DataOptContext context) {
        String topUnit = context == null ? null : context.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流 DDE 操作必须指定租户");
        }
        return topUnit;
    }

    static void assertFlow(DataOptContext context, FlowInstance flowInstance) {
        String topUnit = requireTopUnit(context);
        if (flowInstance == null || StringUtils.isBlank(flowInstance.getTopUnit())
                || !StringUtils.equals(topUnit, flowInstance.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程实例不属于当前租户");
        }
    }

    static void assertNode(DataOptContext context, FlowInstance flowInstance, NodeInstance nodeInstance) {
        assertFlow(context, flowInstance);
        if (nodeInstance == null || !StringUtils.equals(flowInstance.getFlowInstId(), nodeInstance.getFlowInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程节点不属于指定流程实例");
        }
    }
}
