package net.locode.platform.dde.debug;

import lombok.Data;

@Data
public class DdeDebugFrame {

    private String nodeId;
    private String nodeType;
    private String nodeName;
    private String optApiId;
    private String optName;
    private int stepNo;
    private int depth;
}
