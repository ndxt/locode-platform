package net.locode.platform.application.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

public interface ApplicationResourcesManager {

    ResourceInfo assertResourcePower(String resourceId, String userCode);

    /**
     * 8. 配置项目资源（不包括国际化资源）
     */
    void configureApplicationResources(ApplicationResources applicationResources, UserInfo currentUser);

    /**
     * 9. 获取应用资源列表
     */
    List<ApplicationResources> listApplicationResources(String applicationId, String resourceType, PageDesc pageDesc);


    /**
     * 10. 删除应用资源
     * @param applicationId 应用ID
     * @param resourceId 资源ID
     */
    void deleteApplicationResource(String applicationId, String resourceId);

    /**
     * 11. 统计应用中的模块和接口信息
     */
    Map<String, Object> getApplicationStatistics(String applicationId);
}
