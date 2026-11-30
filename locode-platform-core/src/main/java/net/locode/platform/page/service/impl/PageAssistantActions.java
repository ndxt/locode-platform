package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Checks the restricted read-only page language and derives its public Gateway bindings. */
final class PageAssistantActions {
    private static final String FIELD = "[A-Za-z_$][A-Za-z0-9_$]{0,63}";
    private static final Pattern NAME = Pattern.compile(FIELD);
    private static final Pattern RESOURCE = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern PARAM = Pattern.compile("\\{\\{\\s*params\\.(" + FIELD + ")\\s*}}");
    private static final Pattern RESPONSE = Pattern.compile("\\{\\{\\s*response((?:\\." + FIELD + ")*)\\s*}}");
    private static final Pattern CALLBACK_PROP = Pattern.compile("(?:on|before|after)[A-Z].*");
    private static final Set<String> UNSAFE = Set.of("__proto__", "prototype", "constructor");
    private static final Set<String> ACTION_KEYS = Set.of("label", "effect", "inputs", "method", "formRef", "result");
    private static final Set<String> STRUCTURE_FIELDS = Set.of("state", "params", "methods", "lifecycle");
    private static final Set<String> CALL_KEYS = Set.of("type", "gatewayFileId", "method", "params", "onSuccess");
    private static final Set<String> SET_KEYS = Set.of("type", "key", "value");
    private static final int LIMIT = 16;

    private PageAssistantActions() {}

    static JSONObject project(JSONObject page, JSONObject structure) {
        if (structure != null && structure.containsKey("assistantActions")) throw invalid("dataStructure.assistantActions");
        if (page == null || !page.containsKey("assistantActions")) return null;
        // The runtime spreads dataStructure over pageDefinition. Do not validate one set of
        // declarations or render targets while mounting another from a shadowing field.
        require(!page.containsKey("page") && !page.containsKey("structure")
            && (structure == null || STRUCTURE_FIELDS.containsAll(structure.keySet())), "dataStructure");
        JSONObject actions = object(page.get("assistantActions"), "assistantActions");
        JSONObject config = page.get("config") instanceof JSONObject value ? value : null;
        require(!actions.isEmpty() && actions.size() <= LIMIT && !"mobile".equals(page.get("surface"))
            && (config == null || !"react-page".equals(config.get("type"))), "assistantActions");
        for (String root : new String[]{"body", "dialogs", "templates"})
            require(validRenderTree(page.get(root), null), root);
        checkReactiveEffects(page);
        JSONObject methods = object(part(page, structure, "methods"), "methods");
        Object rawState = part(page, structure, "state");
        JSONObject state = rawState instanceof JSONObject value ? value : new JSONObject();
        Object parameters = PageParameterOptions.project(page.get("paramsSchema"), state);
        JSONObject fields = parameters instanceof JSONObject value ? value : new JSONObject();
        JSONObject projected = new JSONObject();
        for (String id : actions.keySet()) {
            require(identifier(id), "assistantActions");
            JSONObject action = object(actions.get(id), id);
            require(ACTION_KEYS.containsAll(action.keySet()) && "query".equals(action.get("effect")), id);
            require(label(action.get("label")), id + ".label");
            require(action.get("formRef") instanceof String ref && resourceId(ref)
                && countForms(page.get("body"), ref) == 1, id + ".formRef");
            require(identifier(action.get("method")), id + ".method");
            JSONObject method = object(methods.get(action.getString("method")), id + ".method");
            JSONArray inputs = list(action.get("inputs"), id + ".inputs", LIMIT);
            require(inputs.equals(method.getOrDefault("params", new JSONArray()))
                && new HashSet<>(inputs).size() == inputs.size(), id + ".inputs");
            for (Object input : inputs) {
                require(identifier(input), id + ".inputs");
                JSONObject field = object(fields.get(input), id + ".inputs");
                Object kind = field.get("kind");
                require(("string".equals(kind) || "number".equals(kind) || "boolean".equals(kind))
                    && !field.containsKey("enumFromState") && !field.containsKey("typeRef")
                    && !field.containsKey("oneOf") && !field.containsKey("customType"), id + ".inputs");
            }
            JSONArray calls = list(method.get("body"), id + ".method.body", LIMIT);
            require(!calls.isEmpty(), id + ".method.body");
            Set<String> ids = new HashSet<>();
            JSONArray gateways = new JSONArray();
            for (Object value : calls) {
                JSONObject call = object(value, id + ".method.body");
                String apiId = call.get("gatewayFileId") instanceof String text ? text : "";
                require(CALL_KEYS.containsAll(call.keySet()) && "callGateway".equals(call.get("type"))
                    && "GET".equals(call.get("method")) && resourceId(apiId) && ids.add(apiId), id + ".method.body");
                JSONObject bindings = new JSONObject();
                JSONObject params = object(call.getOrDefault("params", new JSONObject()), id + ".params");
                require(params.size() <= LIMIT, id + ".params");
                for (String key : params.keySet()) {
                    Matcher ref = PARAM.matcher(params.get(key) instanceof String text ? text : "");
                    require(identifier(key) && ref.matches() && inputs.contains(ref.group(1)), id + ".params");
                    bindings.put(key, ref.group(1));
                }
                if (call.containsKey("onSuccess")) checkStateWrites(call.get("onSuccess"), state, id);
                gateways.add(JSONObject.of("gatewayFileId", apiId, "bindings", bindings));
            }
            JSONObject entry = JSONObject.of("label", action.get("label"), "effect", "query",
                "inputs", inputs, "gateways", gateways);
            if (action.containsKey("result")) {
                JSONObject result = object(action.get("result"), id + ".result");
                require(Set.of("apiId", "path", "label", "unit").equals(result.keySet()) && ids.contains(result.get("apiId"))
                    && label(result.get("label")) && label(result.get("unit"))
                    && list(result.get("path"), id + ".result.path", 6).stream().allMatch(PageAssistantActions::identifier),
                    id + ".result");
                entry.put("result", result);
            }
            projected.put(id, entry);
        }
        return projected;
    }

