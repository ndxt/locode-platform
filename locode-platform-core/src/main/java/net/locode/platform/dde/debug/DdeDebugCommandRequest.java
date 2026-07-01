package net.locode.platform.dde.debug;

import lombok.Data;

import java.util.LinkedHashSet;
import java.util.Set;

@Data
public class DdeDebugCommandRequest {

    public static final String COMMAND_CONTINUE = "continue";
    public static final String COMMAND_STEP_INTO = "stepInto";
    public static final String COMMAND_STEP_OVER = "stepOver";
    public static final String COMMAND_STEP_OUT = "stepOut";
    public static final String COMMAND_STOP = "stop";

    private String command;
    private String targetNodeId;
    private String debugId;
    private Integer breakStepNo;
    private Set<String> breakpoints = new LinkedHashSet<>();
}
