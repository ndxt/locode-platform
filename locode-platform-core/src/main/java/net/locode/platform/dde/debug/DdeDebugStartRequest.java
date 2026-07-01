package net.locode.platform.dde.debug;

import lombok.Data;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Data
public class DdeDebugStartRequest {

    private String optApiId;
    private String method;
    private String taskType;
    private Map<String, Object> params = new LinkedHashMap<>();
    private Map<String, Object> queryParams = new LinkedHashMap<>();
    private Object body;
    private Object requestBody;
    private Map<String, String> headers = new LinkedHashMap<>();
    private Map<String, String> cookies = new LinkedHashMap<>();
    private List<String> urlParams;
    private String runTargetNodeId;
    private String debugId;
    private Integer breakStepNo;
    private Set<String> breakpoints = new LinkedHashSet<>();

    public Map<String, Object> effectiveQueryParams() {
        return queryParams != null && !queryParams.isEmpty() ? queryParams : params;
    }

    public Object effectiveBody() {
        return requestBody != null ? requestBody : body;
    }
}
