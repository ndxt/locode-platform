package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** IM stores a bounded description of issued page queries and their completion status. */
final class ImPageActionRecord {
    private static final Set<String> NAVIGATION = Set.of("source", "id", "applicationId", "pageId", "title",
        "description", "params", "inputSchema", "parameterValues", "parameterIssue", "selections", "parameterOptions",
        "definitionDigest", "navigationId", "parameterRevision", "pageAction");
    private static final Set<String> ACTION = Set.of("actionId", "mode", "values", "bindingId", "autoOpen", "gateways", "receipt");
    private static final Set<String> GATEWAY = Set.of("gatewayFileId", "bindings", "definitionDigest");
    private static final Set<String> RECEIPT = Set.of("status", "completedAt", "sourceApiId");
    private static final Set<String> STATUS = Set.of("success", "partial", "failed", "stale");
    private static final Set<String> UNSAFE = Set.of("constructor", "prototype", "__proto__");
    private static final Pattern NAME = Pattern.compile("[A-Za-z_$][A-Za-z0-9_$]{0,63}");
    private static final Pattern RESOURCE_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern BINDING_ID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
    private static final Pattern DIGEST = Pattern.compile("[a-f0-9]{64}");
    private static final Pattern REQUEST_ID = Pattern.compile("[a-f0-9]{32}");
    private static final Pattern UTC_TIME = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{3})?Z");

    private ImPageActionRecord() {}

    static void validate(JSONObject message, String applicationId, Set<String> requestIds) {
        if (!message.containsKey("navigation")) return;
        if (!(message.get("navigation") instanceof JSONArray navigation)) throw invalid();
        for (Object value : navigation) {
            if (!(value instanceof JSONObject target) || !target.containsKey("pageAction")) continue;
            if (!"assistant".equals(message.get("role")) || !NAVIGATION.containsAll(target.keySet())
                    || !"page".equals(target.get("source")) || !applicationId.equals(target.get("applicationId"))
                    || !match(target.get("pageId"), BINDING_ID) || !target.get("pageId").equals(target.get("id"))
                    || !match(target.get("definitionDigest"), DIGEST) || !match(target.get("navigationId"), REQUEST_ID)
                    || !requestIds.add(target.getString("navigationId"))
                    || !(target.get("pageAction") instanceof JSONObject action)) throw invalid();
            validateAction(action);
        }
    }

    private static void validateAction(JSONObject action) {
        Object mode = action.get("mode");
        if (!ACTION.containsAll(action.keySet()) || !name(action.get("actionId"))
                || !("current".equals(mode) || "open".equals(mode))
                || (("current".equals(mode) || action.containsKey("bindingId")) && !match(action.get("bindingId"), BINDING_ID))
                || (action.containsKey("autoOpen") && !Boolean.TRUE.equals(action.get("autoOpen")))
                || !(action.get("values") instanceof JSONObject values) || values.size() > 16
                || !(action.get("gateways") instanceof JSONArray gateways) || gateways.isEmpty() || gateways.size() > 16)
            throw invalid();
        for (String field : values.keySet()) {
            Object value = values.get(field);
            if (!name(field) || !(value == null || value instanceof Boolean
                    || value instanceof String text && text.length() <= 4096
                    || value instanceof Number number && Double.isFinite(number.doubleValue()))) throw invalid();
        }
        Set<String> ids = new HashSet<>();
        for (Object item : gateways) {
            if (!(item instanceof JSONObject gateway) || !GATEWAY.equals(gateway.keySet())
                    || !match(gateway.get("gatewayFileId"), RESOURCE_ID) || UNSAFE.contains(gateway.get("gatewayFileId"))
                    || !ids.add(gateway.getString("gatewayFileId")) || !match(gateway.get("definitionDigest"), DIGEST)
                    || !(gateway.get("bindings") instanceof JSONObject bindings) || bindings.size() > 16) throw invalid();
            for (String key : bindings.keySet()) {
                if (!name(key) || !name(bindings.get(key))) throw invalid();
            }
        }
        if (action.containsKey("receipt")) {
            if (!(action.get("receipt") instanceof JSONObject receipt) || !RECEIPT.containsAll(receipt.keySet())
                    || !(receipt.get("status") instanceof String status) || !STATUS.contains(status)
                    || !match(receipt.get("completedAt"), UTC_TIME)
                    || (receipt.containsKey("sourceApiId") && !ids.contains(receipt.get("sourceApiId")))) throw invalid();
        }
    }

    private static boolean match(Object value, Pattern pattern) {
        return value instanceof String text && pattern.matcher(text).matches();
    }

    private static boolean name(Object value) {
        return match(value, NAME) && !UNSAFE.contains(value);
    }

    private static ObjectException invalid() {
        return new ObjectException(400, I18nSupport.getMessage("im.agent.invalid"));
    }
}
