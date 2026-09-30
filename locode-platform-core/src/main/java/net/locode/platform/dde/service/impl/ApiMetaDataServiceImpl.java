package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiMetaDataService;
import net.locode.platform.dde.utils.ApiDefinitionDigest;
import net.locode.platform.dde.utils.ApiDocAssembler;
import net.locode.platform.dde.utils.ExtPropsSupport;
import net.locode.platform.dde.utils.PostmanCollectionExporter;
import net.locode.platform.dde.vo.ApiDocView;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * IM 智能助手——用户权限内业务 API 查询 DAO
 * <p>
 * 一次性关联查询：用户角色 → F_ROLE_POWER → F_OPT_API_INFO，
 * 直接拿到"用户有权限 + 已发布 + 匹配过滤条件"的 API 列表。
 * 不拼接 canAccessApplications / currentUserOptPowers 两个端点。
 * <p>
 * 返回有界分页及授权工件，由 McpToolBuilder 转换为 MCP Tool。
 */
@Service
@Transactional
public class ApiMetaDataServiceImpl implements ApiMetaDataService {

    private static final Logger logger = LoggerFactory.getLogger(ApiMetaDataServiceImpl.class);

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private OptApiInfoCache optApiInfoCache;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    public static final int DEFAULT_TOOL_LIMIT = 50;
    public static final int MAX_TOOL_LIMIT = 200;

    private static final String TOOL_COLUMNS = "select api.OPT_API_ID, api.OPT_NAME, api.OPT_DESC, "
        + "api.route_url, api.task_type, api.api_tag, api.TOP_UNIT, api.APPLICATION_ID, "
        + "api.MODULE_ID, api.EXT_PROPS, api.data_opt_desc_json, api.schema_props, "
        + "api.EXIT_WHEN_ERROR, api.BUFFER_FRESH_PERIOD, api.buffer_fresh_period_type, "
        + "api.async_run, api.request_body_type, api.FALL_BACK_LEVEL, api.fake_data ";

    private static final String AUTHORIZED_TOOLS = "from F_OPT_API_INFO api "
        + "where api.TOP_UNIT = :topUnit and api.is_deleted = 'F' "
        + "and api.opt_status = 'N' and api.publish_time is not null "
        + "and exists (select 1 from F_ROLE_POWER rp where rp.OPT_API_ID = api.OPT_API_ID "
        + "and rp.POWER_TYPE = 'A' and rp.ROLE_CODE in (:roleCodes)) ";

