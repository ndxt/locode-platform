package net.locode.platform.application.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseMapData;
import net.locode.platform.system.po.UserInfo;

import java.util.Map;

/**
 * 应用管理服务接口
 * 定义应用相关的业务操作接口
 */
public interface ApplicationManager {
    
    /**
     * 根据应用ID获取应用信息
     */
    ApplicationInfo getApplicationInfoById(String applicationId);

    /**
     * 1. 创建应用，同时要创建 用户组、文件库、文件库的根目录、静态资源目录、开发文件目录、应用附件目录
     */
    String createApplication(ApplicationInfo applicationInfo, UserInfo currentUser);

    /**
     * 2. 修改应用基本信息
     */
    void updateApplicationInfo(String applicationId, ApplicationInfo applicationInfo, UserInfo currentUser);

    /**
     * 3. 删除应用
     */
    void deleteApplication(String applicationId, UserInfo currentUser);

    /**
     * 4. 获取应用列表
     */
    ResponseMapData listApplications(String topUnit, PageDesc pageDesc, Map<String, Object> filterParams);

    /**
     * 6. 修改应用前端相关配置信息
     */
    void updateApplicationFrontendConfig(String applicationId, String frontendConfig, UserInfo currentUser);

    /**
     * 7. 更换应用负责人（项目经理）
     */
    void changeApplicationManager(String applicationId, String newManagerId, UserInfo currentUser);

    /**
     * 8. 配置项目资源（不包括国际化资源）
     */
    void configureApplicationResources(String applicationId, ApplicationResources applicationResources, UserInfo currentUser);

    /**
     * 9. 获取应用资源列表
     */
    ResponseMapData getApplicationResources(String applicationId, PageDesc pageDesc);

    /**
     * 10. 统计应用中的模块和接口信息
     */
    ResponseData getApplicationStatistics(String applicationId);

}
