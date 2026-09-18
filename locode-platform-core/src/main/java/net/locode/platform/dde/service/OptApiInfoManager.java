package net.locode.platform.dde.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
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
     * 将流程移入回收站
     * @param optApiId API ID
     */
    void moveToRecycleBin(String optApiId);

    /**
     * 从回收站张恢复流程
     * @param optApiId API ID
     */
    void recoverFromRecycleBin(String optApiId);

    /**
     * 清空回收站，永久删除应用下的流程
     * @param applicationId 应用ID
     * @param optApiIds API ID
     */
    void deleteFromRecycleBin(String applicationId, List<String> optApiIds);

    /**
     * 发布草稿（将OptApiDraft转换为OptApiInfo）
     * @param optApiId API草稿ID
     * @param optUser 操作人
     * @return 发布后的API定义
     */
    OptApiInfo publishOptApiDraft(String optApiId, String optUser);

    OptApiInfo publishOptApiDraft(String optApiId, String optUser, String expectedDraftDigest);

    List<net.locode.platform.dde.dto.ApiPublicationStatus> listPublicationStatus(String applicationId);

    /**
     * 根据模块ID查询API草稿列表
     * @param moduleId 模块ID
     * @return API草稿列表
     */
    List<OptApiDraft> listOptApiDraftsByModule(String moduleId);

    /**
     * 条件查询API草稿
     * @param filterMap 查询条件
     * @param pageDesc 分页信息
     * @return API草稿列表
     */
    List<OptApiDraft> listOptApiDrafts(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 构建租户下面全局的API树
     *  顶层为应用，节点模块树
     * @param topUnit 租户
     * @return API树
     */
    JSONArray listPermissionInventory(String applicationId);

    JSONArray listTopUntOptApiTrees(String topUnit);
}
