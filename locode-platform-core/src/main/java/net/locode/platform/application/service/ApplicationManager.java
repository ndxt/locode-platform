package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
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
     * 根据应用ID获取应用运行时信息
     */
    ApplicationInfo getAppRunningInfoById(String applicationId);
    /**
     * 1. 创建应用，同时要创建 用户组、文件库、文件库的根目录、静态资源目录、开发文件目录、应用附件目录
     * 创建应用时可以指定一个应用ID，作为应用的路由
     */
    String createApplication(ApplicationInfo applicationInfo, UserInfo currentUser);

    /**
     * 2. 修改应用基本信息
     */
    void updateApplicationInfo(ApplicationInfo applicationInfo, UserInfo currentUser);

    /**
     * 3. 删除应用
     */
    void deleteApplication(String applicationId, UserInfo currentUser);

    /**
     * 获取删除应用前的影响摘要。
     */
    Map<String, Object> getApplicationDeletionPreview(String applicationId);

    /**
     * 4. 获取应用列表
     */
    JSONArray listApplications(String topUnit, PageDesc pageDesc, Map<String, Object> filterParams);

    /**
     * 6. 修改应用前端相关配置信息
     */
    void updateApplicationFrontendConfig(String applicationId, String frontendConfig, UserInfo currentUser);

    /**
     * 7. 更换应用负责人（项目经理）
     */
    boolean changeApplicationManager(String applicationId, String newManagerId, UserInfo currentUser);

    /**
     * 检查应用是否存在并验证用户权限
     * @param applicationId 应用ID
     * @param userCode 用户代码
     * //return 应用信息
     * @throws com.centit.support.common.ObjectException 如果应用不存在或用户无权限
     */
    void checkApplicationDeveloper(String applicationId, String userCode);

    /**
     * 检查应用是否存在并验证用户权限
     * @param application 应用ID
     * @param userCode 用户代码
     * //return 应用信息
     * @throws com.centit.support.common.ObjectException 如果应用不存在或用户无权限
     */
    void checkApplicationDeveloper(ApplicationInfo application, String userCode);

    /**
     * 获取应用的数据服务资源列表
     * @param applicationId 应用ID
     * @param pageDesc 分页信息
     * @return 数据服务资源列表
     */
    JSONArray listApplicationDataServices(String applicationId, String resourceType, PageDesc pageDesc);

    /**
     * 获取应用的数据字典资源列表
     * @param applicationId 应用ID
     * @param pageDesc 分页信息
     * @return 数据字典资源列表
     */
    JSONArray listApplicationDataCatalogs(String applicationId, PageDesc pageDesc);

    /**
     * 获取应用的规则引擎资源列表
     * @param applicationId 应用ID
     * @param pageDesc 分页信息
     * @return 规则引擎资源列表
     */
    JSONArray listApplicationDataCheckRules(String applicationId, PageDesc pageDesc);

    /**
     * 获取应用的权限表达式资源列表
     * @param applicationId 应用ID
     * @param pageDesc 分页信息
     * @return 权限表达式资源列表
     */
    JSONArray listApplicationRoleFormulas(String applicationId, PageDesc pageDesc);

    /**
     * 获取应用需求描述
     * @param applicationId 应用ID
     * @return 需求描述
     */
    String getApplicationRequirementDesc(String applicationId);

    /**
     * 更新应用需求描述
     * @param applicationId 应用信息
     * @param requirementDesc 需求描述
     * @param currentUser 当前用户
     */
    void updateApplicationRequirementDesc(String applicationId, String requirementDesc, UserInfo currentUser);


}
