package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.TreeNode;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service("optApiInfoManager")
@Transactional
public class OptApiInfoManagerImpl implements OptApiInfoManager {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private OptDataScopeDao optDataScopeDao;

    @Override
    public OptApiInfo getOptApiInfo(String optApiId) {
        return optApiInfoDao.getObjectById(optApiId);
    }

    @Override
    public Date getApiPublishTime(String optApiId) {
        return optApiInfoDao.getApiPublishTime(optApiId);
    }

    @Override
    public OptApiDraft getOptApiDraft(String optApiId) {
        return optApiDraftDao.getObjectById(optApiId);
    }

    @Override
    public OptApiDraft createOptApiDraft(OptApiDraft apiDraft) {
        if (StringUtils.isBlank(apiDraft.getOptApiId())) {
            apiDraft.setOptApiId(UuidOpt.getUuidAsString22());
        }
        Date now = DatetimeOpt.currentUtilDate();
        apiDraft.setCreateTime(now);
        apiDraft.setLastUpdateTime(now);
        optApiDraftDao.saveNewObject(apiDraft);
        return apiDraft;
    }

    @Override
    public OptApiDraft saveOptApiDraft(OptApiDraft apiDraft) {
        if (StringUtils.isBlank(apiDraft.getOptApiId())) {
            return createOptApiDraft(apiDraft);
        } else {
            return updateOptApiDraft(apiDraft);
        }
    }

    @Override
    public OptApiDraft updateOptApiDraft(OptApiDraft apiDraft) {
        apiDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optApiDraftDao.updateObject(apiDraft);
        return apiDraft;
    }

    @Override
    public void moveToRecycleBin(String optApiId) {
        optApiDraftDao.moveToRecycleBin(optApiId);
        optApiInfoDao.moveToRecycleBin(optApiId);
    }

    @Override
    public void recoverFromRecycleBin(String optApiId) {
        optApiDraftDao.recoverFromRecycleBin(optApiId);
        optApiInfoDao.recoverFromRecycleBin(optApiId);
    }

    @Override
    public void deleteFromRecycleBin(String applicationId, Set<String> optApiIds) {
        for(String optApiId : optApiIds){
            Map<String, Object> idMap = CollectionsOpt.createHashMap(
                    "applicationId", applicationId, "deleted", "T", "optApiId", optApiId);
            optApiInfoDao.deleteObjectsByProperties(idMap);
            optApiDraftDao.deleteObjectsByProperties(idMap);
        }
    }

    @Override
    public OptApiInfo publishOptApiDraft(String optApiId, String optUser) {
        OptApiDraft apiDraft = optApiDraftDao.getObjectById(optApiId);
        if (apiDraft == null) {
            return null;
        }

        // 检查是否已存在发布的API
        OptApiInfo existingInfo = optApiInfoDao.getObjectById(optApiId);
        OptApiInfo apiInfo;

        if (existingInfo != null) {
            // 更新现有的API定义
            apiInfo = existingInfo;
        } else {
            // 创建新的API定义
            apiInfo = new OptApiInfo();
            apiInfo.setOptApiId(optApiId);
        }

        // 从草稿复制内容到正式定义
        apiInfo.setOptName(apiDraft.getOptName());
        apiInfo.setTopUnit(apiDraft.getTopUnit());
        apiInfo.setApplicationId(apiDraft.getApplicationId());
        apiInfo.setModuleId(apiDraft.getModuleId());
        apiInfo.setOptDesc(apiDraft.getOptDesc());
        apiInfo.setRouteUrl(apiDraft.getRouteUrl());
        apiInfo.setOptOrder(apiDraft.getOptOrder());
        apiInfo.setDataOptDescJson(apiDraft.getDataOptDescJson());
        apiInfo.setExtProps(apiDraft.getExtProps());
        apiInfo.setSchemaProps(apiDraft.getSchemaProps());
        apiInfo.setTaskType(apiDraft.getTaskType());
        apiInfo.setTaskCron(apiDraft.getTaskCron());
        apiInfo.setOptStatus(apiDraft.getOptStatus());
        apiInfo.setNeedRollback(apiDraft.getNeedRollback());
        apiInfo.setBufferFreshPeriod(apiDraft.getBufferFreshPeriod());
        apiInfo.setBufferFreshPeriodType(apiDraft.getBufferFreshPeriodType());
        apiInfo.setLogLevel(apiDraft.getLogLevel());
        apiInfo.setDeleted(apiDraft.isDeleted());
        apiInfo.setRequestBodyType(apiDraft.getRequestBodyType());
        apiInfo.setFallBackLevel(apiDraft.getFallBackLevel());
        apiInfo.setApiTag(apiDraft.getApiTag());
        apiInfo.setSourceId(apiDraft.getSourceId());

        Date now = DatetimeOpt.currentUtilDate();
        apiInfo.setPublishTime(now);
        apiInfo.setLastUpdator(optUser);
        apiInfo.setLastUpdateTime(now);

        if (existingInfo != null) {
            optApiInfoDao.updateObject(apiInfo);
        } else {
            apiInfo.setCreator(optUser);
            apiInfo.setCreateTime(now);
            optApiInfoDao.saveNewObject(apiInfo);
        }

        return apiInfo;
    }

