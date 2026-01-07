package net.locode.platform.dde.service;

import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * API管理服务接口
 */
public interface OptApiInfoManager {

    OptApiInfo getOptApiInfo(String optApiId);

    Date getApiPublishTime(String optApiId);

    OptApiDraft getOptApiDraft(String optApiId);

    /**
     * 新建API草稿
     * @param apiDraft API草稿信息
     * @return 保存后的API草稿
     */
    OptApiDraft createOptApiDraft(OptApiDraft apiDraft);

    /**
     * 保存草稿（新建或更新）
     * @param apiDraft API草稿信息
     * @return 保存后的API草稿
     */
    OptApiDraft saveOptApiDraft(OptApiDraft apiDraft);

    /**
     * 修改草稿
     * @param apiDraft API草稿信息
     * @return 更新后的API草稿
     */
    OptApiDraft updateOptApiDraft(OptApiDraft apiDraft);

    /**
     * 删除草稿
     * @param optApiId API ID
     */
    void deleteOptApiDraft(String optApiId);

    /**
     * 发布草稿（将OptApiDraft转换为OptApiInfo）
     * @param optApiId API草稿ID
     * @param optUser 操作人
     * @return 发布后的API定义
     */
    OptApiInfo publishOptApiDraft(String optApiId, String optUser);

    /**
     * 根据应用ID查询API草稿列表
     * @param applicationId 应用ID
     * @return API草稿列表
     */
    List<OptApiDraft> listOptApiDraftsByApplication(String applicationId);

    /**
     * 根据模块ID查询API草稿列表
     * @param moduleId 模块ID
     * @return API草稿列表
     */
    List<OptApiDraft> listOptApiDraftsByModule(String moduleId);

    /**
     * 条件查询API草稿
     * @param filterMap 查询条件
     * @return API草稿列表
     */
    List<OptApiDraft> listOptApiDrafts(Map<String, Object> filterMap);

    /**
     * 根据应用ID查询API定义列表
     * @param applicationId 应用ID
     * @return API定义列表
     */
    List<OptApiInfo> listOptApiInfosByApplication(String applicationId);

    /**
     * 根据模块ID查询API定义列表
     * @param moduleId 模块ID
     * @return API定义列表
     */
    List<OptApiInfo> listOptApiInfosByModule(String moduleId);

    /**
     * 条件查询API定义
     * @param filterMap 查询条件
     * @return API定义列表
     */
    List<OptApiInfo> listOptApiInfos(Map<String, Object> filterMap);
}
