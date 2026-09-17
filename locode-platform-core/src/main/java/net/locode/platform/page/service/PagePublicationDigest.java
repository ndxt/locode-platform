package net.locode.platform.page.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import org.apache.commons.lang3.StringUtils;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** 草稿和正式定义共用的内容摘要；系统时间及操作人不属于发布内容。 */
public final class PagePublicationDigest {
    private PagePublicationDigest() {}

    public static String digest(Object page) {
        JSONObject source = (JSONObject) JSON.toJSON(page);
        Map<String, Object> content = new TreeMap<>();
        for (String field : List.of("pageName", "moduleId", "applicationId",
                "modelComment", "pageTag", "sourceId")) {
            content.put(field, source.get(field));
        }
        for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
            content.put(field, parseObject(source.getString(field)));
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(JSON.toJSONString(canonical(content)).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    public static JSONObject parseObject(String value) {
        if (StringUtils.isBlank(value)) return null;
        try {
            Object parsed = JSON.parse(value);
            if (parsed instanceof JSONObject object) return object;
        } catch (RuntimeException ignored) {
            // Return a domain error rather than silently publishing malformed JSON.
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.page.publication_invalid_json"));
    }

    public static void validate(PageDraft page) {
        JSONObject desktop = parseObject(page.getPageDefinition());
        JSONObject mobile = parseObject(page.getAppPageDefinition());
        parseObject(page.getDataStructure());
        if ((desktop == null || desktop.isEmpty()) && (mobile == null || mobile.isEmpty())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.page.publication_empty_definition"));
        }
        for (JSONObject definition : new JSONObject[]{desktop, mobile}) {
            if (definition == null) continue;
            JSONObject config = definition.getJSONObject("config");
            if (config != null && "react-page".equals(config.getString("type"))
                    && StringUtils.isBlank(config.getString("source"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.page.publication_missing_source"));
            }
        }
    }

    public static boolean hasDefinition(PageDefine page) {
        if (page == null || Boolean.TRUE.equals(page.isDeleted())) return false;
        try {
            JSONObject desktop = parseObject(page.getPageDefinition());
            JSONObject mobile = parseObject(page.getAppPageDefinition());
            parseObject(page.getDataStructure());
            return (desktop != null && !desktop.isEmpty()) || (mobile != null && !mobile.isEmpty());
        } catch (ObjectException malformedDefinition) {
            return false;
        }
    }

    public static String fileType(PageDraft page) {
        JSONObject definition = parseObject(page.getPageDefinition());
        if (definition == null) definition = parseObject(page.getAppPageDefinition());
        if (definition != null) {
            JSONObject config = definition.getJSONObject("config");
            if (config != null && "react-page".equals(config.getString("type"))) return "react-page";
            if ("mobile".equals(definition.getString("surface"))) return "mobile";
        }
        return StringUtils.isBlank(page.getPageDefinition()) ? "mobile" : "page";
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(String.valueOf(key), canonical(item)));
            return sorted;
        }
        if (value instanceof List<?> list) {
            List<Object> items = new ArrayList<>();
            list.forEach(item -> items.add(canonical(item)));
            return items;
        }
        if (value instanceof Number number) return new BigDecimal(number.toString()).stripTrailingZeros();
        return value;
    }
}
