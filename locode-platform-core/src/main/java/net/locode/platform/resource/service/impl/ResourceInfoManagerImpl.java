package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.ResourceInfoDao;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.ResourceInfoManager;
import net.locode.platform.system.service.TenantManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service("resourceInfoManager")
@Transactional
public class ResourceInfoManagerImpl implements ResourceInfoManager {

    @Autowired
    private ResourceInfoDao resourceInfoDao;

    @Autowired
    private TenantManager tenantManager;

    @Override
    public void saveNewResource(ResourceInfo resourceInfo) {
        tenantManager.assertCanCreateResource(resourceInfo.getTopUnit(), "S");
        resourceInfoDao.saveNewObject(resourceInfo);
    }

    @Override
    public ResourceInfo getResourceInfo(String resourceId) {
        return resourceInfoDao.getResourceInfoById(resourceId);
    }

    @Override
    public int updateResource(ResourceInfo resourceInfo) {
        return resourceInfoDao.updateObject(resourceInfo);
    }

    @Override
    public int deleteResource(String resourceId) {
        return resourceInfoDao.deleteObjectById(resourceId);
    }

    @Override
    public List<ResourceInfo> listResources(Map<String, Object> filterMap, PageDesc pageDesc) {
        return resourceInfoDao.listObjectsByProperties(filterMap, pageDesc);
    }
}
