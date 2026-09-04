package net.locode.platform.dde.debug;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Service
public class DdeDebugSessionManager {

    private static final long DEFAULT_TTL_MILLIS = Duration.ofMinutes(30).toMillis();

    @Autowired
    private BizOptFlowExecutor bizOptFlow;

    private final ConcurrentMap<String, DebugSessionRecord> sessions = new ConcurrentHashMap<>();
    private long ttlMillis = DEFAULT_TTL_MILLIS;

    public DdeDebugSessionManager() {
    }

    public DdeDebugSessionManager(BizOptFlowExecutor bizOptFlow) {
        this.bizOptFlow = bizOptFlow;
    }

    public DdeDebugSessionState start(IOptApiInfo optApiInfo, DataOptContext baseContext,
                                      String ownerUserCode, DdeDebugStartRequest request) {
        if (optApiInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("dde.604.debug_api_not_found"));
        }
        if (StringUtils.isBlank(ownerUserCode)) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.611.debug_session_owner_required"));
        }
        cleanupExpiredSessions();
        DdeDebugStartRequest safeRequest = request == null ? new DdeDebugStartRequest() : request;
        long now = System.currentTimeMillis();
        DebugSessionRecord record = new DebugSessionRecord();
        record.sessionId = UUID.randomUUID().toString();
        record.optApiInfo = optApiInfo;
        record.ownerUserCode = ownerUserCode;
        record.baseContext = baseContext == null ? new DataOptContext(java.util.Locale.getDefault()) : baseContext;
        record.breakpoints = normalizeBreakpoints(safeRequest.getBreakpoints());
        record.startedAt = now;
        record.updatedAt = now;
        record.expiresAt = now + ttlMillis;
        sessions.put(record.sessionId, record);

        String firstTargetNodeId = firstNonBlank(safeRequest.getRunTargetNodeId(), safeRequest.getDebugId());
        Integer firstBreakStepNo = safeRequest.getBreakStepNo();
        if (StringUtils.isBlank(firstTargetNodeId) && firstBreakStepNo == null) {
            firstBreakStepNo = 0;
        }
        return execute(record, "start", firstTargetNodeId, firstBreakStepNo);
    }

    public DdeDebugSessionState command(String sessionId, String ownerUserCode,
                                        DdeDebugCommandRequest request) {
        DebugSessionRecord record = requireLiveOwnedSession(sessionId, ownerUserCode);
        DdeDebugCommandRequest safeRequest = request == null ? new DdeDebugCommandRequest() : request;
        String command = StringUtils.defaultIfBlank(safeRequest.getCommand(), DdeDebugCommandRequest.COMMAND_CONTINUE);
        if (safeRequest.getBreakpoints() != null && !safeRequest.getBreakpoints().isEmpty()) {
            record.breakpoints = normalizeBreakpoints(safeRequest.getBreakpoints());
        }
        if (DdeDebugCommandRequest.COMMAND_STOP.equals(command)) {
            return stop(sessionId, ownerUserCode);
        }
        if (DdeDebugCommandRequest.COMMAND_STEP_INTO.equals(command)
            || DdeDebugCommandRequest.COMMAND_STEP_OVER.equals(command)) {
            return execute(record, command, null, record.lastStepNo + 1);
        }
        if (DdeDebugCommandRequest.COMMAND_STEP_OUT.equals(command)) {
            return execute(record, command, resolveContinueTarget(record, safeRequest), safeRequest.getBreakStepNo());
        }
        return execute(record, command, resolveContinueTarget(record, safeRequest), safeRequest.getBreakStepNo());
    }

    public DdeDebugSessionState get(String sessionId, String ownerUserCode) {
        DebugSessionRecord record = requireOwnedSession(sessionId, ownerUserCode);
        if (isExpired(record)) {
            sessions.remove(sessionId);
            DdeDebugSessionState expired = baseState(record);
            expired.setStatus(DdeDebugSessionState.STATUS_EXPIRED);
            expired.setControls(Collections.emptyList());
            return expired;
        }
        return record.state;
    }

    public DdeDebugSessionState stop(String sessionId, String ownerUserCode) {
        DebugSessionRecord record = requireLiveOwnedSession(sessionId, ownerUserCode);
        if (!sessions.remove(sessionId, record)) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("dde.604.debug_session_not_found", sessionId));
        }
        DdeDebugSessionState state = record.state == null ? baseState(record) : record.state;
        long now = System.currentTimeMillis();
        state.setStatus(DdeDebugSessionState.STATUS_STOPPED);
        state.setUpdatedAt(now);
        state.setControls(Collections.emptyList());
        addTrace(state, DdeDebugCommandRequest.COMMAND_STOP);
        return state;
    }

    public IOptApiInfo getOptApiInfo(String sessionId, String ownerUserCode) {
        return requireOwnedSession(sessionId, ownerUserCode).optApiInfo;
    }

    public void setTtlMillis(long ttlMillis) {
        this.ttlMillis = ttlMillis;
    }

    private DdeDebugSessionState execute(DebugSessionRecord record, String command, String targetNodeId, Integer breakStepNo) {
        DataOptContext context = copyContext(record.baseContext, record.optApiInfo);
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        if (StringUtils.isNotBlank(targetNodeId)) {
            context.setDebugId(targetNodeId);
        } else if (breakStepNo != null) {
            context.setBreakStepNo(breakStepNo);
        }

        try {
            DataOptResult result = bizOptFlow.run(record.optApiInfo, context);
            DdeDebugSessionState nextState = stateFromResult(record, result);
            addTrace(nextState, command);
            record.state = nextState;
            record.updatedAt = nextState.getUpdatedAt();
            record.expiresAt = nextState.getExpiresAt();
            return nextState;
        } catch (Exception e) {
            DdeDebugSessionState errorState = baseState(record);
            errorState.setStatus(DdeDebugSessionState.STATUS_ERROR);
            errorState.setErrorMessage(ObjectException.extortExceptionOriginMessage(e));
            if (e instanceof TransactionOutcomeException transactionException) {
                errorState.setErrorData(transactionException.getOutcome().toMap());
            }
            errorState.setControls(Collections.emptyList());
            addTrace(errorState, command);
            record.state = errorState;
            record.updatedAt = errorState.getUpdatedAt();
            record.expiresAt = errorState.getExpiresAt();
            return errorState;
        }
    }

    private DdeDebugSessionState stateFromResult(DebugSessionRecord record, DataOptResult result) {
        DdeDebugSessionState state = baseState(record);
        Object resultObject = result.getResultObject();
        if (resultObject instanceof JSONObject debugData && debugData.containsKey("stepNo")) {
            state.setStatus(DdeDebugSessionState.STATUS_PAUSED);
            int stepNo = debugData.getIntValue("stepNo");
            state.setStepNo(stepNo);
            record.lastStepNo = stepNo;
            DdeDebugFrame frame = new DdeDebugFrame();
            frame.setOptApiId(record.optApiInfo.getOptApiId());
            frame.setOptName(record.optApiInfo.getOptName());
            frame.setNodeId(debugData.getString("currentNodeId"));
            frame.setNodeType(debugData.getString("currentNodeType"));
            frame.setNodeName(debugData.getString("currentNodeName"));
            frame.setStepNo(stepNo);
            frame.setDepth(0);
            state.setCurrentFrame(frame);
            state.setSnapshot(snapshotFromDebugData(debugData));
            state.setControls(activeControls());
        } else if (result.hasErrors()) {
            state.setStatus(DdeDebugSessionState.STATUS_ERROR);
            state.setResult(result.getResultData());
            state.setControls(Collections.emptyList());
        } else {
            state.setStatus(DdeDebugSessionState.STATUS_COMPLETED);
            state.setStepNo(record.lastStepNo);
            state.setResult(result.getResultData());
            state.setControls(Collections.emptyList());
        }
        return state;
    }

    private DdeDebugSnapshot snapshotFromDebugData(JSONObject debugData) {
        DdeDebugSnapshot snapshot = new DdeDebugSnapshot();
        snapshot.setCurrentNodeData(debugData.get("currentNodeData"));
        Object dumpObject = debugData.get("dump");
        snapshot.setDump(dumpObject);
        if (dumpObject instanceof JSONObject dump) {
            snapshot.setAllNodeData(dump.get("allNodeData"));
            snapshot.setStackData(dump.get("stackData"));
        }
        return snapshot;
    }

    private DdeDebugSessionState baseState(DebugSessionRecord record) {
        long now = System.currentTimeMillis();
        record.updatedAt = now;
        record.expiresAt = now + ttlMillis;
        DdeDebugSessionState state = new DdeDebugSessionState();
        state.setSessionId(record.sessionId);
        state.setOptApiId(record.optApiInfo.getOptApiId());
        state.setOptName(record.optApiInfo.getOptName());
        state.setStepNo(record.lastStepNo);
        state.setBreakpoints(new LinkedHashSet<>(record.breakpoints));
        state.setStartedAt(record.startedAt);
        state.setUpdatedAt(record.updatedAt);
        state.setExpiresAt(record.expiresAt);
        if (record.state != null) {
            state.setTrace(new ArrayList<>(record.state.getTrace()));
            state.setCurrentFrame(record.state.getCurrentFrame());
        }
        return state;
    }

    private DataOptContext copyContext(DataOptContext source, IOptApiInfo optApiInfo) {
        DataOptContext copy = new DataOptContext(source.getLocale());
        copy.setOptApiInfo(optApiInfo);
        copy.setExitWhenError(source.getExitWhenError());
        copy.setLogLevel(source.getLogLevel());
        if (source.getCallStackData() != null) {
            for (Map.Entry<String, Object> entry : source.getCallStackData().entrySet()) {
                copy.setStackData(entry.getKey(), entry.getValue());
            }
        }
        return copy;
    }

    private String resolveContinueTarget(DebugSessionRecord record, DdeDebugCommandRequest request) {
        String requestTarget = firstNonBlank(request.getTargetNodeId(), request.getDebugId());
        if (StringUtils.isNotBlank(requestTarget)) {
            return requestTarget;
        }
        String currentNodeId = record.state != null && record.state.getCurrentFrame() != null
            ? record.state.getCurrentFrame().getNodeId()
            : null;
        for (String breakpoint : record.breakpoints) {
            if (!Strings.CS.equals(breakpoint, currentNodeId)) {
                return breakpoint;
            }
        }
        return null;
    }

    private DebugSessionRecord requireOwnedSession(String sessionId, String ownerUserCode) {
        DebugSessionRecord record = sessions.get(sessionId);
        if (record == null || StringUtils.isBlank(ownerUserCode)
                || !Strings.CS.equals(record.ownerUserCode, ownerUserCode)) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("dde.604.debug_session_not_found", sessionId));
        }
        return record;
    }

    private DebugSessionRecord requireLiveOwnedSession(String sessionId, String ownerUserCode) {
        DebugSessionRecord record = requireOwnedSession(sessionId, ownerUserCode);
        if (isExpired(record)) {
            sessions.remove(sessionId, record);
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("dde.604.debug_session_not_found", sessionId));
        }
        return record;
    }

    private boolean isExpired(DebugSessionRecord record) {
        return record.expiresAt < System.currentTimeMillis();
    }

    private void cleanupExpiredSessions() {
        for (Map.Entry<String, DebugSessionRecord> entry : sessions.entrySet()) {
            if (isExpired(entry.getValue())) {
                sessions.remove(entry.getKey());
            }
        }
    }

    private Set<String> normalizeBreakpoints(Set<String> breakpoints) {
        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        if (breakpoints == null) {
            return normalized;
        }
        for (String breakpoint : breakpoints) {
            if (StringUtils.isNotBlank(breakpoint)) {
                normalized.add(breakpoint);
            }
        }
        return normalized;
    }

    private List<String> activeControls() {
        return List.of(
            DdeDebugCommandRequest.COMMAND_CONTINUE,
            DdeDebugCommandRequest.COMMAND_STEP_INTO,
            DdeDebugCommandRequest.COMMAND_STEP_OVER,
            DdeDebugCommandRequest.COMMAND_STEP_OUT,
            DdeDebugCommandRequest.COMMAND_STOP);
    }

    private void addTrace(DdeDebugSessionState state, String command) {
        DdeDebugTraceEntry entry = new DdeDebugTraceEntry();
        entry.setCommand(command);
        entry.setStatus(state.getStatus());
        entry.setStepNo(state.getStepNo());
        entry.setTimestamp(state.getUpdatedAt());
        DdeDebugFrame frame = state.getCurrentFrame();
        if (frame != null) {
            entry.setNodeId(frame.getNodeId());
            entry.setNodeType(frame.getNodeType());
            entry.setNodeName(frame.getNodeName());
        }
        state.getTrace().add(entry);
    }

    private static String firstNonBlank(String first, String second) {
        return StringUtils.isNotBlank(first) ? first : second;
    }

    private static class DebugSessionRecord {
        private String sessionId;
        private IOptApiInfo optApiInfo;
        private String ownerUserCode;
        private DataOptContext baseContext;
        private Set<String> breakpoints = new LinkedHashSet<>();
        private DdeDebugSessionState state;
        private int lastStepNo = -1;
        private long startedAt;
        private long updatedAt;
        private long expiresAt;
    }
}
