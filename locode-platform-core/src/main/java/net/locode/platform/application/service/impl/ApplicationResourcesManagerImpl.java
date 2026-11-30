package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.impl.BuiltInH2DatabaseLocator;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Slf4j
@Service
@Transactional
public class ApplicationResourcesManagerImpl implements ApplicationResourcesManager {

    /** tableDesign 文档内容的 type 标识，与前端 database-er 画布写入格式一致 */
    private static final String TABLE_DESIGN_CONTENT_TYPE = "database-er-module-table-design";
    private static final String DEFAULT_TABLE_DESIGN_GROUP_ID = "default";

    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private ApplicationDocumentDao applicationDocumentDao;

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private BuiltInH2DatabaseLocator builtInH2DatabaseLocator;

    @Override
    public void assertDataServicePower(String serviceId, String userCode) {
        if (StringUtils.isBlank(serviceId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.resource_code_required"));
        }
        DataService dataService = dataServiceDao.getDataServiceById(serviceId);
        if (dataService == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.resource_not_found"));
        }
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(dataService.getTopUnit(), userCode, dataService.getTopUnit());
        if(Strings.CS.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            return ;
        }
        List<String> resourceApps = applicationResourcesDao.listResourceApps(serviceId);
        if(resourceApps !=null && !resourceApps.isEmpty()){
            for(String appId : resourceApps) {
                if (SecurityMetadata.isApplicationDeveloper(dataService.getTopUnit(),appId, userCode)){
                    return ;
                }
            }
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.not_admin_or_developer", dataService.getTopUnit()));
    }


    @Override
    public void configureApplicationResources(ApplicationResources applicationResources, String expectedGeneration, UserInfo currentUser) {
        if (applicationResources == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_write.target"));
        }
        projectWriteGateManager.executeResourceConfiguration(applicationResources.getApplicationId(), expectedGeneration, currentUser, () -> {
            configureLockedResources(applicationResources, currentUser, false);
            return null;
        });
    }

    @Override
    public void ensureBuiltInH2Resources(String applicationId, String expectedGeneration, UserInfo currentUser) {
        projectWriteGateManager.executeResourceConfiguration(applicationId, expectedGeneration, currentUser, () -> {
            ApplicationResources resources = new ApplicationResources();
            resources.setApplicationId(applicationId);
            resources.setResourceId(applicationId + "_H2");
            resources.setResourceType(ApplicationResources.RES_TYPE_DATA_SERVICE);
            resources.setAssociationType("W");
            configureLockedResources(resources, currentUser, true);
            return null;
        });
    }

    private void configureLockedResources(ApplicationResources applicationResources, UserInfo currentUser, boolean ensureBuiltInH2) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationResources.getApplicationId());
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertResourceAdmin(existingApp.getTopUnit(), currentUser.getUserCode());
        DataService database = lockDatabaseResource(applicationResources.getResourceId(), applicationResources.getResourceType(), true);
        if (ensureBuiltInH2) {
            String expectedUrl = builtInH2DatabaseLocator.buildDatabaseUrl(existingApp.getApplicationId());
            if (database == null || !DataService.TYPE_DATABASE.equals(database.getServiceType())
                    || !StringUtils.equals(database.getServiceId(), applicationResources.getResourceId())
                    || !StringUtils.equals(database.getTopUnit(), existingApp.getTopUnit())
                    || StringUtils.isBlank(expectedUrl) || !expectedUrl.equals(database.getServiceUrl())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.h2_resource_identity_mismatch"));
            }
            if (applicationResourcesDao.isResourceExist(existingApp.getApplicationId(), database.getServiceId())) {
                ensureApplicationTableDesignDocument(applicationResources, currentUser);
                return;
            }
        }
        applicationResources.setTopUnit(existingApp.getTopUnit());
        applicationResources.setAllotTime(DatetimeOpt.currentUtilDate());
        applicationResources.setAllotUser(currentUser.getUserCode());
        // 应用首个绑定的数据库资源自动置为默认库
        if (ApplicationResources.RES_TYPE_DATA_SERVICE.equals(applicationResources.getResourceType())
                && !hasDefaultDatabaseResource(applicationResources.getApplicationId())) {
            applicationResources.setAsDefault(BooleanBaseOpt.ONE_CHAR_TRUE);
        }
        applicationResourcesDao.saveNewObject(applicationResources);
        projectWriteGateManager.markChanged(applicationResources.getApplicationId());
        // 绑定数据库资源时确保应用级 tableDesign 文档存在（不再创建资源模块）
        if (ApplicationResources.RES_TYPE_DATA_SERVICE.equals(applicationResources.getResourceType())) {
            ensureApplicationTableDesignDocument(applicationResources, currentUser);
        }
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getResourceConfigurationState(String applicationId, UserInfo currentUser) {
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertResourceAdmin(application.getTopUnit(), currentUser.getUserCode());
        JSONObject result = projectWriteGateManager.projectState(applicationId);
        result.put("applicationId", applicationId);
        return result;
    }

    @Override
    public List<ApplicationResources> listApplicationResources(String applicationId, String resourceType, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("applicationId", applicationId,
                "resourceType", resourceType);
        return applicationResourcesDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public void deleteApplicationResource(String applicationId, String resourceId, String expectedGeneration, UserInfo currentUser){
        projectWriteGateManager.execute(applicationId, expectedGeneration, currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            deleteLockedResource(applicationId, resourceId, currentUser);
            return null;
        });
    }

    private void deleteLockedResource(String applicationId, String resourceId, UserInfo currentUser) {
        List<ApplicationResources> existing = applicationResourcesDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("applicationId", applicationId, "resourceId", resourceId));
        ApplicationResources resources = (existing == null || existing.isEmpty()) ? null : existing.get(0);
        if (resources != null) lockDatabaseResource(resources.getResourceId(), resources.getResourceType(), false);
        applicationResourcesDao.deleteObjectById(
                CollectionsOpt.createHashMap("applicationId", applicationId, "resourceId", resourceId));
        if (resources != null) projectWriteGateManager.markChanged(applicationId);
        if (resources != null
                && ApplicationResources.RES_TYPE_DATA_SERVICE.equals(resources.getResourceType())) {
            deleteApplicationTableDesignDocument(applicationId, resourceId, currentUser);
        }
    }

