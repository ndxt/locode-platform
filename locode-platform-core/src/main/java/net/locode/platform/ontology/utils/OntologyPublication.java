package net.locode.platform.ontology.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.validation.OntologyDiagnostic;

import java.util.Date;
import java.util.List;

/** Publication-only checks; draft diagnostics remain useful before human review. */
public final class OntologyPublication {
    private OntologyPublication() { }

    /**
     * Publish gate: error diagnostics (including unconfirmed inferred elements) block the
     * publication; remaining warnings require an explicit acknowledgement flag in the publish
     * request. The caller's diagnostic list is appended to, never replaced.
     */
    public static void enforce(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                               boolean warningsConfirmed, String user) {
        JSONObject provenance = definition.getJSONObject("provenance");
        if (provenance != null) {
            for (String category : provenance.keySet()) {
                Object value = provenance.get(category);
                if (!(value instanceof JSONObject entries)) { continue; }
                for (String id : entries.keySet()) {
                    Object entry = entries.get(id);
                    if (entry instanceof JSONObject item && "inferred".equals(item.getString("status"))) {
                        diagnostics.add(new OntologyDiagnostic("error", "ONT-PUB-601",
                                "provenance." + category + "." + id,
                                "推断元素必须人工确认后发布", "OntologyPublication"));
                    }
                }
            }
        }
        if (diagnostics.stream().anyMatch(d -> "error".equals(d.getSeverity()))) {
            ObjectException error = new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "ONT-PUB-601 本体发布校验失败");
            error.setObjectData(diagnostics);
            throw error;
        }
        List<String> warnings = diagnostics.stream()
                .filter(d -> "warning".equals(d.getSeverity()) && !"ONT-BIND-121".equals(d.getCode()))
                .map(d -> d.getCode() + ":" + d.getPath() + ":" + d.getMessage()).sorted().toList();
        if (warnings.isEmpty()) { return; }
        if (!warningsConfirmed) {
            ObjectException error = new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "ONT-PUB-602 存在 warning，请复核确认后再发布");
            error.setObjectData(diagnostics);
            throw error;
        }
        definition.put("x-publish-review", new JSONObject().fluentPut("user", user)
                .fluentPut("time", new Date()).fluentPut("warnings", warnings));
    }
}
