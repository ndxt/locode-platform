package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;

import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.workflow.po.FlowInfo;

import org.apache.commons.lang3.StringUtils;

/** Shared policy for definition reads and NEW instances; existing instance execution is unchanged. */
public final class WorkflowDefinitionPolicy {
    private WorkflowDefinitionPolicy() { }

    public static void assertScope(FlowInfo flow, String topUnit, String applicationId) {
        if (flow == null) fail("error.604.flow_not_found");
        if (StringUtils.isBlank(topUnit) || !topUnit.equals(flow.getTopUnit())) {
            fail("workflow.611.flow_tenant_mismatch");
        }
        if (StringUtils.isBlank(applicationId) || !applicationId.equals(flow.getApplicationId())) {
            fail("workflow.611.flow_application_mismatch");
        }
    }

    /** Mirrors listFlowForSelectedByModule: current API module and the application's common module. */
    public static void assertGatewayModule(FlowInfo flow, String applicationId, String apiModuleId, String commonModuleId) {
        String owner = flow == null ? null : flow.getModuleId();
        if (StringUtils.isBlank(applicationId) || StringUtils.isBlank(owner)
                || !(owner.equals(apiModuleId) || owner.equals(commonModuleId))) {
            fail("workflow.611.flow_module_mismatch");
        }
    }

    public static void assertStartable(FlowInfo flow) {
        if (flow == null || !Boolean.FALSE.equals(flow.isDeleted())) fail("error.604.flow_not_found");
        if (flow.getFlowVersion() == null || flow.getFlowVersion() < 1
                || !FlowInfo.FLOW_STATE_NORMAL.equals(flow.getFlowState())) {
            fail("workflow.611.flow_not_startable");
        }
    }

    private static void fail(String key) {
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key));
    }
}
