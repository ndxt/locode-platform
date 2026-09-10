package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * DDE API 契约适配器（ONT-M2-002/M2-103）：将 extProps 扁平结构归一化为
 * 参数、请求体和响应契约，只读取事实，不推断动作语义。
 */
@Component
public class DdeActionContractMapper {

    private static final Set<String> SCALAR_TYPES = Set.of(
            "string", "text", "date", "datetime", "enum", "money", "objectKey");

    public JSONObject toContract(OptApiInfo api) {
        if (api == null) {
            return null;
        }
        JSONObject contract = new JSONObject();
        contract.put("optApiId", api.getOptApiId());
        contract.put("optName", api.getOptName());
        contract.put("optStatus", api.getOptStatus());
        contract.put("publishTime", api.getPublishTime());

        JSONArray parameters = new JSONArray();
        JSONObject extProps = api.getExtProps();
        JSONArray rawParameters = extProps == null ? null : extProps.getJSONArray("params");
        if (rawParameters != null) {
            for (Object item : rawParameters) {
                if (!(item instanceof JSONObject parameter)) {
                    continue;
                }
                if (StringUtils.isNotBlank(parameter.getString("paramName"))) {
                    parameters.add(normalizeParameter(parameter, "query"));
                } else {
                    // Published legacy APIs also store params as [{name: {type, required, ...}}].
                    for (String name : parameter.keySet()) {
                        if (!(parameter.get(name) instanceof JSONObject spec)) { continue; }
                        JSONObject named = JSONObject.parseObject(spec.toJSONString());
                        named.put("paramName", name);
                        parameters.add(normalizeParameter(named, "query"));
                    }
                }
            }
        }

        JSONObject requestBody = extProps == null ? null : extProps.getJSONObject("requestBody");
        if (requestBody != null) {
            JSONObject schema = requestBody.getJSONObject("schema");
            appendBodyParameters(parameters, schema);
        }
        contract.put("parameters", parameters);

        JSONArray responses = new JSONArray();
        JSONArray rawResponses = extProps == null ? null : extProps.getJSONArray("responses");
        if (rawResponses != null) {
            for (Object item : rawResponses) {
                if (!(item instanceof JSONObject response)) {
                    continue;
                }
                JSONObject normalized = new JSONObject();
                normalized.put("statusCode", response.getString("statusCode"));
                normalized.put("description", response.getString("description"));
                normalized.put("contentType", response.getString("contentType"));
                normalized.put("schema", response.getJSONObject("schema"));
                responses.add(normalized);
            }
        }
        contract.put("responses", responses);
        return contract;
    }

    public static boolean isTypeCompatible(String actionType, String apiType) {
        if (StringUtils.isAnyBlank(actionType, apiType)) {
            return true;
        }
        String normalizedApiType = apiType.toLowerCase(Locale.ROOT);
        if ("number".equals(normalizedApiType)) {
            return Set.of("integer", "number", "money").contains(actionType);
        }
        if ("integer".equals(normalizedApiType)) {
            return "integer".equals(actionType);
        }
        if ("boolean".equals(normalizedApiType)) {
            return "boolean".equals(actionType);
        }
        if ("array".equals(normalizedApiType) || "object".equals(normalizedApiType)) {
            return "json".equals(actionType);
        }
        if ("string".equals(normalizedApiType)) {
            return SCALAR_TYPES.contains(actionType) || "json".equals(actionType);
        }
        return true;
    }

    private JSONObject normalizeParameter(JSONObject parameter, String defaultIn) {
        String name = parameter.getString("paramName");
        if (StringUtils.isBlank(name)) {
            return null;
        }
        return new JSONObject()
                .fluentPut("id", name)
                .fluentPut("in", StringUtils.defaultIfBlank(parameter.getString("paramIn"), defaultIn))
                .fluentPut("required", parameter.getBooleanValue("required", false))
                .fluentPut("type", StringUtils.defaultIfBlank(parameter.getString("type"), "string"))
                .fluentPut("format", parameter.getString("format"))
                .fluentPut("defaultValue", parameter.get("defaultValue"))
                .fluentPut("enum", parameter.getJSONArray("enum"));
    }

    private void appendBodyParameters(JSONArray parameters, JSONObject schema) {
        JSONObject properties = schema == null ? null : schema.getJSONObject("properties");
        if (properties == null) {
            return;
        }
        Set<String> required = new HashSet<>();
        JSONArray requiredArray = schema.getJSONArray("required");
        if (requiredArray != null) {
            for (Object value : requiredArray) {
                if (value != null) {
                    required.add(String.valueOf(value));
                }
            }
        }
        for (String name : properties.keySet()) {
            JSONObject property = properties.getJSONObject(name);
            if (property == null) {
                continue;
            }
            parameters.add(new JSONObject()
                    .fluentPut("id", name)
                    .fluentPut("in", "body")
                    .fluentPut("required", required.contains(name))
                    .fluentPut("type", StringUtils.defaultIfBlank(property.getString("type"), "string"))
                    .fluentPut("format", property.getString("format"))
                    .fluentPut("defaultValue", property.get("default"))
                    .fluentPut("enum", property.getJSONArray("enum")));
        }
    }
}
