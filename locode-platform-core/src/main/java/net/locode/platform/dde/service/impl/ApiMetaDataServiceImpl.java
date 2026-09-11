package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiMetaDataService;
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

import java.util.*;
import java.util.stream.Collectors;

/**
 * IM 智能助手——用户权限内业务 API 查询 DAO
 * <p>
 * 一次性关联查询：用户角色 → F_ROLE_POWER → F_OPT_API_INFO，
 * 直接拿到"用户有权限 + 已发布 + 匹配过滤条件"的 API 列表。
 * 不拼接 canAccessApplications / currentUserOptPowers 两个端点。
 * <p>
 * 返回 JSONArray（每项含 optApiId/optName/optDesc/routeUrl/taskType/apiTag/
 * applicationId/moduleId/extProps），由 McpToolBuilder 转换为 MCP Tool。
 */
@Slf4j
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

    /**
     * 查询当前用户权限内、匹配过滤条件的 API 列表
     */
    public JSONArray listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, String cursor) {
        if (StringUtils.isAnyBlank(topUnit, userCode)) {
            return new JSONArray();
        }
        List<String> roleCodes = SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode);
        if (roleCodes == null || roleCodes.isEmpty()) {
            return new JSONArray();
        }
        StringBuilder sql = new StringBuilder(
            "select distinct api.OPT_API_ID, api.OPT_NAME, api.OPT_DESC, api.route_url, " +
            "api.task_type, api.api_tag, api.APPLICATION_ID, api.MODULE_ID, api.EXT_PROPS " +
            "from F_ROLE_POWER rp " +
            "inner join F_OPT_API_INFO api on rp.OPT_API_ID = api.OPT_API_ID " +
            "where rp.POWER_TYPE = 'A' and rp.ROLE_CODE in (:roleCodes) and api.TOP_UNIT = :topUnit " +
            "and api.is_deleted = 'F' and api.opt_status = 'N' and api.publish_time is not null ");
        Map<String, Object> params = CollectionsOpt.createHashMap("roleCodes", roleCodes, "topUnit", topUnit);

        if (StringUtils.isNotBlank(applicationId)) {
            sql.append("and api.APPLICATION_ID = :applicationId ");
            params.put("applicationId", applicationId);
        }
        if (StringUtils.isNotBlank(moduleId)) {
            sql.append("and api.MODULE_ID = :moduleId ");
            params.put("moduleId", moduleId);
        }
        if (StringUtils.isNotBlank(apiTag)) {
            sql.append("and api.api_tag = :apiTag ");
            params.put("apiTag", apiTag);
        }
        if (StringUtils.isNotBlank(taskType)) {
            sql.append("and api.task_type = :taskType ");
            params.put("taskType", taskType);
        }
        if (StringUtils.isNotBlank(keyword)) {
            sql.append("and (api.OPT_NAME like :kw or api.OPT_DESC like :kw) ");
            params.put("kw", "%" + keyword + "%");
        }
        if (StringUtils.isNotBlank(cursor)) {
            sql.append("and api.OPT_API_ID > :cursor ");
            params.put("cursor", cursor);
        }
        sql.append("order by api.OPT_API_ID ");

        try {
            JSONArray rows = DatabaseOptUtils.listObjectsByNamedSqlAsJson(optApiInfoDao,
                sql.toString(), params);
            return rows == null ? new JSONArray() : rows;
        } catch (Exception e) {
            logger.warn("listUserApis 查询失败: {}", e.getMessage());
            return new JSONArray();
        }
    }

    /**
     * 按 optApiId 查询单个 API 的完整信息（用于 detail=full）
     */
    public JSONObject getApiById(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            return null;
        }
        String sql = "select api.OPT_API_ID, api.OPT_NAME, api.OPT_DESC, api.route_url, " +
            "api.task_type, api.api_tag, api.APPLICATION_ID, api.MODULE_ID, api.EXT_PROPS, " +
            "app.APP_NAME as applicationName, m.MODULE_NAME as moduleName " +
            "from F_OPT_API_INFO api " +
            "left join F_APPLICATION_INFO app on api.APPLICATION_ID = app.APPLICATION_ID " +
            "left join F_MODULE_INFO m on api.MODULE_ID = m.MODULE_ID " +
            "where api.OPT_API_ID = ? and api.is_deleted = 'F' ";
        try {
            return DatabaseOptUtils.getObjectBySqlAsJson(optApiInfoDao,
                sql, new Object[] {optApiId});
        } catch (Exception e) {
            logger.warn("getApiById 查询失败: optApiId={}", optApiId);
            return null;
        }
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
        Set<String> appIds = SecurityMetadata.getUserAppsByTopUnit(topUnit, userCode);
        JSONArray apps = new JSONArray();
        if (appIds == null || appIds.isEmpty()) {
            return apps;
        }
        for (String appId : appIds) {
            ApplicationInfo app = applicationInfoDao.getObjectById(appId);
            JSONObject a = new JSONObject(new LinkedHashMap<>());
            a.put("applicationId", appId);
            a.put("applicationName", app != null && StringUtils.isNotBlank(app.getAppName())
                    ? app.getAppName() : appId);
            a.put("apiCount", countUserApisInApp(userCode, appId));
            apps.add(a);
        }
        return apps;
    }

    private int countUserApisInApp(String userCode, String applicationId) {
        String sqlSen = "select count(distinct a.OPT_API_ID) as api_count " +
                "  from f_opt_api_info a join f_role_power b on a.OPT_API_ID = b.OPT_API_ID " +
                "  join f_user_role c on b.ROLE_CODE  = c.ROLE_CODE  " +
                "  where b.POWER_TYPE = 'A' and a.is_deleted ='F' and a.APPLICATION_ID = ? and c.USER_CODE = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(optApiInfoDao, sqlSen,
                new Object[]{applicationId, userCode}), 0);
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
