package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapColumn;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * 应用管理服务实现类
 * 实现应用相关的业务操作
 */
@Service("applicationManager")
@Transactional
public class ApplicationManagerImpl implements ApplicationManager {
    @Autowired
    private FileFolderManager fileFolderManager;


    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private ApplicationRuntimePageValidator runtimePageValidator;

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private ImGroupDao imGroupDao;

    @Autowired
    private TenantManager tenantManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private DataCatalogDao dataCatalogDao;

    @Autowired
    private DataCheckRuleDao dataCheckRuleDao;

    @Autowired
    private RoleFormulaDao roleFormulaDao;

    @Autowired
    private RoleInfoDao roleInfoDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Override
    public ApplicationInfo getApplicationInfoById(String applicationId) {
        return applicationInfoDao.getObjectById(applicationId);
    }

    @Override
    public ApplicationInfo getAppRunningInfoById(String applicationId) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (applicationInfo == null ||
                !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(applicationInfo.getAppStatus())) {
            return null;
        }
        applicationInfoDao.fetchObjectLazyColumn(applicationInfo, "appSetUp");
        //applicationInfo.setAppSetUp();
        return applicationInfo;
    }

    @Override
    public ApplicationInfo createApplication(ApplicationInfo applicationInfo, UserInfo currentUser) {
        if (StringUtils.length(applicationInfo.getApplicationId()) > 32) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.application_id_invalid"));
        }
        validateApplicationFields(applicationInfo);
        applicationInfo.setAppSetUp(ApplicationConfigurationFields.defaultRuntimePages(applicationInfo.getAppSetUp()));
        runtimePageValidator.validate(applicationInfo.getApplicationId(), applicationInfo.getAppSetUp());
        applicationInfo.setGitConfig(null);
        applicationInfo.setProjectIdentity(UuidOpt.getUuidAsString22());
        applicationInfo.setGitConfigRevision(0L);
        applicationInfo.setProjectRevision(0L);
        applicationInfo.setGeneration(0L);
        applicationInfo.setImGroupId(null);
        if(StringUtils.isNotBlank(applicationInfo.getApplicationId())){
            if (applicationInfoDao.isExistApplication(applicationInfo.getApplicationId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.application_id_exists", applicationInfo.getApplicationId()));
            }
        }
        if(StringUtils.isBlank(applicationInfo.getProjectManager())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.project_manager_required"));
        }

        tenantManager.assertCanCreateResource(applicationInfo.getTopUnit(), "A");

        if(StringUtils.isBlank(applicationInfo.getAppType())){
            applicationInfo.setAppType("L");
        }
        // 生成应用ID
        Date currentTime = DatetimeOpt.currentUtilDate();
        applicationInfo.setCreator(currentUser.getUserCode());
        applicationInfo.setCreateTime(currentTime);
        applicationInfo.setLastUpdator(currentUser.getUserCode());
        applicationInfo.setLastUpdateTime(currentTime);
        applicationInfo.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE); // 开发中状态
        // 保存应用信息
        applicationInfoDao.saveNewObject(applicationInfo);
        // 创建通用模块
        createDefaultModules(applicationInfo.getApplicationId(), currentUser);
        //设置项目经理
        setApplicationManager(applicationInfo, applicationInfo.getProjectManager(), currentUser);
        //创建文件库和默认目录
        createFileLibrary(applicationInfo, currentUser);
        //创建即时聊天群
        ImGroup group = new ImGroup();
        group.setGroupId(applicationInfo.getApplicationId());
        group.setTopUnit(applicationInfo.getTopUnit());
        group.setGroupName(applicationInfo.getAppName() + "-项目群");
        group.setCreator(currentUser.getUserCode());
        group.setLastUpdator(currentUser.getUserCode());
        group.setCreateTime(currentTime);
        group.setLastUpdateTime(currentTime);
        group.setGroupType("W");//工作组

        imGroupDao.saveGroup(group);
        return applicationInfo;
    }

    private void setApplicationManager(ApplicationInfo applicationInfo, String projectManager, UserInfo currentUser) {
        WorkGroup workGroup = new WorkGroup();
        workGroup.setTopUnit(applicationInfo.getTopUnit());
        workGroup.setGroupId(applicationInfo.getApplicationId());
        workGroup.setUserCode(projectManager);
        workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_MANAGER);
        workGroup.setAuthDesc("管理员指定项目经理");
        workGroup.setCreator(currentUser.getUserCode());
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroupDao.saveNewObject(workGroup);
        SecurityMetadata.evictUserPowerInfoAfterCommit(projectManager);
    }
    private void createDefaultModules(String applicationId, UserInfo currentUser) {
        Date currentTime = DatetimeOpt.currentUtilDate();
        ModuleInfo moduleInfo = new ModuleInfo();
        moduleInfo.setApplicationId(applicationId);
        moduleInfo.setModuleId(ModuleInfo.commonModuleId(applicationId));
        if (moduleInfoDao.getObjectById(moduleInfo.getModuleId()) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.common_module_identity_collision", applicationId));
        }
        moduleInfo.setModuleName("通用模块");
        moduleInfo.setModuleType("C");
        moduleInfo.setIsInToolbar(BooleanBaseOpt.ONE_CHAR_FALSE);
        moduleInfo.setOrderInd(1L);
        moduleInfo.setCreator(currentUser.getUserCode());
        moduleInfo.setCreateTime(currentTime);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(currentTime);
        moduleInfoDao.saveNewObject(moduleInfo);
    }

    private void createFileLibrary(ApplicationInfo applicationInfo, UserInfo currentUser) {
        FileLibraryInfo fileLibraryInfo = new FileLibraryInfo();
        fileLibraryInfo.setLibraryId(applicationInfo.getApplicationId());
        fileLibraryInfo.setLibraryName(I18nSupport.getMessage("file.application_library_name", applicationInfo.getAppName()));
        fileLibraryInfo.setLibraryType("I");
        fileLibraryInfo.setTopUnit(applicationInfo.getTopUnit());
        fileLibraryInfo.setCreator(currentUser.getUserCode());
        fileLibraryInfo.setOwnUser(currentUser.getUserCode());
        fileLibraryInfo.setLastUpdator(currentUser.getUserCode());
        fileLibraryInfo.setOwnUnit(applicationInfo.getTopUnit());
        fileLibraryManager.createFileLibraryInfo(fileLibraryInfo);
        fileFolderManager.saveFileFolderInfo(
                ProjectStaticAssets.newStaticFolder(fileLibraryInfo.getLibraryId(), currentUser.getUserCode()));
        // 创建 项目文件夹
        FileFolderInfo itemFolder = new FileFolderInfo();
        itemFolder.setLibraryId(fileLibraryInfo.getLibraryId());
        itemFolder.setCreator(fileLibraryInfo.getCreator());
        itemFolder.setLastUpdator(fileLibraryInfo.getCreator());
        // 创建 项目的默认目录
        itemFolder.setParentFolder(fileLibraryInfo.getLibraryId());
        // 创建 项目附件文件夹
        itemFolder.setFolderId(UuidOpt.getUuidAsString22());
        itemFolder.setFolderName("attachments");
        itemFolder.setReadPower("P"); // 附件库，下载需要应用程序控制，平台组件授权用户下载
        itemFolder.setWritePower("T"); // 附件库 租户（应用）用户都可以上传
        fileFolderManager.saveFileFolderInfo(itemFolder);
        // 创建 项目文档文件夹
        itemFolder.setFolderId(UuidOpt.getUuidAsString22());
        itemFolder.setFolderName("项目文档");
        itemFolder.setReadPower("W"); // 只有开发人员可以更新
        itemFolder.setWritePower("W"); // 只有开发人员可以更新
        fileFolderManager.saveFileFolderInfo(itemFolder);
    }

    @Override
    public void updateApplicationInfo(ApplicationInfo applicationInfo, String expectedGeneration, UserInfo currentUser) {
        projectWriteGateManager.execute(applicationInfo.getApplicationId(), expectedGeneration, currentUser,
                ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                    updateLockedApplicationInfo(applicationInfo, currentUser);
                    return null;
                });
        applicationInfo.setProjectRevision(Long.parseLong(projectWriteGateManager.projectState(applicationInfo.getApplicationId()).getString("projectRevision")));
    }

    private void updateLockedApplicationInfo(ApplicationInfo applicationInfo, UserInfo currentUser) {
        ApplicationInfo existing = applicationInfoDao.getApplicationForUpdate(applicationInfo.getApplicationId());
        if (existing == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(existing.getTopUnit(), existing.getApplicationId(), currentUser.getUserCode());
        Long expected = applicationInfo.getProjectRevision();
        if (expected == null || !Objects.equals(expected, existing.getProjectRevision())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.revision_conflict"));
        }
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(existing.getAppStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_deleted_or_unavailable"));
        }
        validateApplicationFields(applicationInfo);
        ApplicationConfigurationFields.validateRuntimePatch(applicationInfo.getAppSetUp());
        List<String> fields = new ArrayList<>(4);
        if (applicationInfo.getAppName() != null && !Objects.equals(applicationInfo.getAppName(), existing.getAppName())) {
            if (StringUtils.isBlank(applicationInfo.getAppName())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.application_config.app_name_required"));
            }
            existing.setAppName(applicationInfo.getAppName()); fields.add("appName");
        }
        if (applicationInfo.getLogoFileId() != null && !Objects.equals(applicationInfo.getLogoFileId(), existing.getLogoFileId())) {
            existing.setLogoFileId(applicationInfo.getLogoFileId()); fields.add("logoFileId");
        }
        if (applicationInfo.getApplicationDesc() != null && !Objects.equals(applicationInfo.getApplicationDesc(), existing.getApplicationDesc())) {
            existing.setApplicationDesc(applicationInfo.getApplicationDesc()); fields.add("applicationDesc");
        }
        if (applicationInfo.getAppSetUp() != null) {
            JSONObject merged = ApplicationConfigurationFields.merge(existing.getAppSetUp(), applicationInfo.getAppSetUp());
            ApplicationConfigurationFields.assertRuntimeOwnership(merged);
            runtimePageValidator.validate(existing.getApplicationId(), merged);
            if (!Objects.equals(merged, existing.getAppSetUp())) {
                existing.setAppSetUp(merged); fields.add("appSetUp");
            }
        }
        if (fields.isEmpty()) return;
        existing.setLastUpdator(currentUser.getUserCode()); existing.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (applicationInfoDao.updateApplicationInfoFields(existing, fields, expected) != 1) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.revision_conflict"));
        }
        if (fields.contains("appName")) {
            fileLibraryManager.synchronizeNativeLibrary(existing.getApplicationId(), "I",
                    I18nSupport.getMessage("file.application_library_name", existing.getAppName()), false, currentUser.getUserCode());
        }
        projectWriteGateManager.markChanged(existing.getApplicationId());
    }

    @Override
    public void deleteApplication(String applicationId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getApplicationForUpdate(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(existingApp.getAppStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_deleted_or_unavailable"));
        }
        // 软删除，设置状态为已删除
        existingApp.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE); // 已删除状态
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        // 删除角色、角色权限、用户角色关系（删除前先收集受影响的 API 与用户，用于刷新鉴权缓存）
        List<RoleInfo> roles = roleInfoDao.listAllRoleByApplication(applicationId);
        Set<String> affectedApiIds = new HashSet<>(rolePowerDao.listApplicationApiPowerIds(applicationId));
        Set<String> affectedUserCodes = new HashSet<>();
        if(roles != null && !roles.isEmpty()){
            for (RoleInfo role : roles){
                List<RolePower> rolePowers = rolePowerDao.listObjectsByProperties(Map.of("roleCode", role.getRoleCode()));
                rolePowers.forEach(rp -> affectedApiIds.add(rp.getOptApiId()));
                List<UserRole> roleUsers = userRoleDao.listRoleUsers(role.getRoleCode());
                roleUsers.forEach(ur -> affectedUserCodes.add(ur.getUserCode()));
                rolePowerDao.deleteRolePowersByRole(role.getRoleCode());
                userRoleDao.deleteUserRoleByRoleCode(role.getRoleCode());
                roleInfoDao.deleteObjectById(role.getRoleCode());
            }
        }
        //暂未删除 页面、api、工作流、模块 和 应用
        rolePowerDao.deleteRolePowersByApp(applicationId);
        applicationInfoDao.updateObject(existingApp);
        fileLibraryManager.synchronizeNativeLibrary(applicationId, "I", null, true, currentUser.getUserCode());
        //刷新缓存：删除应用连带清理大量 RolePower/UserRole，需逐个 evict 鉴权缓存，
        //否则被删角色的用户在 judgePower 中仍被放行（权限回收延迟）。
        affectedApiIds.forEach(SecurityMetadata::evictRolePowerCache);
        affectedUserCodes.forEach(SecurityMetadata::evictUserPowerInfo);
        CodeRepositoryCache.evictCache("RoleUser", existingApp.getTopUnit());
    }

    private static void validateApplicationFields(ApplicationInfo application) {
        if (StringUtils.length(application.getAppName()) > 200 || StringUtils.length(application.getApplicationDesc()) > 200
                || StringUtils.length(application.getLogoFileId()) > 32) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.application_config.field_too_long"));
        }
    }

    @Override
    public JSONArray listApplications(String topUnit, PageDesc pageDesc, Map<String, Object> filterParams) {
        Map<String, Object> filterMap = filterParams != null ? filterParams : CollectionsOpt.createHashMap();
        if (StringUtils.isNotBlank(topUnit)) {
            filterMap.put("topUnit", topUnit);
        }
        JSONArray result = applicationInfoDao.listApplications(filterMap, pageDesc);
        return DictionaryMapUtils.mapJsonArray(topUnit, result,
                List.of(new DictionaryMapColumn("creator","creatorName", "userCode"),
                        new DictionaryMapColumn("lastUpdator","lastUpdatorName", "userCode"),
                        new DictionaryMapColumn("projectManager", "projectManagerName", "userCode")));
    }

    @Override
    public void updateApplicationFrontendConfig(String applicationId, JSONObject appSetUp,
                                                 Long expectedProjectRevision, String expectedGeneration, UserInfo currentUser) {
        ApplicationInfo patch = new ApplicationInfo();
        patch.setApplicationId(applicationId); patch.setAppSetUp(appSetUp);
        patch.setProjectRevision(expectedProjectRevision);
        updateApplicationInfo(patch, expectedGeneration, currentUser);
    }

    @Override
    public boolean changeApplicationManager(String applicationId, String newManagerId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getApplicationForUpdate(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }

        SecurityMetadata.assertTenantAdmin(existingApp.getTopUnit(), currentUser.getUserCode());
        if (StringUtils.isBlank(newManagerId) || !userUnitDao.hasActiveTenantMembership(existingApp.getTopUnit(), newManagerId)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.workgroup_tenant_member_required"));
        }
        List<WorkGroup> members = workGroupDao.listGroupMembersForUpdate(applicationId);
        WorkGroup target = members.stream().filter(member -> Strings.CS.equals(member.getUserCode(), newManagerId))
                .findFirst().orElse(null);
        if (target != null && !Strings.CS.equals(target.getTopUnit(), existingApp.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.workgroup_tenant_mismatch"));
        }
        if (target != null && !Strings.CS.equalsAny(target.getRoleCode(), ConstValueRepo.GROUP_ROLE_MANAGER, ConstValueRepo.GROUP_ROLE_MEMBER)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workgroup_role_invalid"));
        }
        List<WorkGroup> pm = members.stream().filter(member -> Strings.CS.equals(member.getTopUnit(), existingApp.getTopUnit())
                && ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())).toList();
        if(pm!=null && !pm.isEmpty()){
            if (pm.stream().anyMatch(member -> Strings.CS.equals(member.getUserCode(), newManagerId))) {
                return false;
            }
            for(WorkGroup workGroup : pm){
                workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_MEMBER);
                workGroup.setAuthDesc("管理员更换项目经理！");
                workGroupDao.updateObject(workGroup);
                SecurityMetadata.evictUserPowerInfoAfterCommit(workGroup.getUserCode());
            }
        }
        // 更新创建人为新的项目经理
        WorkGroup workGroup = target;
        if(workGroup==null) {
            setApplicationManager(existingApp, newManagerId, currentUser);
        }else{
            workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_MANAGER);
            workGroup.setAuthDesc("管理员指定项目经理");
            workGroupDao.updateObject(workGroup);
            SecurityMetadata.evictUserPowerInfoAfterCommit(newManagerId);
        }
        return true;
    }

    @Override
    public void checkApplicationDeveloper(ApplicationInfo applicationInfo, String userCode) {
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        checkApplicationDeveloper(applicationInfo.getApplicationId(), userCode);
        //return applicationInfo;
    }

    @Override
    public void checkApplicationDeveloper(String applicationId, String userCode) {
        ApplicationInfo actual = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (actual == null) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(actual.getTopUnit(), actual.getApplicationId(), userCode);
    }

    //"1 数据与服务 2 数据字典 3 规则引擎 4 权限表达式"
    @Override
    public JSONArray listApplicationDataServices(String applicationId, String serviceType, PageDesc pageDesc) {
        JSONArray services;
        if(StringUtils.isBlank(serviceType) || "A".equals(serviceType)){
            services = dataServiceDao.listObjectsByFilterAsJson(
                " where service_id in (select resource_id from f_application_resources" +
                        " where APPLICATION_ID= ? and resource_type = '1') ",  new Object[]{applicationId}, pageDesc);
        } else {
            services = dataServiceDao.listObjectsByFilterAsJson(
                " where service_type = ? and service_id in (select resource_id from f_application_resources" +
                        " where APPLICATION_ID= ? and resource_type = '1') ",
                new Object[]{serviceType, applicationId}, pageDesc);
        }
        for (int i = 0; i < services.size(); i++) {
            JSONObject service = services.getJSONObject(i);
            if (!DataService.TYPE_DATABASE.equals(service.getString("serviceType"))) continue;
            DataService database = new DataService();
            database.setServiceUrl(service.getString("serviceUrl"));
            service.put("dbtype", database.getDBType().name());
        }
        return services;
    }

    @Override
    public JSONArray listApplicationDataCatalogs(String applicationId, String userCode, boolean userSession, PageDesc pageDesc) {
        ApplicationInfo application = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (application == null) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        String topUnit = application.getTopUnit();
        if (!userSession || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())
                || !SecurityMetadata.isTenantUser(topUnit, userCode)) {
            SecurityMetadata.assertAdminOrDeveloper(topUnit, applicationId, userCode);
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(dataCatalogDao,
                "select a.CATALOG_CODE, a.CATALOG_NAME, a.CATALOG_STYLE, a.CATALOG_TYPE, a.CATALOG_DESC," +
                        " a.FIELD_DESC, a.LAST_UPDATE_TIME, a.CREATE_TIME, a.OPT_TYPE, a.NEED_CACHE, " +
                        " a.CREATOR, a.last_updator, a.TOP_UNIT, b.ASSOCIATION_TYPE " +
                        " from f_data_catalog a join f_application_resources b " +
                            " on (a.CATALOG_CODE = b.resource_id and b.resource_type = '2') " +
                        " where b.APPLICATION_ID = ? and b.TOP_UNIT = ? and a.TOP_UNIT in (?, ?) ",
                new Object[]{applicationId, topUnit, topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT}, pageDesc);
    }

    @Override
    public JSONArray listApplicationDataCheckRules(String applicationId, PageDesc pageDesc) {
        return dataCheckRuleDao.listObjectsByFilterAsJson(
                " where RULE_ID in (select resource_id from f_application_resources" +
                        " where APPLICATION_ID= ? and resource_type = '3') ",  new Object[]{applicationId}, pageDesc);
    }

    @Override
    public JSONArray listApplicationRoleFormulas(String applicationId, PageDesc pageDesc) {
        return roleFormulaDao.listObjectsByFilterAsJson(
                " where FORMULA_CODE in (select resource_id from f_application_resources" +
                        " where APPLICATION_ID= ? and resource_type = '4') ",  new Object[]{applicationId}, pageDesc);
    }

}
