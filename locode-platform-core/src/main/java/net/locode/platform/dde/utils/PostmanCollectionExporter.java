package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.vo.ApiDocView;
import org.apache.commons.lang3.StringUtils;

import java.util.LinkedHashMap;

/**
 * 把 ApiDocView 导出为 Postman Collection v2.1（单接口）。
 * <p>
 * 见 document/dde/Description/doc-mcp/01-extprops-spec.md §12。必选特性，接口展示页"导出 Postman"按钮用。
 * <p>
 * url 展示路径：gateway（routeUrl 非空）优先，否则 run（见 02 §3.2）。
 */
public final class PostmanCollectionExporter {

    private static final String SCHEMA =
            "https://schema.getpostman.com/json/collection/v2.1.0/collection.json";

    private PostmanCollectionExporter() {
    }

    /**
     * 单接口 Postman Collection v2.1。
     */
    public static JSONObject buildSingleCollection(ApiDocView view) {
        JSONObject collection = new JSONObject(new LinkedHashMap<>());
        JSONObject info = new JSONObject(new LinkedHashMap<>());
        info.put("_postman_id", view.getOptApiId());
        info.put("name", StringUtils.defaultIfBlank(view.getOptName(), view.getOptApiId()));
        info.put("schema", SCHEMA);
        collection.put("info", info);

        JSONArray item = new JSONArray();
        item.add(buildItem(view));
        collection.put("item", item);
        return collection;
    }

    private static JSONObject buildItem(ApiDocView view) {
        JSONObject item = new JSONObject(new LinkedHashMap<>());
        item.put("name", StringUtils.defaultIfBlank(view.getOptName(), view.getOptApiId()));

        JSONObject request = new JSONObject(new LinkedHashMap<>());
        request.put("method", StringUtils.defaultIfBlank(view.getHttpMethod(), "GET"));
        request.put("url", buildUrl(view));

        JSONArray headers = buildHeaders(view);
        if (!headers.isEmpty()) {
            request.put("header", headers);
        }
        JSONObject body = buildBody(view);
        if (body != null) {
            request.put("body", body);
        }
        item.put("request", request);

        JSONArray responses = buildResponses(view);
        if (!responses.isEmpty()) {
            item.put("response", responses);
        }
        return item;
    }

    private static JSONObject buildUrl(ApiDocView view) {
        // 展示路径：gateway（routeUrl 非空）优先，否则 run
        String raw = StringUtils.defaultIfBlank(view.getGatewayUrl(), view.getRunUrl());
        JSONObject url = new JSONObject(new LinkedHashMap<>());
        url.put("raw", raw);

        JSONArray path = new JSONArray();
        if (StringUtils.isNotBlank(raw)) {
            for (String p : raw.split("/")) {
                if (!p.isEmpty()) {
                    path.add(p);
                }
            }
        }
        url.put("path", path);

        JSONArray query = new JSONArray();
        JSONArray variable = new JSONArray();
        JSONArray params = view.getParameters();
        if (params != null) {
            for (Object item : params) {
                if (!(item instanceof JSONObject p)) {
                    continue;
                }
                String name = p.getString("paramName");
                if (StringUtils.isBlank(name)) {
                    continue;
                }
                String in = StringUtils.defaultIfBlank(p.getString("paramIn"), "query");
                String value = p.getString("defaultValue");
                if ("query".equals(in)) {
                    JSONObject q = new JSONObject(new LinkedHashMap<>());
                    q.put("key", name);
                    q.put("value", StringUtils.defaultString(value));
                    q.put("type", "text");
                    query.add(q);
                } else if ("path".equals(in)) {
                    JSONObject v = new JSONObject(new LinkedHashMap<>());
                    v.put("key", name);
                    v.put("value", StringUtils.defaultString(value));
                    variable.add(v);
                }
            }
        }
        if (!query.isEmpty()) {
            url.put("query", query);
        }
        if (!variable.isEmpty()) {
            url.put("variable", variable);
        }
        return url;
    }

    private static JSONArray buildHeaders(ApiDocView view) {
        JSONArray headers = new JSONArray();
        JSONArray params = view.getParameters();
        if (params == null) {
            return headers;
        }
        for (Object item : params) {
            if (!(item instanceof JSONObject p)) {
                continue;
            }
            if (!"header".equals(p.getString("paramIn"))) {
                continue;
            }
            String name = p.getString("paramName");
            if (StringUtils.isBlank(name)) {
                continue;
            }
            JSONObject h = new JSONObject(new LinkedHashMap<>());
            h.put("key", name);
            h.put("value", StringUtils.defaultString(p.getString("defaultValue")));
            h.put("type", "text");
            headers.add(h);
        }
        return headers;
    }

    private static JSONObject buildBody(ApiDocView view) {
        JSONObject requestBody = view.getRequestBody();
        if (requestBody == null) {
            return null;
        }
        Object example = requestBody.get("example");
        if (example == null) {
            return null;
        }
        JSONObject body = new JSONObject(new LinkedHashMap<>());
        body.put("mode", "raw");
        body.put("raw", example instanceof String ? (String) example : JSON.toJSONString(example));
        JSONObject options = new JSONObject(new LinkedHashMap<>());
        JSONObject rawOpt = new JSONObject(new LinkedHashMap<>());
        rawOpt.put("language", "json");
        options.put("raw", rawOpt);
        body.put("options", options);
        return body;
    }

    private static JSONArray buildResponses(ApiDocView view) {
        JSONArray responses = new JSONArray();
        JSONArray respArr = view.getResponses();
        if (respArr == null) {
            return responses;
        }
        for (Object item : respArr) {
            if (!(item instanceof JSONObject r)) {
                continue;
            }
            JSONObject resp = new JSONObject(new LinkedHashMap<>());
            String code = StringUtils.defaultString(r.getString("statusCode"));
            resp.put("name", code);
            resp.put("code", parseStatusCode(code));
            Object example = r.get("example");
            if (example != null) {
                resp.put("body", example instanceof String ? (String) example : JSON.toJSONString(example));
            }
            responses.add(resp);
        }
        return responses;
    }

    private static int parseStatusCode(String code) {
        if (StringUtils.isBlank(code)) {
            return 200;
        }
        try {
            return Integer.parseInt(code);
        } catch (NumberFormatException e) {
            return 200;
        }
    }
}
