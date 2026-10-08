package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;

import net.locode.platform.workflow.po.FlowInfo;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class WorkflowDefinitionPolicyTest {
    private FlowInfo definition() {
        FlowInfo f = new FlowInfo();
        f.setFlowCode("f1"); f.setFlowVersion(2); f.setFlowState("B"); f.setDeleted(false);
        f.setTopUnit("tenant"); f.setApplicationId("app"); f.setModuleId("common-real-id");
        return f;
    }

    @ParameterizedTest
    @CsvSource({"0,A", "0,E", "0,B", "1,A", "1,C", "1,D", "1,E"})
    void rejectsDraftDisabledAndObsoleteVersions(int version, String state) {
        FlowInfo f = definition(); f.setFlowVersion(version); f.setFlowState(state);
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertStartable(f));
    }

    @Test void permitsEnabledPublishedVersion() {
        Assertions.assertDoesNotThrow(() -> WorkflowDefinitionPolicy.assertStartable(definition()));
    }

    @Test void rejectsDeletedAndUnknownDeletionState() {
        FlowInfo f = definition(); f.setDeleted(true);
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertStartable(f));
        f.setDeleted(null);
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertStartable(f));
    }

    @Test void rejectsCrossApplicationTenantAndMissingContext() {
        FlowInfo f = definition();
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertScope(f, "other", "app"));
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertScope(f, "tenant", "other"));
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertScope(f, "tenant", null));
        Assertions.assertDoesNotThrow(() -> WorkflowDefinitionPolicy.assertScope(f, "tenant", "app"));
    }

    @Test void usesActualCommonModuleIdentityAndRejectsSiblingModule() {
        FlowInfo f = definition();
        Assertions.assertDoesNotThrow(() -> WorkflowDefinitionPolicy.assertGatewayModule(f, "app", "api-module", "common-real-id"));
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertGatewayModule(f, "app", "api-module", "app_common"));
        f.setModuleId("api-module");
        Assertions.assertDoesNotThrow(() -> WorkflowDefinitionPolicy.assertGatewayModule(f, "app", "api-module", null));
        f.setModuleId("sibling");
        Assertions.assertThrows(ObjectException.class, () -> WorkflowDefinitionPolicy.assertGatewayModule(f, "app", "api-module", "common-real-id"));
    }
}
