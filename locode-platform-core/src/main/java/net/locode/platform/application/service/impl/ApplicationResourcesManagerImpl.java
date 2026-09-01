package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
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

    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private DataServiceDao dataServiceDao;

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
    public void configureApplicationResources(ApplicationResources applicationResources, UserInfo currentUser) {
        ApplicationInfo existingApp = applicationInfoDao.getObjectById(applicationResources.getApplicationId());
        if (existingApp == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertResourceAdmin(existingApp.getTopUnit(), currentUser.getUserCode());
        applicationResources.setTopUnit(existingApp.getTopUnit());
        applicationResources.setAllotTime(DatetimeOpt.currentUtilDate());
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