    private Map<String, Object> toolScope(String topUnit, String userCode) {
        if (StringUtils.isAnyBlank(topUnit, userCode)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("dde.611.tool_scope_required"));
        }
        SecurityMetadata.assertTenantUser(topUnit, userCode);
        List<String> roleCodes = SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode);
        return CollectionsOpt.createHashMap("topUnit", topUnit,
            "roleCodes", roleCodes == null ? List.of() : roleCodes);
    }

    private void appendToolFilter(StringBuilder sql, Map<String, Object> params, String field, String value) {
        if (StringUtils.isNotBlank(value)) {
            sql.append("and api.").append(field).append(" = :").append(field).append(' ');
            params.put(field, value);
        }
    }

    private JSONArray queryTools(String sql, Map<String, Object> params, PageDesc page) {
        try {
            JSONArray rows = DatabaseOptUtils.listObjectsByNamedSqlAsJson(optApiInfoDao, sql, params, page);
            if (rows != null) for (Object item : rows) {
                JSONObject row = (JSONObject) item;
                if (!row.containsKey("optApiId")) continue;
                row.put("definitionDigest", ApiDefinitionDigest.compute(row));
                for (String field : List.of("dataOptDescJson", "schemaProps", "exitWhenError",
                    "bufferFreshPeriod", "bufferFreshPeriodType", "requestBodyType",
                    "fallBackLevel", "fakeData")) row.remove(field);
            }
            return rows == null ? new JSONArray() : rows;
        } catch (Exception e) {
            logger.error("Business tool catalog query failed", e);
            throw new ObjectException(ResponseData.ERROR_INTERNAL_SERVER_ERROR,
                I18nSupport.getMessage("dde.500.tool_catalog_failed"));
        }
    }

    /**
     * 查询当前用户权限内、匹配过滤条件的 API 列表
     */
    @Override
    public JSONObject listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, String cursor, int limit) {
        Map<String, Object> params = toolScope(topUnit, userCode);
        int boundedLimit = Math.max(1, Math.min(MAX_TOOL_LIMIT, limit));
        JSONObject result = JSONObject.of("apis", new JSONArray(), "totalCount", 0,
            "returnedCount", 0, "limit", boundedLimit);
        if (((List<?>) params.get("roleCodes")).isEmpty()) return result;
        StringBuilder sql = new StringBuilder(AUTHORIZED_TOOLS);
        appendToolFilter(sql, params, "APPLICATION_ID", applicationId);
        appendToolFilter(sql, params, "MODULE_ID", moduleId);
        appendToolFilter(sql, params, "api_tag", apiTag);
        appendToolFilter(sql, params, "task_type", taskType);
        if (StringUtils.isNotBlank(keyword)) {
            sql.append("and (api.OPT_NAME like :kw or api.OPT_DESC like :kw) ");
            params.put("kw", "%" + keyword + "%");
        }
        // Count before the cursor so totalCount has the same meaning on every page.
        JSONArray count = queryTools("select count(*) as match_count " + sql, params, null);
        result.put("totalCount", count.getJSONObject(0).getLongValue("matchCount"));
        if (StringUtils.isNotBlank(cursor)) {
            sql.append("and api.OPT_API_ID > :cursor ");
            params.put("cursor", cursor);
        }
        JSONArray rows = queryTools(TOOL_COLUMNS + sql + "order by api.OPT_API_ID", params,
            new PageDesc(1, boundedLimit + 1));
        if (rows.size() > boundedLimit) {
            rows.remove(rows.size() - 1);
            result.put("nextCursor", rows.getJSONObject(rows.size() - 1).getString("optApiId"));
        }
        result.put("apis", rows);
        result.put("returnedCount", rows.size());
        return result;
    }

    /**
     * 按 optApiId 查询单个 API 的完整信息（用于 detail=full）
     */
    @Override
    public JSONObject getUserApiById(String topUnit, String userCode, String applicationId, String optApiId) {
        Map<String, Object> params = toolScope(topUnit, userCode);
        if (StringUtils.isBlank(optApiId) || ((List<?>) params.get("roleCodes")).isEmpty()) return null;
        StringBuilder sql = new StringBuilder(AUTHORIZED_TOOLS);
        appendToolFilter(sql, params, "APPLICATION_ID", applicationId);
        appendToolFilter(sql, params, "OPT_API_ID", optApiId);
        JSONArray rows = queryTools(TOOL_COLUMNS + sql, params, new PageDesc(1, 1));
        if (rows.isEmpty()) return null;
        JSONObject row = rows.getJSONObject(0);
        ApplicationInfo app = StringUtils.isBlank(row.getString("applicationId")) ? null
            : applicationInfoDao.getObjectById(row.getString("applicationId"));
        ModuleInfo module = StringUtils.isBlank(row.getString("moduleId")) ? null
            : moduleInfoDao.getObjectById(row.getString("moduleId"));
        if (app != null) row.put("applicationName", app.getAppName());
        if (module != null) row.put("moduleName", module.getModuleName());
        return row;
    }

    @Override
    public List<String> updateApiDocument(String optApiId, JSONObject extProps, Object fakeData) {
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    I18nSupport.getMessage("dde.611.opt_api_id_required"));
        }
        // C2 校验需要 routeUrl
        String routeUrl = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(optApiInfoDao,
                "select route_url from F_OPT_API_INFO where OPT_API_ID = ?",
                new Object[]{optApiId}));
        List<String> warnings = ExtPropsSupport.validate(extProps, routeUrl);
        String fakeDataStr = normalizeFakeData(fakeData);
        optApiInfoDao.updateApiDocument(optApiId, extProps, fakeDataStr);
        optApiDraftDao.updateApiDocument(optApiId, extProps, fakeDataStr);
        // updateApiDocument 改 EXT_PROPS/fakeData 但不更新 publish_time，需主动失效缓存
        optApiInfoCache.evict(optApiId);
        return warnings;
    }

    @Override
    public ApiDocView getApiDocument(OptApiInfo apiInfo) {
        ModuleInfo module = StringUtils.isNotBlank(apiInfo.getModuleId())
                ? moduleInfoDao.getObjectById(apiInfo.getModuleId()) : null;
        ApplicationInfo app = StringUtils.isNotBlank(apiInfo.getApplicationId())
                ? applicationInfoDao.getObjectById(apiInfo.getApplicationId()) : null;
        ApiDocView view = ApiDocAssembler.buildApiDoc(apiInfo, module, app);
        view.setWarnings(ExtPropsSupport.validate(apiInfo.getExtProps(), apiInfo.getRouteUrl()));
        return view;
    }

    @Override
    public JSONObject getAppDoc(ApplicationInfo appInfo) {
        List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(appInfo.getApplicationId(), false);
        Map<String, ModuleInfo> moduleMap = modules.stream()
                .collect(Collectors.toMap(ModuleInfo::getModuleId, m -> m, (a, b) -> a));
        List<OptApiInfo> apis = optApiInfoDao.listApiWithDefByApplicationId(appInfo.getApplicationId());
        List<ApiDocView> views = apis.stream()
                .filter(a -> "N".equals(a.getOptStatus()))
                .map(a -> ApiDocAssembler.buildApiDoc(a,
                        a.getModuleId() == null ? null : moduleMap.get(a.getModuleId()), appInfo))
                .collect(Collectors.toList());
        return ApiDocAssembler.buildAppDoc(appInfo, modules, views);
    }

    @Override
    public JSONObject getModuleDoc(ModuleInfo module) {
        ApplicationInfo app = StringUtils.isNotBlank(module.getApplicationId())
                ? applicationInfoDao.getObjectById(module.getApplicationId()) : null;
        if (app == null) {
            return new JSONObject();
        }
        List<OptApiInfo> apis = StringUtils.isNotBlank(module.getModuleId())
                ? optApiInfoDao.listApiWithDefByModuleId(module.getModuleId()) : Collections.emptyList();
        List<ApiDocView> views = apis.stream()
                .filter(a -> "N".equals(a.getOptStatus()))
                .map(a -> ApiDocAssembler.buildApiDoc(a, module, app))
                .collect(Collectors.toList());
        return ApiDocAssembler.buildAppDoc(app, List.of(module), views);
    }

    @Override
    public JSONObject exportPostman(OptApiInfo apiInfo) {
        ApiDocView view = getApiDocument(apiInfo);
        if (view == null) {
            return null;
        }
        return PostmanCollectionExporter.buildSingleCollection(view);
    }

    @Override
    public JSONArray listUserApplications(String topUnit, String userCode) {
        Map<String, Object> params = toolScope(topUnit, userCode);
        if (((List<?>) params.get("roleCodes")).isEmpty()) return new JSONArray();
        JSONArray apps = queryTools("select api.APPLICATION_ID, count(*) as api_count " + AUTHORIZED_TOOLS
            + "group by api.APPLICATION_ID order by api.APPLICATION_ID", params, null);
        for (Object item : apps) {
            JSONObject entry = (JSONObject) item;
            String appId = entry.getString("applicationId");
            ApplicationInfo app = applicationInfoDao.getObjectById(appId);
            entry.put("applicationName", app != null && StringUtils.isNotBlank(app.getAppName()) ? app.getAppName() : appId);
        }
        return apps;
    }

    private String normalizeFakeData(Object fakeData) {
        if (fakeData == null) {
            return null;
        }
        if (fakeData instanceof String fakeDataStr) {
            return fakeDataStr;
        }
        return JSON.toJSONString(fakeData);
    }
}
