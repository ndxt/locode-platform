package net.locode.platform.page.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PublicationDigest;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import org.apache.commons.lang3.StringUtils;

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
            Object value = source.get(field);
            if (value != null && !(value instanceof JSONObject)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.page.publication_invalid_json"));
            }
            content.put(field, value);
        }
        return PublicationDigest.digest(content);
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
        JSONObject desktop = page.getPageDefinition();
        JSONObject mobile = page.getAppPageDefinition();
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
        JSONObject desktop = page.getPageDefinition();
        JSONObject mobile = page.getAppPageDefinition();
        return (desktop != null && !desktop.isEmpty()) || (mobile != null && !mobile.isEmpty());
    }

    public static String fileType(PageDraft page) {
        JSONObject definition = page.getPageDefinition();
        if (definition == null) definition = page.getAppPageDefinition();
        if (definition != null) {
            JSONObject config = definition.getJSONObject("config");
            if (config != null && "react-page".equals(config.getString("type"))) return "react-page";
            if ("mobile".equals(definition.getString("surface"))) return "mobile";
        }
        return page.getPageDefinition() == null ? "mobile" : "page";
    }

}