    private static void checkReactiveEffects(JSONObject page) {
        if (page.containsKey("watchers"))
            require(page.get("watchers") instanceof JSONArray watchers && watchers.stream().allMatch(
                item -> item instanceof JSONObject watch && Boolean.FALSE.equals(watch.get("enabled"))), "watchers");
        if (page.containsKey("syncToUrl"))
            require(page.get("syncToUrl") instanceof JSONArray sync && sync.isEmpty(), "syncToUrl");
        if (page.containsKey("dataSources")) {
            for (Object value : object(page.get("dataSources"), "dataSources").values()) {
                JSONObject source = object(value, "dataSources");
                require(!Boolean.TRUE.equals(source.get("auto")) && (!source.containsKey("deps")
                    || source.get("deps") instanceof JSONArray deps && deps.isEmpty()), "dataSources");
            }
        }
    }

    private static void checkStateWrites(Object raw, JSONObject state, String id) {
        for (Object item : list(raw, id + ".onSuccess", LIMIT)) {
            JSONObject write = object(item, id + ".onSuccess");
            Matcher response = RESPONSE.matcher(write.get("value") instanceof String text ? text : "");
            require(SET_KEYS.equals(write.keySet()) && "setState".equals(write.get("type"))
                && identifier(write.get("key")) && !write.getString("key").startsWith("__")
                && state.containsKey(write.get("key")) && response.matches(), id + ".onSuccess");
            String[] segments = response.group(1).split("\\.");
            require(segments.length <= 7, id + ".onSuccess");
            for (String name : segments)
                require(!UNSAFE.contains(name), id + ".onSuccess");
        }
    }

