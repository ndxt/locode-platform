package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 应用管理服务实现类
 * 实现应用相关的业务操作
 */
@Service("applicationManager")
@Transactional
public class ApplicationManagerImpl implements ApplicationManager {

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private FileManager fileManager;

    @Override
    public ApplicationInfo getApplicationInfoById(String applicationId) {
        return applicationInfoDao.getObjectById(applicationId);
    }

    @Override
    public String createApplication(ApplicationInfo applicationInfo, UserInfo currentUser) {
        String applicationId = applicationInfo.getApplicationId();
        if(StringUtils.isBlank(applicationId)){
            applicationId = UuidOpt.getUuidAsString22();
            applicationInfo.setApplicationId(applicationId);
        } else {
            if (applicationInfoDao.isExistApplication(applicationId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "应用ID已存在：" + applicationId);
            }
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
        // 创建内置模块（应用入口和通用模块）
        createDefaultModules(applicationId, currentUser);
        //设置项目经
        setApplicationManager(applicationInfo, applicationInfo.getProjectManager(), currentUser);
        //创建文件库和默认目录
        createFileLibrary(applicationInfo, currentUser);
        return applicationId;
    }

    private void setApplicationManager(ApplicationInfo applicationInfo, String projectManager, UserInfo currentUser) {
        WorkGroup workGroup = new WorkGroup();
        workGroup.setTopUnit(applicationInfo.getTopUnit());
        workGroup.setGroupId(applicationInfo.getApplicationId());
        workGroup.setUserCode(projectManager);
        workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
        workGroup.setAuthDesc("管理员指定项目经理");
        workGroup.setCreator(currentUser.getUserCode());
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroupDao.saveNewObject(workGroup);
    }
    private void createDefaultModules(String applicationId, UserInfo currentUser) {
        Date currentTime = DatetimeOpt.currentUtilDate();
        // 创建应用入口模块
        ModuleInfo moduleInfo = new ModuleInfo();
        moduleInfo.setModuleId(UuidOpt.getUuidAsString22());
        moduleInfo.setApplicationId(applicationId);
        moduleInfo.setModuleName("应用入口");
        moduleInfo.setModuleType("A");
        moduleInfo.setIsInToolbar(BooleanBaseOpt.ONE_CHAR_FALSE /*"F"*/);
        moduleInfo.setOrderInd(1L);
        moduleInfo.setCreator(currentUser.getUserCode());
        moduleInfo.setCreateTime(currentTime);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(currentTime);
        moduleInfoDao.saveNewObject(moduleInfo);

        // 创建通用模块
        moduleInfo.setModuleId(UuidOpt.getUuidAsString22());
        moduleInfo.setModuleName("通用模块");
        moduleInfo.setModuleType("C");
        moduleInfo.setOrderInd(2L);
        moduleInfoDao.saveNewObject(moduleInfo);
    }

    private void createFileLibrary(ApplicationInfo applicationInfo, UserInfo currentUser) {
        FileLibraryInfo fileLibraryInfo = new FileLibraryInfo();
        fileLibraryInfo.setLibraryId(applicationInfo.getApplicationId());
        fileLibraryInfo.setLibraryName(applicationInfo.getAppName() + "的文件库");
        fileLibraryInfo.setLibraryType("I");
        fileLibraryInfo.setTopUnit(applicationInfo.getTopUnit());
        fileLibraryInfo.setCreator(currentUser.getUserCode());
        fileLibraryInfo.setLastUpdator(currentUser.getUserCode());
        fileLibraryInfo.setOwnUnit(applicationInfo.getTopUnit());
        fileManager.createFileLibraryInfo(fileLibraryInfo);
        // 创建 项目文件夹
        FileFolderInfo itemFolder = new FileFolderInfo();
        itemFolder.setLibraryId(fileLibraryInfo.getLibraryId());
        itemFolder.setCreator(fileLibraryInfo.getCreator());
        itemFolder.setLastUpdator(fileLibraryInfo.getCreator());
        // 创建 根路径，主要用于设置默认的权限
        itemFolder.setFolderId(fileLibraryInfo.getLibraryId());
        itemFolder.setFolderName("root");
        itemFolder.setParentFolder("/");
        itemFolder.setReadPower("P"); // 默认只有通过显式授权才可以访问
        itemFolder.setWritePower("W"); // 只有开发人员可以更新
        fileManager.saveFileFolderInfo(itemFolder);
        //下面的目录都放在根目录下
        itemFolder.setParentFolder(fileLibraryInfo.getLibraryId());
        // 创建 项目静态资源文件夹
        itemFolder.setFolderId(UuidOpt.getUuidAsString22());
        itemFolder.setFolderName("static");
        itemFolder.setReadPower("A"); // 静态资源可以匿名访问 R : A  W : W
        itemFolder.setWritePower("W"); // 只有开发人员可以更新
        fileManager.saveFileFolderInfo(itemFolder);
        // 创建 项目附件文件夹
        itemFolder.setFolderId(UuidOpt.getUuidAsString22());
        itemFolder.setFolderName("attachments");
        itemFolder.setReadPower("P"); // 附件库，下载需要应用程序控制，平台组件授权用户下载
        itemFolder.setWritePower("T"); // 附件库 租户（应用）用户都可以上传
        fileManager.saveFileFolderInfo(itemFolder);
        // 创建 项目文档文件夹
        itemFolder.setFolderId(UuidOpt.getUuidAsString22());
        itemFolder.setFolderName("项目文档");
        itemFolder.setReadPower("W"); // 只有开发人员可以更新
        itemFolder.setWritePower("W"); // 只有开发人员可以更新
        fileManager.saveFileFolderInfo(itemFolder);
    }

    @Override
    public void updateApplicationInfo(ApplicationInfo applicationInfo, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationInfo.getApplicationId());
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }
        // 更新基本信息
        existingApp.setAppName(applicationInfo.getAppName());
        existingApp.setAppType(applicationInfo.getAppType());
        existingApp.setLogoFileId(applicationInfo.getLogoFileId());
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());

        applicationInfoDao.updateObject(new String[]{"appName", "appType", "logoFileId",
                        "lastUpdator", "lastUpdateTime"},  existingApp);
    }

    @Override
    public void deleteApplication(String applicationId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }
        // 软删除，设置状态为已删除
        existingApp.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE); // 已删除状态
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());
        applicationInfoDao.updateObject(existingApp);
    }

    @Override
    public List<ApplicationInfo> listApplications(String topUnit, PageDesc pageDesc, Map<String, Object> filterParams) {
        Map<String, Object> filterMap = filterParams != null ? filterParams : CollectionsOpt.createHashMap();
        if (StringUtils.isNotBlank(topUnit)) {
            filterMap.put("topUnit", topUnit);
        }
        filterMap.put("appStatus", ConstValueRepo.DATA_VALID_STATUS_FALSE); // 排除已删除的应用 F : "!X"
        return applicationInfoDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public void updateApplicationFrontendConfig(String applicationId, String frontendConfig, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        existingApp.setAppSetUp(frontendConfig);
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());
        applicationInfoDao.updateObject(new String[]{"appSetUp", "lastUpdator", "lastUpdateTime"},  existingApp);
    }

    @Override
    public void changeApplicationManager(String applicationId, String newManagerId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        List<WorkGroup> pm = workGroupDao.listMemberByRole(applicationId, ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
        if(pm!=null && !pm.isEmpty()){
            for(WorkGroup workGroup : pm){
                workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER);
                workGroup.setAuthDesc("管理员更换项目经理！");
                workGroupDao.updateObject(workGroup);
            }
        }
        // 更新创建人为新的项目经理
        WorkGroup workGroup = workGroupDao.getMember(applicationId, newManagerId);
        if(workGroup==null) {
            setApplicationManager(existingApp, newManagerId, currentUser);
        }else{
            workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
            workGroup.setAuthDesc("管理员指定项目经理");
            workGroupDao.updateObject(workGroup);
        }
    }

    @Override
    public void configureApplicationResources(ApplicationResources applicationResources, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationResources.getApplicationId());
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        applicationResources.setTopUnit(existingApp.getTopUnit());
        applicationResources.setAllotTime(new Date());
        applicationResources.setAllotUser(currentUser.getUserCode());
        applicationResourcesDao.saveNewObject(applicationResources);
    }

    @Override
    public List<ApplicationResources> listApplicationResources(String applicationId, String resourceType, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("applicationId", applicationId,
                "resourceType", resourceType);
        return applicationResourcesDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public void deleteApplicationResource(String applicationId, String resourceId){
        applicationResourcesDao.deleteObjectById(
                CollectionsOpt.createHashMap("applicationId", applicationId, "resourceId", resourceId));
    }

    @Override
    public Map<String, Object> getApplicationStatistics(String applicationId) {
        return applicationInfoDao.statApplicationInfo(applicationId);
    }


}
