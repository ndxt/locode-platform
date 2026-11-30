package net.locode.platform.dde.debug;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.impl.BizOptFlowTestBase;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.system.po.LoginInfo;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

public class DdeDebugSessionManagerTest extends BizOptFlowTestBase {

    @Test
    public void startAndStepDebugSession() throws Exception {
        OptApiInfo apiInfo = loadFlowFromJson("tc601_debug_by_id.json");
        DdeDebugSessionManager manager = new DdeDebugSessionManager(bizOptFlow);
        DdeDebugStartRequest request = new DdeDebugStartRequest();
        request.setBreakpoints(new LinkedHashSet<>(List.of("data2")));
        String ownerUserCode = "developer";

        DataOptContext context = createDebugContext();
        LoginInfo login = new LoginInfo();
        login.setTopUnit("login-tenant");
        context.setStackData(ConstantValue.SESSION_LOGIN_INFO_TAG, login);
        DdeDebugSessionState state = manager.start(apiInfo, context, ownerUserCode, request);
        String sessionId = state.getSessionId();

        assertNotNull(state.getSessionId());
        assertEquals(DdeDebugSessionState.STATUS_PAUSED, state.getStatus());
        assertEquals(0, state.getStepNo());
        assertNotNull(state.getCurrentFrame());
        assertEquals("start", state.getCurrentFrame().getNodeId());
        assertTrue(state.getControls().contains(DdeDebugCommandRequest.COMMAND_STEP_INTO));
        assertTrue(state.getBreakpoints().contains("data2"));
        assertThrows(ObjectException.class,
            () -> manager.get(sessionId, "other-user"));
        DdeDebugCommandRequest unauthorizedCommand = new DdeDebugCommandRequest();
        unauthorizedCommand.setCommand(DdeDebugCommandRequest.COMMAND_STEP_INTO);
        assertThrows(ObjectException.class,
            () -> manager.command(sessionId, "other-user", unauthorizedCommand));
        assertThrows(ObjectException.class,
            () -> manager.stop(sessionId, "other-user"));

        DdeDebugCommandRequest stepInto = new DdeDebugCommandRequest();
        stepInto.setCommand(DdeDebugCommandRequest.COMMAND_STEP_INTO);
        state = manager.command(state.getSessionId(), ownerUserCode, stepInto);

        assertEquals(DdeDebugSessionState.STATUS_PAUSED, state.getStatus());
        assertEquals(1, state.getStepNo());
        assertEquals("data1", state.getCurrentFrame().getNodeId());
        Map<?, ?> debugStack = (Map<?, ?>) state.getSnapshot().getStackData();
        assertSame(apiInfo, debugStack.get(ConstantValue.API_INFO_TAG));
        assertSame(login, debugStack.get(ConstantValue.SESSION_LOGIN_INFO_TAG));

        DdeDebugCommandRequest continueToData2 = new DdeDebugCommandRequest();
        continueToData2.setCommand(DdeDebugCommandRequest.COMMAND_CONTINUE);
        continueToData2.setTargetNodeId("data2");
        state = manager.command(state.getSessionId(), ownerUserCode, continueToData2);

        assertEquals(DdeDebugSessionState.STATUS_PAUSED, state.getStatus());
        assertEquals(2, state.getStepNo());
        assertEquals("data2", state.getCurrentFrame().getNodeId());

        state = manager.stop(state.getSessionId(), ownerUserCode);

        assertEquals(DdeDebugSessionState.STATUS_STOPPED, state.getStatus());
        assertThrows(ObjectException.class,
            () -> manager.get(sessionId, ownerUserCode));
    }

    private DataOptContext createDebugContext() {
        return new DataOptContext(Locale.CHINA);
    }
}
