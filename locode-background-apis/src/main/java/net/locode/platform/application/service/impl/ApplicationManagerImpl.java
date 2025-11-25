package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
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
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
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

    @Override
    public ApplicationInfo getApplicationInfoById(String applicationId) {
        return applicationInfoDao.getObjectById(applicationId);
    }

    @Override
    public String createApplication(ApplicationInfo applicationInfo, UserInfo currentUser) {
        // 生成应用ID
        String applicationId = UuidOpt.getUuidAsString22();
        applicationInfo.setApplicationId(applicationId);
        applicationInfo.setCreator(currentUser.getUserCode());
        applicationInfo.setCreateTime(new Date());
        applicationInfo.setLastUpdator(currentUser.getUserCode());
        applicationInfo.setLastUpdateTime(new Date());
        applicationInfo.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE); // 开发中状态

        // 保存应用信息
        applicationInfoDao.saveNewObject(applicationInfo);

        // 创建内置模块（应用入口和通用模块）
        createDefaultModules(applicationId, currentUser);

        return applicationId;
    }

    private void createDefaultModules(String applicationId, UserInfo currentUser) {
        // 创建应用入口模块
        ModuleInfo entryModule = new ModuleInfo();
        entryModule.setModuleId(UuidOpt.getUuidAsString22());
        entryModule.setApplicationId(applicationId);
        entryModule.setModuleName("应用入口");
        entryModule.setPageCode("index");
        entryModule.setIsInToolbar(BooleanBaseOpt.ONE_CHAR_FALSE /*"F"*/);
        entryModule.setOrderInd(1L);
        entryModule.setCreator(currentUser.getUserCode());
        entryModule.setCreateTime(new Date());
        entryModule.setLastUpdator(currentUser.getUserCode());
        entryModule.setLastUpdateTime(new Date());
        moduleInfoDao.saveNewObject(entryModule);

        // 创建通用模块
        ModuleInfo commonModule = new ModuleInfo();
        commonModule.setModuleId(UuidOpt.getUuidAsString22());
        commonModule.setApplicationId(applicationId);
        commonModule.setModuleName("通用模块");
        commonModule.setPageCode("common");
        commonModule.setIsInToolbar(BooleanBaseOpt.ONE_CHAR_FALSE /*"F"*/);
        commonModule.setOrderInd(2L);
        commonModule.setCreator(currentUser.getUserCode());
        commonModule.setCreateTime(new Date());
        commonModule.setLastUpdator(currentUser.getUserCode());
        commonModule.setLastUpdateTime(new Date());
        moduleInfoDao.saveNewObject(commonModule);
    }

    @Override
    public void updateApplicationInfo(String applicationId, ApplicationInfo applicationInfo, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        // 更新基本信息
        existingApp.setAppName(applicationInfo.getAppName());
        existingApp.setAppType(applicationInfo.getAppType());
        existingApp.setAppRoute(applicationInfo.getAppRoute());
        existingApp.setImGroupId(applicationInfo.getImGroupId());
        existingApp.setLogoFileId(applicationInfo.getLogoFileId());
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());

        applicationInfoDao.updateObject(existingApp);
    }

    @Override
    public void deleteApplication(String applicationId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        // 软删除，设置状态为已删除
        existingApp.setAppStatus("X"); // 已删除状态
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());
        applicationInfoDao.updateObject(existingApp);
    }

    @Override
    public ResponseMapData listApplications(String topUnit, PageDesc pageDesc, Map<String, Object> filterParams) {
        Map<String, Object> filterMap = filterParams != null ? filterParams : CollectionsOpt.createHashMap();
        if (StringUtils.isNotBlank(topUnit)) {
            filterMap.put("topUnit", topUnit);
        }
        filterMap.put("appStatus", ConstValueRepo.DATA_VALID_STATUS_FALSE); // 排除已删除的应用 F : "!X"

        List<ApplicationInfo> applications = applicationInfoDao.listObjectsByProperties(filterMap, pageDesc);

        ResponseMapData responseData = new ResponseMapData();
        responseData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL, applications);
        responseData.addResponseData(PageQueryResult.PAGE_INFO_LABEL, pageDesc);

        return responseData;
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

        applicationInfoDao.updateObject(existingApp);
    }

    @Override
    public void changeApplicationManager(String applicationId, String newManagerId, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        // 更新创建人为新的项目经理
        existingApp.setCreator(newManagerId);
        existingApp.setLastUpdator(currentUser.getUserCode());
        existingApp.setLastUpdateTime(new Date());

        applicationInfoDao.updateObject(existingApp);
    }

    @Override
    public void configureApplicationResources(String applicationId, ApplicationResources applicationResources, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationId);
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "应用不存在");
        }

        applicationResources.setApplicationId(applicationId);
        applicationResources.setTopUnit(existingApp.getTopUnit());
        applicationResources.setAllotTime(new Date());
        applicationResources.setAllotUser(currentUser.getUserCode());

        applicationResourcesDao.saveNewObject(applicationResources);
    }

    @Override
    public ResponseMapData getApplicationResources(String applicationId, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("applicationId", applicationId);

        List<ApplicationResources> resources = applicationResourcesDao.listObjectsByProperties(filterMap, pageDesc);

        ResponseMapData responseData = new ResponseMapData();
        responseData.addResponseData(PageQueryResult.OBJECT_LIST_LABEL, resources);
        responseData.addResponseData(PageQueryResult.PAGE_INFO_LABEL, pageDesc);

        return responseData;
    }

    @Override
    public ResponseData getApplicationStatistics(String applicationId) {
        Map<String, Object> statistics = applicationInfoDao.statApplicationInfo(applicationId);
        return ResponseData.makeResponseData(statistics);
    }
}
