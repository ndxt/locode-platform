package net.locode.platform.framework.common;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.json.JSONOpt;
import lombok.Getter;
import org.apache.commons.lang3.StringUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * HTTP 请求返回数据的承载类。
 * <p>
 * resObj 可以是 JSONObject、JSONArray 或原始字符串(String)：
 * <ul>
 *   <li>json / innerJson：resObj 为 JSON 结构（JSONObject/JSONArray）；</li>
 *   <li>string：resObj 为响应原始字符串（如 HTML / 纯文本），不做 JSON 解析，可供 htmlParse 等组件解析。</li>
 * </ul>
 * isResponseData 为 true 时表示响应为框架标准结构 {code,message,data}（innerJson 自动解包场景）。
 */
@SuppressWarnings({"unused", "unchecked"})
public class HttpRespondData implements ToResponseData {
    /**
     * 返回的详细数据，可能为 JSONObject / JSONArray / String。
     * isResponseData 表示 resJSONObject 中含有 code/message/data，是框架的标准回复。
     */
    private Object resObj;
    @Getter
    private boolean isResponseData;
    private JSONObject resJSONObject;

    private HttpRespondData() {
    }

    public boolean isNull() {
        return resObj == null;
    }

    public boolean isJSON() {
        return resObj instanceof JSONObject || resObj instanceof JSONArray;
    }

    public int getCode() {
        if (isResponseData) {
            Object retCode = resJSONObject.get(ResponseData.RES_CODE_FILED);
            return retCode == null ? 0
                : NumberBaseOpt.castObjectToInteger(retCode, 0);
        }
        return 0;
    }

    public String getMessage() {
        return isResponseData && resJSONObject.containsKey(ResponseData.RES_MSG_FILED) ?
            resJSONObject.getString(ResponseData.RES_MSG_FILED) :
            "OK";
    }

    public Object getData() {
        if (resObj == null) {
            return null;
        }
        return isResponseData ?
            resJSONObject.get(ResponseData.RES_DATA_FILED) :
            resObj;
    }

    public String getDataAsString() {
        if (resObj == null) {
            return null;
        }
        Object obj = isResponseData ?
            resJSONObject.get(ResponseData.RES_DATA_FILED) :
            resObj;
        if (obj instanceof JSONObject || obj instanceof JSONArray) {
            return obj.toString();
        }
        return StringBaseOpt.objectToString(obj);
    }

