package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataService;

import java.util.List;
import java.util.Map;

public interface ResourceInfoManager {

    void saveNewResource(DataService dataService);

    DataService getResourceInfo(String resourceId);

    int updateResource(DataService dataService);

    int deleteResource(String resourceId);

    List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc);
}
