package net.locode.platform.page.service;

import net.locode.platform.page.po.OneTimePage;

import java.util.List;

/**
 * 一次性页面（生成式页面）管理服务
 *
 * 用于 IM 智能助手生成的一次性任务页面：
 *  - 个人助理：机器人查找用户权限内接口，生成预填表单，用户确认提交
 *  - 群助手：机器人调用平台通用能力（如问卷）生成页面
 *
 * 提交数据由前端调用 PageSchema 内绑定的业务接口处理，本服务只管理页面元数据和 isAccept 状态。
 */
public interface OneTimePageManager {

    /**
     * 新建一次性页面
     * @param page 页面信息（pageContent 为 PageSchema JSON）
     * @return 保存后的页面
     */
    OneTimePage createOneTimePage(OneTimePage page);

    /**
     * 获取一次性页面
     * @param pageId 页面ID
     * @return 页面对象
     */
    OneTimePage getOneTimePage(String pageId);

    /**
     * 查询某发起人的一次性页面列表（我发起的）
     * @param relEntityId 发起人 userCode
     * @return 页面列表
     */
    List<OneTimePage> listByRelEntityId(String relEntityId);

    /**
     * 标记一次性页面为已确认（提交人确认提交）
     * <p>
     * 注意：本方法只翻转 isAccept 状态，不处理表单数据——
     * 表单数据由前端调用 PageSchema 内绑定的业务接口（DDE 接口）处理。
     * @param pageId 页面ID
     * @return 更新后的页面
     */
    OneTimePage acceptOneTimePage(String pageId);
}
