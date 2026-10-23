package net.locode.platform.ontology.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;

/**
 * Defensive reads for stored, potentially unfinished documents. These helpers neither validate
 * the ontology contract nor alter the saved model. Semantic diagnostics belong to TypeScript.
 */
public final class OntologyDocumentValues {
    private OntologyDocumentValues() { }

    public static JSONObject object(JSONObject owner, String field) {
        return owner != null && owner.get(field) instanceof JSONObject object ? object : null;
    }

    public static JSONArray array(JSONObject owner, String field) {
        return owner != null && owner.get(field) instanceof JSONArray array ? array : null;
    }

    public static JSONObject object(JSONArray owner, int index) {
        return owner != null && owner.get(index) instanceof JSONObject object ? object : null;
    }

    public static JSONArray rows(JSONObject owner, String field) {
        JSONArray array = array(owner, field);
        return array == null ? null : new JSONArray(array.stream().filter(JSONObject.class::isInstance).toList());
    }

    public static String text(JSONObject owner, String field) {
        return owner == null ? null : text(owner.get(field));
    }

    public static String text(Object value) {
        return value instanceof String text ? text : null;
    }

    public static String text(JSONArray owner, int index) {
        return owner == null ? null : text(owner.get(index));
    }

    /** Recognize only declared reference identities; this does not verify their targets. */
    public static boolean hasImplementationReference(JSONObject implementation) {
        String kind = text(implementation, "kind");
        String identityField = switch (kind == null ? "" : kind) {
            case "dde-api" -> "optApiId";
            case "workflow" -> "flowCode";
            case "function" -> "functionRef";
            default -> null;
        };
        return identityField != null && StringUtils.isNotBlank(text(implementation, identityField));
    }
}
