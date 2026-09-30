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
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.dto.ApiPublicationStatus;
import net.locode.platform.dde.engine.RouteMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

@Service("optApiInfoManager")
@Transactional
public class OptApiInfoManagerImpl implements OptApiInfoManager {

    private static final int MAX_OPT_DESC_LENGTH = 256;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private RouteMetadata routeMetadata;

    @Autowired
    private OptApiInfoCache optApiInfoCache;

    @Autowired
    private ArtifactModuleResolver artifactModuleResolver;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;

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
        validateOptDesc(apiDraft);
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
        validateOptDesc(apiDraft);
        OptApiDraft existing = optApiDraftDao.getObjectById(apiDraft.getOptApiId());
        if (existing == null || !java.util.Objects.equals(existing.getApplicationId(), apiDraft.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "接口不存在或不属于当前应用");
        }
        apiDraft.setModuleId(artifactModuleResolver.resolveApiModule(
            apiDraft.getApplicationId(), apiDraft.getModuleId(), existing.getModuleId()));
        apiDraft.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optApiDraftDao.updateObject(apiDraft);
        return apiDraft;
    }

    private void validateOptDesc(OptApiDraft apiDraft) {
        String description = apiDraft.getOptDesc();
        // H2 VARCHAR precision counts UTF-16 units, as does the Gateway static validator.
        if (description != null && description.length() > MAX_OPT_DESC_LENGTH) {
            JSONObject details = JSONObject.of("field", "optDesc", "maxLength", MAX_OPT_DESC_LENGTH,
                    "actualLength", description.length(), "lengthUnit", "UTF-16");
            throw new ObjectException(details, ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.api.description_too_long", MAX_OPT_DESC_LENGTH));
        }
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
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public OptApiInfo publishOptApiDraft(String optApiId, String optUser) {
        return publishOptApiDraft(optApiId, optUser, null);
    }

    @Override
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public OptApiInfo publishOptApiDraft(String optApiId, String optUser, String expectedDraftDigest) {
        OptApiDraft apiDraft = optApiDraftDao.getObjectById(optApiId);
        if (apiDraft == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.api.publication_draft_missing"));
        }
        if (Boolean.TRUE.equals(apiDraft.isDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.api.publication_recycled"));
        }

        String applicationId = apiDraft.getApplicationId();
        applicationDocumentManager.lockDocument(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        apiDraft = optApiDraftDao.getObjectById(optApiId);
        if (apiDraft == null || Boolean.TRUE.equals(apiDraft.isDeleted())
                || !Objects.equals(applicationId, apiDraft.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.api.publication_state_changed"));
        }
        validateOptDesc(apiDraft);
        ApiPublicationDigest.validate(apiDraft);
        String digest = ApiPublicationDigest.digest(apiDraft);
        if (expectedDraftDigest != null && !digest.equals(expectedDraftDigest)) {
            throw new ObjectException(409, I18nSupport.getMessage("error.api.publication_draft_changed"));
        }

        // 检查是否已存在发布的API
        OptApiInfo existingInfo = optApiInfoDao.getObjectById(optApiId);
        if (ApiPublicationDigest.hasDefinition(existingInfo)
                && digest.equals(ApiPublicationDigest.digest(existingInfo))) {
            if (!Objects.equals(existingInfo.getTopUnit(), apiDraft.getTopUnit())) {
                existingInfo.setTopUnit(apiDraft.getTopUnit());
                optApiInfoDao.updateObject(new String[]{"topUnit"}, existingInfo);
                refreshPublicationCaches(optApiId, applicationId, false);
            }
            return existingInfo;
        }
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
            // Publish a complete snapshot, including configuration cleared in the draft.
            optApiInfoDao.updateObject(new String[]{"optName", "topUnit", "applicationId", "moduleId",
                    "optDesc", "routeUrl", "optOrder", "dataOptDescJson", "extProps", "schemaProps",
                    "taskType", "taskCron", "asyncRun", "optStatus", "exitWhenError", "bufferFreshPeriod",
                    "bufferFreshPeriodType", "logLevel", "deleted", "requestBodyType", "fallBackLevel",
                    "apiTag", "fakeData", "sourceId", "publishTime", "lastUpdator", "lastUpdateTime"}, apiInfo);
        } else {
            apiInfo.setCreator(optUser);
            apiInfo.setCreateTime(now);
            optApiInfoDao.saveNewObject(apiInfo);
        }
        apiDraft.setPublishTime(now);
        optApiDraftDao.updateObject(new String[]{"publishTime"}, apiDraft);
        refreshPublicationCaches(optApiId, applicationId, true);
        return apiInfo;
    }

    private void refreshPublicationCaches(String optApiId, String applicationId, boolean refreshRoutes) {
        // Metadata repairs keep publishTime; explicit eviction also covers coarse DB timestamps.
        Runnable refresh = () -> {
            optApiInfoCache.evict(optApiId);
            if (refreshRoutes) routeMetadata.rebuildMetadataTree(applicationId);
        };
        // Invalidate only after commit, otherwise concurrent requests can cache the old version again.
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    refresh.run();
                }
            });
        } else {
            refresh.run();
        }
    }

    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<ApiPublicationStatus> listPublicationStatus(String applicationId) {
        Map<String, JSONObject> nodes = new HashMap<>();
        JSONObject workspace = applicationDocumentManager.getDocumentJson(
                applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject tree = workspace == null ? null : workspace.getJSONObject("fileTree");
        if (tree != null && tree.getJSONArray("nodes") != null) {
            for (Object item : tree.getJSONArray("nodes")) {
                if (item instanceof JSONObject node && "api".equals(node.getString("fileType"))) {
                    String remoteId = node.getString("remoteId");
                    nodes.put(StringUtils.isBlank(remoteId) ? node.getString("id") : remoteId, node);
                }
            }
        }
        Map<String, OptApiInfo> definitions = new HashMap<>();
        for (OptApiInfo definition : optApiInfoDao.listApiWithDefByApplicationId(applicationId)) {
            definitions.put(definition.getOptApiId(), definition);
        }
        return optApiDraftDao.listApiWithDefByApplicationId(applicationId).stream()
                .filter(draft -> !Boolean.TRUE.equals(draft.isDeleted()))
                .map(draft -> {
                    OptApiInfo definition = definitions.get(draft.getOptApiId());
                    JSONObject node = nodes.get(draft.getOptApiId());
                    String revision = node == null ? null : node.getString("contentRevision");
                    try {
                        String draftDigest = ApiPublicationDigest.digest(draft);
                        boolean published = ApiPublicationDigest.hasDefinition(definition);
                        String publishedDigest = published ? ApiPublicationDigest.digest(definition) : null;
                        return new ApiPublicationStatus(draft.getOptApiId(), draft.getOptName(),
                                !published ? "unpublished" : draftDigest.equals(publishedDigest) ? "published" : "modified",
                                published, draftDigest, publishedDigest, published ? definition.getPublishTime() : null,
                                revision, null);
                    } catch (RuntimeException exception) {
                        return new ApiPublicationStatus(draft.getOptApiId(), draft.getOptName(), "unknown", false,
                                null, null, null, revision, I18nSupport.getMessage("error.api.publication_status_failed"));
                    }
                }).toList();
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