    private DataService lockDatabaseResource(String resourceId, String resourceType, boolean required) {
        if (ApplicationResources.RES_TYPE_DATA_SERVICE.equals(resourceType)) {
            List<DataService> rows = dataServiceDao.listObjectsBySql(
                    "select * from F_DATA_SERVICE where SERVICE_ID=? for update", new Object[]{resourceId});
            if (required && rows.size() != 1) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.resource_not_found"));
            return rows.isEmpty() ? null : rows.get(0);
        }
        return null;
    }

    @Override
    public Map<String, Object> getApplicationStatistics(String applicationId) {
        return applicationInfoDao.statApplicationInfo(applicationId);
    }

    /**
     * 应用当前是否已有默认库（asDefault='T' 的数据库资源）
     */
    private boolean hasDefaultDatabaseResource(String applicationId) {
        List<ApplicationResources> resources = applicationResourcesDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("applicationId", applicationId,
                        "resourceType", ApplicationResources.RES_TYPE_DATA_SERVICE));
        if (resources == null) {
            return false;
        }
        return resources.stream()
                .anyMatch(r -> BooleanBaseOpt.ONE_CHAR_TRUE.equalsIgnoreCase(r.getAsDefault()));
    }

    /**
     * 绑定数据库资源时确保应用级 tableDesign 文档存在：
     * 文档归属应用，MODULE_ID 为空，DOC_NAME 为数据库名，
     * docContent.resourceId 是资源与文档的权威关联字段，已存在则幂等跳过。
     * 仅对数据库类型（serviceType='D'）的 DataService 资源建文档。
     */
    private void ensureApplicationTableDesignDocument(ApplicationResources resources, UserInfo currentUser) {
        String applicationId = resources.getApplicationId();
        String resourceId = resources.getResourceId();
        DataService dataService = dataServiceDao.getDataServiceById(resourceId);
        if (dataService == null || !DataService.TYPE_DATABASE.equals(dataService.getServiceType())) {
            return;
        }
        List<ApplicationDocument> documents = applicationDocumentDao.listDocumentsWithContent(
                applicationId, ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        if (documents != null) {
            for (ApplicationDocument document : documents) {
                if (documentContainsResource(document.getDocContent(), resourceId)) {
                    if (Boolean.TRUE.equals(document.isDeleted())) {
                        if (!isResourceManagedDocument(document)) continue;
                        workspaceSyncManager.commitArtifact(applicationId,
                                WorkspaceSyncOperation.document("restore", document, null), currentUser);
                    }
                    return;
                }
            }
        }
        String resourceName = StringUtils.defaultIfBlank(dataService.getServiceName(), resourceId).trim();
        // 同应用绑定同名数据库时 DOC_NAME 兜底加资源 ID 后缀，便于区分多个同名资源的设计稿
        String docName = resourceName;
        if (documents != null && isDocNameUsed(documents, docName)) {
            docName = resourceName + "(" + resourceId + ")";
        }
        ApplicationDocument document = new ApplicationDocument();
        document.setApplicationId(applicationId);
        document.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        document.setDocName(docName);
        document.setDocContent(buildInitialTableDesignContent(resourceId, resourceName));
        workspaceSyncManager.commitArtifact(applicationId,
                WorkspaceSyncOperation.document("create", document, null), currentUser);
    }

    /**
     * 解绑数据库资源时删除 docContent.resourceId 匹配的应用级 tableDesign 文档。
     * 仅处理标记 managedBy=resource-binding 的自动文档；DataService 资源本体与表结构（TableStruct）保留。
     */
    private void deleteApplicationTableDesignDocument(String applicationId, String resourceId, UserInfo currentUser) {
        List<ApplicationDocument> documents = applicationDocumentDao.listDocumentsWithContent(
                applicationId, ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        if (documents == null) {
            return;
        }
        for (ApplicationDocument document : documents) {
            if (!Boolean.TRUE.equals(document.isDeleted()) && isResourceManagedDocument(document)
                    && documentContainsResource(document.getDocContent(), resourceId)) {
                workspaceSyncManager.commitArtifact(applicationId,
                        WorkspaceSyncOperation.document("delete", document, null), currentUser);
            }
        }
    }

    /**
     * tableDesign 文档内容是否关联指定资源（docContent.resourceId 匹配，内容异常按无关联处理）
     */
    private boolean isResourceManagedDocument(ApplicationDocument document) {
        try {
            JSONObject content = JSON.parseObject(document.getDocContent());
            return content != null && "resource-binding".equals(content.getString("managedBy"))
                    && (content.getJSONArray("resources") == null || content.getJSONArray("resources").size() == 1);
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private boolean documentContainsResource(String docContent, String resourceId) {
        if (StringUtils.isBlank(docContent)) {
            return false;
        }
        try {
            JSONObject content = JSON.parseObject(docContent);
            if (content == null) return false;
            JSONArray resources = content.getJSONArray("resources");
            if (resources != null) return resources.stream().anyMatch(value -> value instanceof JSONObject item && resourceId.equals(item.getString("resourceId")));
            return StringUtils.equals(content.getString("resourceId"), resourceId);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isDocNameUsed(List<ApplicationDocument> documents, String docName) {
        for (ApplicationDocument document : documents) {
            if (docName.equals(document.getDocName())) {
                return true;
            }
        }
        return false;
    }

    /**
     * 数据库资源的初始 tableDesign 文档内容（空 ER 设计，结构与前端 database-er 画布写入格式一致）
     */
    private String buildInitialTableDesignContent(String resourceId, String resourceName) {
        JSONObject content = new JSONObject();
        content.put("type", TABLE_DESIGN_CONTENT_TYPE);
        content.put("version", 2);
        content.put("format", "unified");
        content.put("resources", JSONArray.of(JSONObject.of("resourceId", resourceId, "resourceName", resourceName)));
        content.put("managedBy", "resource-binding");
        content.put("resourceId", resourceId);
        content.put("resourceName", resourceName);
        content.put("tables", new JSONArray());
        content.put("views", new JSONArray());
        content.put("relations", new JSONArray());
        JSONObject graph = new JSONObject();
        graph.put("id", resourceId);
        graph.put("name", resourceName);
        graph.put("tables", new JSONArray());
        graph.put("tableIds", new JSONArray());
        graph.put("relations", new JSONArray());
        graph.put("groups", JSONArray.of(JSONObject.of(
                "id", DEFAULT_TABLE_DESIGN_GROUP_ID,
                "name", I18nSupport.getMessage("label.table_design.default_group"),
                "order", 10)));
        content.put("graph", graph);
        return content.toJSONString();
    }
}
