package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.service.ApiMetaDataService;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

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

    /**
     * 查询当前用户权限内、匹配过滤条件的 API 列表
     */
    public JSONArray listUserApis(String topUnit, String userCode,
                                  String applicationId, String moduleId,
                                  String apiTag, String taskType,
                                  String keyword, int limit) {
        List<String> roleCodes = SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode);
        if (roleCodes == null || roleCodes.isEmpty()) {
            return new JSONArray();
        }

        StringBuilder sql = new StringBuilder(
            "select distinct api.OPT_API_ID, api.OPT_NAME, api.OPT_DESC, api.route_url, " +
            "api.task_type, api.api_tag, api.APPLICATION_ID, api.MODULE_ID, api.EXT_PROPS " +
            "from F_ROLE_POWER rp " +
            "inner join F_OPT_API_INFO api on rp.OPT_API_ID = api.OPT_API_ID " +
            "where rp.ROLE_CODE in (:roleCodes) " +
            "and api.is_deleted = 'F' and api.opt_status = 'N' ");
        Map<String, Object> params = CollectionsOpt.createHashMap("roleCodes", roleCodes);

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
        sql.append("order by api.OPT_ORDER desc, api.OPT_NAME ");
        if (limit > 0) {
            sql.append("limit :limit");
            params.put("limit", limit);
        }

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
            "api.task_type, api.api_tag, api.APPLICATION_ID, api.MODULE_ID, api.EXT_PROPS " +
            "from F_OPT_API_INFO api " +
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
    public void updateApiDocument(String optApiId, JSONObject requestParams, Object fakeData) {
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    I18nSupport.getMessage("dde.611.opt_api_id_required"));
        }
        String fakeDataStr = normalizeFakeData(fakeData);
        optApiInfoDao.updateApiDocument(optApiId, requestParams, fakeDataStr);
        optApiDraftDao.updateApiDocument(optApiId, requestParams, fakeDataStr);
        // updateApiDocument 改 fakeData/EXT_PROPS 但不更新 publish_time，需主动失效缓存
        optApiInfoCache.evict(optApiId);
    }

    @Override
    public JSONObject getApiDocument(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    I18nSupport.getMessage("dde.611.opt_api_id_required"));
        }
        return optApiInfoDao.getApiDocument(optApiId);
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
