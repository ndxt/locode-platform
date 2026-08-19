package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.RoleRelegate;

import java.util.List;
import java.util.Map;

/**
 * 流程任务委托服务（从 FlowTaskManager 拆分）：角色委托记录的 CRUD、批量按模块委托、
 * 有效性切换与查询。方法体迁移自 FlowTaskManagerImpl。
 */
public interface RoleRelegateService {

    /**
     * 新建角色委托记录（自动补默认值与最后更新时间）。
     */
    void saveRelegate(RoleRelegate roleRelegate);

    /**
     * 更新角色委托记录（先做租户校验，再按指定字段更新）。
     */
    void updateRelegate(RoleRelegate roleRelegate);

    /**
     * 分页查询当前用户的委托列表，并补全单位、角色名称。
     */
    JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 分页查询角色委托记录（需指定租户）。
     */
    List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 校验受托人是否被委托人委托（含租户、机构、角色匹配与有效期/启用状态过滤）。
     * 供任务归属解析（FlowAssigneeResolver）判断"代办理"关系使用。
     *
     * @param topUnit     租户
     * @param grantorUser 委托人（节点当前属主）
     * @param granteeUser 受托人（实际办理人）
     * @param unitCode    机构（可参与匹配）
     * @param roleCode    角色（可参与匹配）
     * @return 匹配的有效委托记录数，大于 0 表示存在有效委托
     */
    int checkGrantee(String topUnit, String grantorUser, String granteeUser,
                     String unitCode, String roleCode);

    /**
     * 按租户删除指定委托记录（带租户归属校验）。
     */
    void deleteRoleRelegate(String topUnit, String relegateNo);

    /**
     * 切换委托记录的有效状态。
     */
    void changeRelegateValid(RoleRelegate roleRelegate);

    /**
     * 按模块批量委托：relateType 为 "all" 时全量委托，否则按 moduleIds 逐条新增。
     */
    void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds);

    /**
     * 按委托编号获取委托记录。
     */
    RoleRelegate getRoleRelegateById(String relegateNo);
}
