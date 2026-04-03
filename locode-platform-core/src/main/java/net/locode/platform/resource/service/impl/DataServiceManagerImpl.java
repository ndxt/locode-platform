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

@Service("dataServiceManager")
@Transactional
public class DataServiceManagerImpl implements DataServiceManager {

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private TenantManager tenantManager;

    @Override
    public void saveNewService(DataService dataService) {
        tenantManager.assertCanCreateResource(dataService.getTopUnit(), "S");
        dataServiceDao.saveNewObject(dataService);
    }

    @Override
    public DataService getDataService(String serviceId) {
        return dataServiceDao.getDataServiceById(serviceId);
    }

    @Override
    public void updateService(DataService dataService) {
        dataServiceDao.updateObject(dataService);
    }

    @Override
    public void deleteService(String resourceId) {
        dataServiceDao.deleteObjectById(resourceId);
    }

    @Override
    public List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc) {
        return dataServiceDao.listObjectsByProperties(filterMap, pageDesc);
    }
}
