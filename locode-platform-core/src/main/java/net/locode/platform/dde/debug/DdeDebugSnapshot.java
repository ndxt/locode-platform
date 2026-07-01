package net.locode.platform.dde.debug;

import lombok.Data;

@Data
public class DdeDebugSnapshot {

    private Object currentNodeData;
    private Object allNodeData;
    private Object stackData;
    private Object dump;
}
