package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.DataServiceManager;
import net.locode.platform.system.service.TenantManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service("resourceInfoManager")
@Transactional
public class DataServiceManagerImpl implements DataServiceManager {

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private TenantManager tenantManager;

    @Override
    public void saveNewResource(DataService dataService) {
        tenantManager.assertCanCreateResource(dataService.getTopUnit(), "S");
        dataServiceDao.saveNewObject(dataService);
    }

    @Override
    public DataService getResourceInfo(String resourceId) {
        return dataServiceDao.getResourceInfoById(resourceId);
    }

    @Override
    public int updateResource(DataService dataService) {
        return dataServiceDao.updateObject(dataService);
    }

    @Override
    public int deleteResource(String resourceId) {
        return dataServiceDao.deleteObjectById(resourceId);
    }

    @Override
    public List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc) {
        return dataServiceDao.listObjectsByProperties(filterMap, pageDesc);
    }
}