    public <T> T getDataAsObject(Class<T> clazz) {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return jsonObject.toJavaObject(clazz);
        }
        if (data instanceof Map) {
            JSONObject jsonObject = JSONObject.from(data);
            return jsonObject.toJavaObject(clazz);
        }
        if (clazz.isAssignableFrom(data.getClass())) {
            return (T) data;
        }
        return null;
    }

    public <T> List<T> getDataAsArray(Class<T> clazz) {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONArray jsonArray) {
            return jsonArray.toJavaList(clazz);
        }
        return null;
    }

    public static <T> Map<String, T> convertJSONToMap(JSONObject jsonMap, Class<T> clazz) {
        Map<String, T> ret = new HashMap<>();
        for (String sKey : jsonMap.keySet()) {
            ret.put(sKey, jsonMap.getObject(sKey, clazz));
        }
        return ret;
    }

    public <T> Map<String, T> getDataAsMap(Class<T> clazz) {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return convertJSONToMap(jsonObject, clazz);
        }
        return null;
    }

    public Object getData(String skey) {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return jsonObject.get(skey);
        }
        return null;
    }

    public String getDataAsString(String skey) {
        Object obj = getData(skey);
        if (obj instanceof JSONObject || obj instanceof JSONArray) {
            return obj.toString();
        }
        return StringBaseOpt.objectToString(obj);
    }

    public <T> T getDataAsObject(String sKey, Class<T> clazz) {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return jsonObject.getObject(sKey, clazz);
        }
        if (data instanceof Map) {
            JSONObject jsonObject = JSONObject.from(data);
            return jsonObject.toJavaObject(clazz);
        }
        return null;
    }

    public <T> List<T> getDataAsArray(String sKey, Class<T> clazz) {
        Object data = getData(sKey);
        if (data == null) {
            return null;
        }
        if (data instanceof JSONArray jsonArray) {
            return jsonArray.toJavaList(clazz);
        }
        return null;
    }

    public <T> Map<String, T> getDataAsMap(String sKey, Class<T> clazz) {
        Object data = getData(sKey);
        if (data instanceof JSONObject jsonObject) {
            return convertJSONToMap(jsonObject, clazz);
        }
        return null;
    }

    /**
     * 自适应解包：判断响应是否为框架标准结构 {code,message,data}，是则提取为标准回复。
     */
    public static HttpRespondData valueOf(Object json) {
        if (json == null) {
            return null;
        }
        HttpRespondData respond = dataOf(json);
        if (respond.resObj instanceof JSONObject resJson) {
            boolean hasCode = false, hasMessage = false, hasData = false, hasExt = false;
            for (String sKey : resJson.keySet()) {
                switch (sKey) {
                    case ResponseData.RES_CODE_FILED:
                        hasCode = true;
                        break;
                    case ResponseData.RES_MSG_FILED:
                        hasMessage = true;
                        break;
                    case ResponseData.RES_DATA_FILED:
                        hasData = true;
                        break;
                    default:
                        hasExt = true;
                        break;
                }
            }

            respond.isResponseData = hasCode && hasMessage && !hasExt;
            if (respond.isResponseData) {
                respond.resJSONObject = new JSONObject();
                respond.resJSONObject.put(ResponseData.RES_CODE_FILED, resJson.get(ResponseData.RES_CODE_FILED));
                respond.resJSONObject.put(ResponseData.RES_MSG_FILED, resJson.get(ResponseData.RES_MSG_FILED));
                if (hasData) {
                    respond.resJSONObject.put(ResponseData.RES_DATA_FILED,
                        resJson.get(ResponseData.RES_DATA_FILED));
                }
            }
        }
        return respond;
    }

    /**
     * 原始数据，不解析也不解包（对应 respondType = json）。
     */
    public static HttpRespondData dataOf(Object json) {
        HttpRespondData respond = new HttpRespondData();
        respond.resObj = JSON.toJSON(json);
        respond.isResponseData = false;
        return respond;
    }

    /**
     * 字符串解析为 JSON 并自动解包标准响应（对应 respondType = innerJson）。
     */
    public static HttpRespondData valueOfJson(String jsonStr) {
        if (StringUtils.isBlank(jsonStr)) {
            return null;
        }
        return valueOf(JSONOpt.parseJsonString(jsonStr));
    }

    /**
     * 字符串解析为 JSON，不解包（对应 respondType = json）。
     */
    public static HttpRespondData dataOfJson(String jsonStr) {
        if (StringUtils.isBlank(jsonStr)) {
            return dataOf(null);
        }
        return dataOf(JSONOpt.parseJsonString(jsonStr));
    }

    /**
     * 直接承载响应原始字符串（如 HTML / 纯文本），不做 JSON 解析（对应 respondType = string）。
     * getData() 将返回该原始字符串。
     */
    public static HttpRespondData stringOf(String str) {
        HttpRespondData respond = new HttpRespondData();
        respond.resObj = str;
        respond.isResponseData = false;
        return respond;
    }

    public static HttpRespondData stringOfJson(String jsonStr) {
        if (StringUtils.isBlank(jsonStr)) {
            return null;
        }
        return stringOf(jsonStr);
    }

    public JSONObject getJSONObject() {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return jsonObject;
        }
        return null;
    }

    public JSONArray getJSONArray() {
        Object data = getData();
        if (data == null) {
            return null;
        }
        if (data instanceof JSONArray jsonArray) {
            return jsonArray;
        }
        return null;
    }

    public JSONObject getJSONObject(String sKey) {
        Object data = getData(sKey);
        if (data == null) {
            return null;
        }
        if (data instanceof JSONObject jsonObject) {
            return jsonObject;
        }
        return null;
    }

    public JSONArray getJSONArray(String sKey) {
        Object data = getData(sKey);
        if (data == null) {
            return null;
        }
        if (data instanceof JSONArray jsonArray) {
            return jsonArray;
        }
        return null;
    }

    public Object getOriginalJSON() {
        if (isJSON()) {
            return resObj;
        }
        return null;
    }

    @Override
    public ResponseData toResponseData() {
        return ResponseData.makeErrorMessageWithData(
            this.getData(), this.getCode(), this.getMessage()
        );
    }
}
