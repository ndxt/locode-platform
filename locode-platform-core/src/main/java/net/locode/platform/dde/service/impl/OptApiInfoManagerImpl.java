package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Service("optApiInfoManager")
@Transactional
public class OptApiInfoManagerImpl implements OptApiInfoManager {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private RouteMetadata routeMetadata;

    @Autowired
    private ArtifactModuleResolver artifactModuleResolver;

    @Autowired
    private RolePowerDao rolePowerDao;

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
        apiDraft.setModuleId(artifactModuleResolver.resolveApiModule(apiDraft.getApplicationId(), apiDraft.getModuleId()));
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
        OptApiDraft existing = optApiDraftDao.getObjectById(apiDraft.getOptApiId());
        if (existing == null || !java.util.Objects.equals(existing.getApplicationId(), apiDraft.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "接口不存在或不属于当前应用");
        }
        String moduleId = StringUtils.isBlank(apiDraft.getModuleId()) ? existing.getModuleId() : apiDraft.getModuleId();
        apiDraft.setModuleId(artifactModuleResolver.resolveApiModule(apiDraft.getApplicationId(), moduleId));
        apiDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optApiDraftDao.updateObject(apiDraft);
        return apiDraft;
    }

    @Override
    public void moveToRecycleBin(String optApiId) {
        OptApiInfo apiInfo = optApiInfoDao.getObjectById(optApiId);
        optApiDraftDao.moveToRecycleBin(optApiId);
        optApiInfoDao.moveToRecycleBin(optApiId);
        if(apiInfo != null){
            routeMetadata.rebuildMetadataTree(apiInfo.getApplicationId());
        }
    }

    @Override
    public void recoverFromRecycleBin(String optApiId) {
        optApiDraftDao.recoverFromRecycleBin(optApiId);
        optApiInfoDao.recoverFromRecycleBin(optApiId);
        OptApiInfo apiInfo = optApiInfoDao.getObjectById(optApiId);
        if(apiInfo != null){
            routeMetadata.rebuildMetadataTree(apiInfo.getApplicationId());
        }
    }

    @Override
    public void deleteFromRecycleBin(String applicationId, List<String> optApiIds) {
        Map<String, Object> idMap = CollectionsOpt.createHashMap(
                "applicationId", applicationId, "deleted", "T", "optApiId_in", optApiIds);
        // 仅清理真正属于本应用且处于回收站的目标，不能按请求 ID 清理其他应用授权。
        List<OptApiDraft> deletedDrafts = optApiDraftDao.listObjectsByProperties(idMap);
        List<OptApiInfo> deletedApis = optApiInfoDao.listObjectsByProperties(idMap);
        java.util.Set<String> removedIds = new java.util.HashSet<>();
        if (deletedDrafts != null) deletedDrafts.forEach(api -> removedIds.add(api.getOptApiId()));
        if (deletedApis != null) deletedApis.forEach(api -> removedIds.add(api.getOptApiId()));
        optApiInfoDao.deleteObjectsByProperties(idMap);
        optApiDraftDao.deleteObjectsByProperties(idMap);
        removedIds.forEach(id -> {
            if (optApiDraftDao.getObjectById(id) == null && optApiInfoDao.getObjectById(id) == null) {
                rolePowerDao.deleteTargetPower(RolePower.POWER_TYPE_API, id);
            }
            SecurityMetadata.evictRolePowerCache(id);
        });
        if(StringUtils.isNotBlank(applicationId)) {
            routeMetadata.rebuildMetadataTree(applicationId);
        }
    }

    @Override
    public OptApiInfo publishOptApiDraft(String optApiId, String optUser) {
        OptApiDraft apiDraft = optApiDraftDao.getObjectById(optApiId);
        if (apiDraft == null) {
            return null;
        }
        if (Boolean.TRUE.equals(apiDraft.isDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "接口已在回收站，请先恢复再发布");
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
        apiInfo.copyFrom(apiDraft);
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
        apiDraft.setPublishTime(now);
        optApiDraftDao.updateObject(new String[]{"publishTime"}, apiDraft);
        // 刷新路由树缓存，使新发布的 API 路由立即生效（不再等 15 分钟 TTL）
        routeMetadata.rebuildMetadataTree(apiInfo.getApplicationId());
        return apiInfo;
    }

    @Override
    public List<OptApiDraft> listOptApiDraftsByModule(String moduleId) {
        return optApiDraftDao.listApisByModuleId(moduleId);
    }

    @Override
    public List<OptApiDraft> listOptApiDrafts(Map<String, Object> filterMap, PageDesc pageDesc) {
        return optApiDraftDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public JSONArray listPermissionInventory(String applicationId) {
        return optApiDraftDao.listPermissionInventory(applicationId);
    }

    @Override
    public JSONArray listTopUntOptApiTrees(String topUnit) {
        JSONArray jsonArray = DatabaseOptUtils.listObjectsBySqlAsJson(
                optApiInfoDao,
                "select APPLICATION_ID, APP_NAME from F_APPLICATION_INFO where APP_STATUS = 'T' and TOP_UNIT = ?",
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
