package net.locode.platform.dde.debug;

import lombok.Data;

@Data
public class DdeDebugTraceEntry {

    private String command;
    private String status;
    private String nodeId;
    private String nodeType;
    private String nodeName;
    private int stepNo;
    private long timestamp;
}
