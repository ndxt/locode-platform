package net.locode.platform.page.service;

import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 页面管理服务接口
 */
public interface PageDefineManager {

    /**
     * 新建页面草稿
     * @param pageDraft 页面草稿信息
     * @return 保存后的页面草稿
     */
    PageDraft createPageDraft(PageDraft pageDraft);

    /**
     * 保存草稿（新建或更新）
     * @param pageDraft 页面草稿信息
     * @return 保存后的页面草稿
     */
    PageDraft savePageDraft(PageDraft pageDraft);

    /**
     * 修改草稿
     * @param pageDraft 页面草稿信息
     * @return 更新后的页面草稿
     */
    PageDraft updatePageDraft(PageDraft pageDraft);

    /**
     * 将流程移入回收站
     * @param pageId 页面ID
     */
    void moveToRecycleBin(String pageId);

    /**
     * 从回收站张恢复流程
     * @param pageId 页面ID
     */
    void recoverFromRecycleBin(String pageId);

    /**
     * 清空回收站，永久删除应用下的流程
     * @param applicationId 应用ID
     * @param pageIds 页面IDS
     */
    void deleteFromRecycleBin(String applicationId, Set<String> pageIds);

    /**
     * 发布草稿（将PageDraft转换为PageDefine）
     * @param pageId 页面草稿ID
     * @param optUser 操作人
     * @return 发布后的页面定义
     */
    PageDefine publishPageDraft(String pageId, String optUser);

    /**
     * 根据ID获取页面草稿
     * @param pageId 页面ID
     * @return 页面草稿
     */
    PageDraft getPageDraft(String pageId);

    /**
     * 根据模块ID查询页面草稿列表
     * @param moduleId 模块ID
     * @return 页面草稿列表
     */
    List<PageDraft> listPageDraftsByModule(String moduleId);

    /**
     * 条件查询页面草稿
     * @param filterMap 查询条件
     * @return 页面草稿列表
     */
    List<PageDraft> listPageDrafts(Map<String, Object> filterMap);

    /**
     * 根据ID获取页面定义
     * @param pageId 页面ID
     * @return 页面定义
     */
    PageDefine getPageDefine(String pageId);

}
