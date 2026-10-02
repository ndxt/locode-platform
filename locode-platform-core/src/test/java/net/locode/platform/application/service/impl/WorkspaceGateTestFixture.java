package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ProjectWriteGateManager;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.function.Supplier;

/** Existing workspace conversion tests isolate their algorithm; real gate/SQL is covered by ProjectWriteGateManagerH2Test. */
public final class WorkspaceGateTestFixture {
    private WorkspaceGateTestFixture() { }

    public static void attach(WorkspaceSyncManagerImpl manager) {
        ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);
        Mockito.when(gate.projectState(Mockito.anyString())).thenAnswer(call -> JSONObject.of("generation", "0", "projectRevision", "0"));
        Mockito.doAnswer(call -> ((Supplier<?>) call.getArgument(4)).get()).when(gate)
                .execute(Mockito.anyString(), Mockito.nullable(String.class), Mockito.any(), Mockito.any(), Mockito.any());
        ReflectionTestUtils.setField(manager, "projectWriteGateManager", gate);
    }
}
