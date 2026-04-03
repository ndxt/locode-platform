package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.ResourceInfoDao;
import net.locode.platform.resource.po.DataService;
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
    public void saveNewResource(DataService dataService) {
        tenantManager.assertCanCreateResource(dataService.getTopUnit(), "S");
        resourceInfoDao.saveNewObject(dataService);
    }

    @Override
    public DataService getResourceInfo(String resourceId) {
        return resourceInfoDao.getResourceInfoById(resourceId);
    }

    @Override
    public int updateResource(DataService dataService) {
        return resourceInfoDao.updateObject(dataService);
    }

    @Override
    public int deleteResource(String resourceId) {
        return resourceInfoDao.deleteObjectById(resourceId);
    }

    @Override
    public List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc) {
        return resourceInfoDao.listObjectsByProperties(filterMap, pageDesc);
    }
}
