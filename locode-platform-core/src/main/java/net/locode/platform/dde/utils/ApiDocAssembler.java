package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dto.ApiDocView;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 组装接口文档展示数据 ApiDocView（见 02-openapi-document-spec.md §4）。
 * <p>
 * 纯函数式工具，无 DB 依赖。Service 负责取数 + 校验，本类只做结构拼装。
 */
public final class ApiDocAssembler {
    private static final String DEFAULT_CONTENT_TYPE = "application/json";

    private ApiDocAssembler() {
    }

    /**
     * 单接口文档。
     */
    public static ApiDocView buildApiDoc(OptApiInfo api, ModuleInfo module, ApplicationInfo app) {
        ApiDocView view = new ApiDocView();
        view.setOptApiId(api.getOptApiId());
        view.setOptName(api.getOptName());
        view.setOptDesc(api.getOptDesc());
        view.setApplicationId(api.getApplicationId());
        view.setModuleId(api.getModuleId());
        view.setTaskType(api.getTaskType());
        view.setHttpMethod(mapTaskTypeToHttp(api.getTaskType()));
        view.setRouteUrl(api.getRouteUrl());
        view.setApiTag(api.getApiTag());
        view.setGatewayUrl(buildGatewayUrl(api.getApplicationId(), api.getRouteUrl()));
        view.setRunUrl("/dde/run/" + api.getOptApiId());
        if (app != null) {
            view.setApplicationName(app.getAppName());
        }
        if (module != null) {
            view.setModuleName(module.getModuleName());
        }
        JSONObject extProps = api.getExtProps();
        if (extProps != null) {
            view.setParameters(ExtPropsSupport.normalizedParams(extProps));
            JSONObject requestBody = extProps.getJSONObject("requestBody");
            if (requestBody != null) {
                requestBody = JSON.parseObject(JSON.toJSONString(requestBody, JSONWriter.Feature.WriteMapNullValue));
                applyDefaultContentType(requestBody);
            }
            view.setRequestBody(requestBody);
            JSONArray responses = extProps.getJSONArray("responses");
            if (responses != null) {
                responses = JSON.parseArray(JSON.toJSONString(responses, JSONWriter.Feature.WriteMapNullValue));
                for (Object item : responses) {
                    if (item instanceof JSONObject response && !isBodylessResponse(response.getString("statusCode"))) {
                        applyDefaultContentType(response);
                    }
                }
            }
            view.setResponses(responses);
        }
        view.setFakeData(parseFakeData(api.getFakeData()));
        return view;
    }

    private static void applyDefaultContentType(JSONObject content) {
        if (StringUtils.isBlank(content.getString("contentType")) &&
                (content.get("schema") != null || content.containsKey("example"))) {
            content.put("contentType", DEFAULT_CONTENT_TYPE);
        }
    }

    private static boolean isBodylessResponse(String statusCode) {
        if (StringUtils.isBlank(statusCode)) return false;
        String normalized = statusCode.trim();
        return "204".equals(normalized) || "205".equals(normalized) || "304".equals(normalized) ||
                (normalized.length() == 3 && normalized.charAt(0) == '1');
    }

    /**
     * 聚合应用文档：
     * <pre>{ application:{...}, modules:[{moduleId,moduleName,moduleDesc,apis:[ApiDocView]}], apiCount }</pre>
     * 接口按 moduleId 归入对应模块；无匹配模块的归入"未分组"。
     */
    public static JSONObject buildAppDoc(ApplicationInfo app, List<ModuleInfo> modules, List<ApiDocView> apis) {
        JSONObject result = new JSONObject(new LinkedHashMap<>());

        JSONObject appObj = new JSONObject(new LinkedHashMap<>());
        appObj.put("applicationId", app.getApplicationId());
        appObj.put("applicationName", app.getAppName());
        appObj.put("applicationDesc", app.getApplicationDesc());
        result.put("application", appObj);

        Map<String, JSONObject> groupMap = new LinkedHashMap<>();
        JSONArray modulesArr = new JSONArray();
        if (modules != null) {
            for (ModuleInfo m : modules) {
                JSONObject group = new JSONObject(new LinkedHashMap<>());
                group.put("moduleId", m.getModuleId());
                group.put("moduleName", m.getModuleName());
                group.put("moduleDesc", m.getModuleDesc());
                group.put("apis", new JSONArray());
                groupMap.put(m.getModuleId(), group);
                modulesArr.add(group);
            }
        }
        // 未分组兜底
        JSONObject ungrouped = new JSONObject(new LinkedHashMap<>());
        ungrouped.put("moduleId", "");
        ungrouped.put("moduleName", "未分组");
        ungrouped.put("apis", new JSONArray());

        if (apis != null) {
            for (ApiDocView api : apis) {
                JSONObject group = api.getModuleId() == null ? null : groupMap.get(api.getModuleId());
                if (group != null) {
                    ((JSONArray) group.get("apis")).add(api);
                } else {
                    ((JSONArray) ungrouped.get("apis")).add(api);
                }
            }
        }
        if (!((JSONArray) ungrouped.get("apis")).isEmpty()) {
            modulesArr.add(ungrouped);
        }
        result.put("modules", modulesArr);
        result.put("apiCount", apis == null ? 0 : apis.size());
        return result;
    }

    /**
     * taskType → HTTP method；T/M/S 等非 HTTP 返回 null。
     */
    public static String mapTaskTypeToHttp(String taskType) {
        if (taskType == null) {
            return null;
        }
        return switch (taskType.toUpperCase()) {
            case "G" -> "GET";
            case "P" -> "POST";
            case "U" -> "PUT";
            case "D" -> "DELETE";
            default -> null;
        };
    }

    /**
     * /dde/gateway/{applicationId}{routeUrl}；应用 ID 编码为单个路径段，保留完整 routeUrl。
     */
    public static String buildGatewayUrl(String applicationId, String routeUrl) {
        if (StringUtils.isBlank(applicationId) || StringUtils.isBlank(routeUrl)) {
            return null;
        }
        String normalized = routeUrl.startsWith("/") ? routeUrl : "/" + routeUrl;
        normalized = normalized.replaceAll("/+", "/");
        if (normalized.length() > 1 && normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return "/dde/gateway/" + URLEncoder.encode(applicationId, StandardCharsets.UTF_8)
                .replace("+", "%20") + normalized;
    }

    /**
     * fakeData：JSON 字符串→对象，否则原样。
     */
    public static Object parseFakeData(String fakeData) {
        if (StringUtils.isBlank(fakeData)) {
            return null;
        }
        String trimmed = fakeData.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            try {
                return JSON.parse(trimmed);
            } catch (Exception e) {
                return fakeData;
            }
        }
        return fakeData;
    }
}
