package net.locode.platform.page.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.service.PageMetaManager;
import net.locode.platform.page.service.PagePublicationDigest;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

/** Runtime discovery is application scoped, independent of menu and API grants. */
@Service("pageMetaManager")
@Transactional(readOnly = true)
public class PageMetaManagerImpl implements PageMetaManager {
    @Autowired
    private PageDefineDao pageDefineDao;
    @Autowired
    private ApplicationManager applicationManager;

    @Override
    public JSONObject listEntries(String applicationId, String keyword, int pageNo, int pageSize) {
        if (pageNo < 1 || pageNo > 10000 || pageSize < 1 || pageSize > 100
                || (keyword != null && keyword.length() > 100)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.page.catalog_parameters"));
        }
        ApplicationInfo app = requireApplication(applicationId);
        String term = StringUtils.trimToEmpty(keyword).toLowerCase(Locale.ROOT);
        PageDesc page = new PageDesc(pageNo, pageSize);
        JSONArray rows = pageDefineDao.listRuntimeEntries(applicationId, term, page);
        JSONArray entries = new JSONArray();
        for (int i = 0; i < rows.size(); i++) {
            JSONObject entry = project(rows.getJSONObject(i), app, false);
            if (entry != null && (term.isEmpty() || matches(entry, term))) entries.add(entry);
        }
        // Pagination is over source rows: an empty projected page can still have a successor.
        boolean hasMore = (long) pageNo * pageSize < page.getTotalRows();
        return JSONObject.of("applicationId", applicationId, "topUnit", app.getTopUnit(),
            "entries", entries, "hasMore", hasMore, "nextPage", hasMore ? pageNo + 1 : null);
    }

    @Override
    public JSONObject getEntry(String applicationId, String pageId) {
        ApplicationInfo app = requireApplication(applicationId);
        JSONObject entry = project(pageDefineDao.getRuntimeEntry(applicationId, pageId), app, true);
        if (entry == null) throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
            I18nSupport.getMessage("error.page.catalog_unavailable"));
        return entry;
    }

    private ApplicationInfo requireApplication(String applicationId) {
        ApplicationInfo app = StringUtils.isBlank(applicationId) ? null
            : applicationManager.getApplicationInfoById(applicationId);
        if (app == null || "F".equals(app.getAppStatus()) || StringUtils.isBlank(app.getTopUnit()))
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.page.catalog_unavailable"));
        return app;
    }

    private JSONObject project(JSONObject row, ApplicationInfo app, boolean detail) {
        if (row == null || !app.getApplicationId().equals(row.getString("applicationId"))
                || (StringUtils.isNotBlank(row.getString("topUnit"))
                    && !app.getTopUnit().equals(row.getString("topUnit")))) return null;
        try {
            JSONObject pc = PagePublicationDigest.parseObject(row.getString("pageDefinition"));
            JSONObject mobile = PagePublicationDigest.parseObject(row.getString("appPageDefinition"));
            JSONObject structure = PagePublicationDigest.parseObject(row.getString("dataStructure"));
            JSONObject content = new JSONObject(row);
            content.put("pageDefinition", pc);
            content.put("appPageDefinition", mobile);
            content.put("dataStructure", structure);
            JSONObject definition = pc == null || pc.isEmpty() ? mobile : pc;
            if (definition == null || definition.isEmpty()) return null;
            JSONObject result = JSONObject.of("pageId", row.getString("pageId"),
                "applicationId", app.getApplicationId(), "topUnit", app.getTopUnit(),
                "title", StringUtils.defaultIfBlank(row.getString("pageName"), row.getString("pageId")),
                "description", StringUtils.left(StringUtils.defaultIfBlank(definition.getString("description"),
                    row.getString("modelComment")), 2000),
                "definitionDigest", PagePublicationDigest.digest(content));
            JSONArray aliases = new JSONArray();
            if (definition.get("aliases") instanceof JSONArray names) {
                for (Object name : names) {
                    if (name instanceof String text && StringUtils.isNotBlank(text) && aliases.size() < 20)
                        aliases.add(StringUtils.left(text, 100));
                }
            }
            result.put("aliases", aliases);
            if (detail) {
                // DATA_STRUCTURE owns defaults; PAGE_DEFINITION owns the native type contract.
                Object defaults = structure != null && structure.containsKey("params")
                    ? structure.get("params") : definition.get("params");
                result.put("params", defaults instanceof JSONObject ? defaults : new JSONObject());
                Object state = structure != null && structure.containsKey("state")
                    ? structure.get("state") : definition.get("state");
                result.put("paramsSchema", PageParameterOptions.project(definition.get("paramsSchema"), state));
                if (definition == pc && definition.containsKey("assistantActions")) {
                    try {
                        result.put("assistantActions", PageAssistantActions.project(definition, structure));
                    } catch (ObjectException invalidAction) {
                        // A malformed imported action must never hide an otherwise navigable published page.
                    }
                }
            }
            return result;
        } catch (ObjectException malformed) {
            return null;
        }
    }

    private boolean matches(JSONObject entry, String term) {
        return (entry.getString("title") + " " + StringUtils.defaultString(entry.getString("description"))
            + " " + entry.getJSONArray("aliases").toJSONString()).toLowerCase(Locale.ROOT).contains(term);
    }
}
