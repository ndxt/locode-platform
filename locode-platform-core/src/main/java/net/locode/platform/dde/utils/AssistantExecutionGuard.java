package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.I18nSupport;

/** Optional guard for assistant calls; ordinary callers keep the existing execution path. */
public final class AssistantExecutionGuard {
    public static final String DEFINITION_HEADER = "X-Locode-Assistant-Definition";

    private AssistantExecutionGuard() { }

    public static IOptApiInfo prepare(IOptApiInfo api, String runType, HttpServletRequest request) {
        String expected = request.getHeader(DEFINITION_HEADER);
        if (expected == null) return api;
        if (!expected.matches("[a-f0-9]{64}") || !ConstantValue.RUN_TYPE_NORMAL.equals(runType)
                || !(api instanceof OptApiInfo)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.assistant.invalid_execution"));
        }
        // Check and execute the same private snapshot, even if publication replaces the cached object.
        OptApiInfo snapshot = JSON.parseObject(JSON.toJSONString(api), OptApiInfo.class);
        JSONObject row = (JSONObject) JSON.toJSON(snapshot);
        row.put("asyncRun", snapshot.isAsyncRun());
        if (!expected.equals(ApiDefinitionDigest.compute(row))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.assistant.definition_changed"));
        }
        JSONObject props = snapshot.getExtProps();
        JSONObject agent = props == null ? null : props.getJSONObject("x-agent");
        JSONObject execution = agent == null ? null : agent.getJSONObject("execution");
        if (execution == null || !"read".equals(execution.getString("effect")) || snapshot.isAsyncRun()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.assistant.read_only_required"));
        }
        return snapshot;
    }
}