    @Override
    public List<OptApiDraft> listOptApiDraftsByModule(String moduleId) {
        return optApiDraftDao.listApisByModuleId(moduleId);
    }

    @Override
    public List<OptApiDraft> listOptApiDrafts(Map<String, Object> filterMap) {
        return optApiDraftDao.listObjectsByProperties(filterMap);
    }

    @Override
    public JSONArray listTopUntOptApiTrees(String topUnit) {
        JSONArray jsonArray = DatabaseOptUtils.listObjectsBySqlAsJson(
                optApiInfoDao,
                "select APPLICATION_ID, APP_NAME from F_APPLICATION_INFO where TOP_UNIT = ?",
                new Object[]{topUnit});
        if (jsonArray == null || jsonArray.isEmpty()) {
            return jsonArray;
        }
        for(Object jsonObject : jsonArray){
            if (jsonObject instanceof JSONObject jo){
                String appId = jo.getString("applicationId");
                JSONArray objects = DatabaseOptUtils.listObjectsBySqlAsJson(
                        optApiInfoDao,
                        "select MODULE_ID, PRE_MODULE_ID, APPLICATION_ID, MODULE_NAME, IS_IN_TOOLBAR, ORDER_IND "+
                        " from F_MODULE_INFO where APPLICATION_ID =?", new Object[]{appId});
                if(objects != null && !objects.isEmpty()){
                    List<JSONObject> moduleList = new ArrayList<>(objects.size()+1);
                    for(Object module : objects){
                        if (module instanceof JSONObject mo){
                            String moduleId = mo.getString("moduleId");
                            mo.put("optApis", DatabaseOptUtils.listObjectsBySqlAsJson(
                                    optApiInfoDao,
                                    "select OPT_API_ID, OPT_NAME, MODULE_ID, OPT_DESC from F_OPT_API_INFO" +
                                            " where MODULE_ID = ?", new Object[]{moduleId}));
                            mo.put("dataScopes", DatabaseOptUtils.listObjectsBySqlAsJson(
                                    optApiInfoDao,
                                    "select OPT_SCOPE_CODE, SCOPE_NAME, MODULE_ID, SCOPE_MEMO from F_OPT_DATA_SCOPE" +
                                            " where MODULE_ID = ?", new Object[]{moduleId}));
                            moduleList.add(mo);
                        }
                    }
                    List<TreeNode<JSONObject>> moduleTree =
                            CollectionsOpt.storedAsTree(moduleList, (p, c) ->
                                    p.getString("moduleId").equals(c.getString("preModuleId")));
                    jo.put("modules", TreeNode.toJSONArray(moduleTree));
                }
            }
        }
        return jsonArray;
    }
}
