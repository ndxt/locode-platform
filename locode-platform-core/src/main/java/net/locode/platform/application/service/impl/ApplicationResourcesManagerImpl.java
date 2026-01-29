package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.ResourceInfoDao;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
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
    private ResourceInfoDao resourceInfoDao;

    @Override
    public ResourceInfo assertResourcePower(String resourceId, String userCode) {
        if (StringUtils.isBlank(resourceId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "资源代码不能为空");
        }
        ResourceInfo resourceInfo = resourceInfoDao.getResourceInfoById(resourceId);
        if (resourceInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "资源信息不存在");
        }
        String userGroupRole = SecurityMetadata.getUserGroupRoleCode(resourceInfo.getTopUnit(), userCode, resourceInfo.getTopUnit());
        if(StringUtils.equalsAny(userGroupRole,
                ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            return resourceInfo;
        }
        List<String> resourceApps = applicationResourcesDao.listResourceApps(resourceId);
        if(resourceApps !=null && !resourceApps.isEmpty()){
            for(String appId : resourceApps) {
                if (SecurityMetadata.isApplicationDeveloper(resourceInfo.getTopUnit(),appId, userCode)){
                    return resourceInfo;
                }
            }
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                "用户在租户："+resourceInfo.getTopUnit()+"下，既不是开发人员、也不是管理员！ ");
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
