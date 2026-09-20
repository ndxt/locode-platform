package net.locode.platform.page.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.page.po.OneTimePage;

import java.util.List;
import java.util.Map;

/**
 * 一次性页面（生成式页面）管理服务
 *
 * 用于 IM 智能助手生成的一次性任务页面：
 *  - 个人助理：前端 agent 查找用户权限内接口，生成预填表单，用户确认提交
 *  - 群助手：前端 agent 调用平台通用能力（如问卷）生成页面
 *
 * 提交数据由前端调用 PageSchema 内绑定的业务接口处理，本服务只管理页面元数据和 isAccept 状态。
 *
 * 权限规则：所有操作均校验 creator == 当前登录用户（页面由用户前端 agent 生成，creator 即生成者）。
 */
public interface OneTimePageManager {

    /**
     * 删除本人生成的一次性页面；不删除关联消息，也不撤销页面已提交的业务。
     * @param pageId 页面ID
     * @param currentUser 当前登录用户 userCode
     */
    void deleteOneTimePage(String pageId, String currentUser);

    /**
     * 新建一次性页面（保存前端 agent 生成的 PageSchema）
     * <p>
     * creator 强制取自当前登录用户，忽略前端传入值。relEntityId 若为空则默认取 currentUser。
     * @param page 页面信息（pageContent 为 PageSchema JSON）
     * @param currentUser 当前登录用户 userCode
     * @return 保存后的页面
     */
    OneTimePage createOneTimePage(OneTimePage page, String currentUser);

    /**
     * 获取一次性页面（校验 creator == currentUser）
     * @param pageId 页面ID
     * @param currentUser 当前登录用户 userCode
     * @return 页面对象
     */
    OneTimePage getOneTimePage(String pageId, String currentUser);

    /**
     * 查询当前用户生成的页面列表（按 creator == currentUser）
     * @param params 过滤条件
     * @param pageDesc 分页参数
     * @return 页面列表
     */
    List<OneTimePage> listMyOneTimePages(Map<String, Object> params, PageDesc pageDesc);

    /**
     * 标记一次性页面为已确认（校验 creator == currentUser）
     * <p>
     * 本方法只翻转 isAccept 状态，不处理表单数据——
     * 表单数据由前端调用 PageSchema 内绑定的业务接口（DDE 接口）处理。
     * @param pageId 页面ID
     * @param currentUser 当前登录用户 userCode
     * @return 更新后的页面
     */
    OneTimePage acceptOneTimePage(String pageId, String currentUser);
}
