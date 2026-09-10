package net.locode.platform.ontology.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.ArrayList;

/** Publication-only checks; draft diagnostics remain useful before human review. */
public final class OntologyPublication {
    private OntologyPublication() { }

    public static void enforce(JSONObject definition, List<OntologyDiagnostic> diagnostics,
                               String confirmedToken, String user) {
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
        JSONObject content = JSONObject.parseObject(definition.toJSONString());
        content.remove("x-publish-review");
        String token = OntologyIdentity.storageId("publication", user,
                JSONObject.toJSONString(canonical(content)), String.join("\n", warnings));
        if (!token.equals(confirmedToken)) {
            ObjectException error = new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "ONT-PUB-602 请复核当前版本的 warning 后提交 confirmationToken");
            error.setObjectData(new JSONObject().fluentPut("confirmationToken", token)
                    .fluentPut("diagnostics", diagnostics));
            throw error;
        }
        definition.put("x-publish-review", new JSONObject().fluentPut("user", user)
                .fluentPut("time", new Date()).fluentPut("token", token).fluentPut("warnings", warnings));
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(key.toString(), canonical(item)));
            return sorted;
        }
        if (value instanceof List<?> list) {
            List<Object> result = new ArrayList<>();
            list.forEach(item -> result.add(canonical(item)));
            return result;
        }
        return value;
    }
}
