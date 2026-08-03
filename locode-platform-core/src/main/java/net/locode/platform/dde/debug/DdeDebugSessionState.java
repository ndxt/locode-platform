package net.locode.platform.dde.debug;

import lombok.Data;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Data
public class DdeDebugSessionState {

    public static final String STATUS_PAUSED = "paused";
    public static final String STATUS_COMPLETED = "completed";
    public static final String STATUS_STOPPED = "stopped";
    public static final String STATUS_ERROR = "error";
    public static final String STATUS_EXPIRED = "expired";

    private String sessionId;
    private String optApiId;
    private String optName;
    private String status;
    private int stepNo;
    private DdeDebugFrame currentFrame;
    private DdeDebugSnapshot snapshot;
    private Object result;
    private String errorMessage;
    private Object errorData;
    private Set<String> breakpoints = new LinkedHashSet<>();
    private List<String> controls = new ArrayList<>();
    private List<DdeDebugTraceEntry> trace = new ArrayList<>();
    private long startedAt;
    private long updatedAt;
    private long expiresAt;
}
