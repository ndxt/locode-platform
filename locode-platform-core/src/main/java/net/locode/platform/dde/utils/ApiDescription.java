package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.po.OptApiDraft;

/** Storage projection for the API's display-only description; executable content is untouched. */
public final class ApiDescription {
    private static final int MAX_LENGTH = 256;

    private ApiDescription() {}

    public static String truncate(String description) {
        if (description == null || description.length() <= MAX_LENGTH) return description;
        int end = MAX_LENGTH;
        if (Character.isHighSurrogate(description.charAt(end - 1))
                && Character.isLowSurrogate(description.charAt(end))) end--;
        return description.substring(0, end);
    }

    public static void normalize(OptApiDraft draft) {
        String description = truncate(draft.getOptDesc());
        draft.setOptDesc(description);
        JSONObject schema = draft.getSchemaProps();
        if (schema == null) return;
        JSONObject schemaMeta = schema.getJSONObject("meta");
        if (schemaMeta != null && schemaMeta.containsKey("optDesc")) normalizeMirror(schemaMeta, description);
        JSONObject document = schema.getJSONObject("gatewayEditorDocument");
        JSONObject meta = document == null ? null : document.getJSONObject("meta");
        // Keep an existing editor mirror consistent with the canonical column, without
        // manufacturing documents or changing nodes, SQL, scripts or request/response metadata.
        normalizeMirror(meta, description);
    }

    private static void normalizeMirror(JSONObject meta, String description) {
        if (meta != null && (description != null || meta.containsKey("optDesc"))) meta.put("optDesc", description);
    }
}