    static void checkResultSchema(JSONObject output, JSONArray path, String id) {
        String location = id + ".result.path";
        JSONObject current = object(output, location);
        // DDE returns the business payload after removing the platform's code/data envelope.
        if (current.get("properties") instanceof JSONObject wrapper && wrapper.get("code") instanceof JSONObject
                && wrapper.get("data") instanceof JSONObject data) current = data;
        for (Object key : path) {
            require("object".equals(current.get("type")), location);
            current = object(object(current.get("properties"), location).get(key), location);
        }
        Object type = current.get("type");
        require("number".equals(type) || "integer".equals(type) || "string".equals(type) || "boolean".equals(type),
            location);
    }

    private static Object part(JSONObject page, JSONObject structure, String key) {
        return structure != null && structure.containsKey(key) ? structure.get(key) : page.get(key);
    }

    private static boolean manualHandler(String component, String key, Object chain) {
        return (("Button".equals(component) && "onClick".equals(key)) || ("Form".equals(component) && "onFinish".equals(key)))
            && chain instanceof JSONArray steps && steps.stream().allMatch(step -> step instanceof JSONObject action
                && identifier(action.get("type")));
    }

    // Models have independent lifecycles. Other render callbacks may run at mount or as query state changes.
    private static boolean validRenderTree(Object node, String propsOf) {
        if (node instanceof JSONArray array)
            return array.stream().allMatch(child -> validRenderTree(child, null));
        if (!(node instanceof JSONObject object)) return true;
        String component = propsOf == null && object.get("component") instanceof String name ? name : null;
        if (propsOf != null && ("JSExpression".equals(object.get("type")) || "JSExpression".equals(object.get("__type")))) return false;
        if ("Model".equals(component) || component != null && component.contains("{{")
            || "JSFunction".equals(object.get("type")) || "JSFunction".equals(object.get("__type"))) return false;
        for (String key : object.keySet()) {
            Object child = object.get(key);
            if (component != null && "eventMeta".equals(key)) continue;
            if (component != null && "events".equals(key)) {
                if (!(child instanceof JSONObject events) || !events.entrySet().stream()
                    .allMatch(event -> manualHandler(component, event.getKey(), event.getValue()))) return false;
            } else if (component != null && "props".equals(key)) {
                if (!(child instanceof JSONObject) || !validRenderTree(child, component)) return false;
            } else if (CALLBACK_PROP.matcher(key).matches() || "loadMore".equals(key) || "ref".equals(key)) {
                if (!manualHandler(propsOf, key, child)) return false;
            } else if (!validRenderTree(child, null)) return false;
        }
        return true;
    }

    private static int countForms(Object node, String ref) {
        if (node instanceof JSONArray nodes) return nodes.stream().mapToInt(item -> countForms(item, ref)).sum();
        if (!(node instanceof JSONObject object) || !(object.get("component") instanceof String)) return 0;
        return ("Form".equals(object.get("component")) && ref.equals(object.get("id")) ? 1 : 0)
            + countForms(object.get("children"), ref);
    }

    private static boolean identifier(Object value) {
        return value instanceof String name && NAME.matcher(name).matches() && !UNSAFE.contains(name);
    }

    private static boolean resourceId(String value) {
        return RESOURCE.matcher(value).matches() && !UNSAFE.contains(value);
    }

    private static boolean label(Object value) {
        return value instanceof String text && !text.isBlank() && text.length() <= 160 && !text.contains("{{");
    }

    private static JSONObject object(Object value, String location) {
        if (value instanceof JSONObject object) return object;
        throw invalid(location);
    }

    private static JSONArray list(Object value, String location, int limit) {
        if (value instanceof JSONArray array && array.size() <= limit) return array;
        throw invalid(location);
    }

    private static void require(boolean condition, String location) {
        if (!condition) throw invalid(location);
    }

    static ObjectException invalid(String location) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.page.assistant_action_invalid", location));
    }
}
