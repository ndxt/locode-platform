package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataService;

import java.util.List;
import java.util.Map;

public interface DataServiceManager {

    void saveNewService(DataService dataService);

    DataService getDataService(String serviceId);

    void updateService(DataService dataService);

    void deleteService(String resourceId);

    List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc);
}
