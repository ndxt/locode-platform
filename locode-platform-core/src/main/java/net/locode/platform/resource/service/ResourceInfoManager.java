package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.ResourceInfo;

import java.util.List;
import java.util.Map;

public interface ResourceInfoManager {

    void saveNewResource(ResourceInfo resourceInfo);

    ResourceInfo getResourceInfo(String resourceId);

    int updateResource(ResourceInfo resourceInfo);

    int deleteResource(String resourceId);

    List<ResourceInfo> listResources(Map<String, Object> filterMap, PageDesc pageDesc);
}
