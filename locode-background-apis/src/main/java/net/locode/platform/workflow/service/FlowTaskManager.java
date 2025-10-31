package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.RoleRelegate;

import java.util.List;
import java.util.Map;

/**
 * @author liu_cc
 * @create 2021-05-24 16:26
 */
public interface FlowTaskManager {
    void saveRelegate(RoleRelegate roleRelegate);

    void updateRelegate(RoleRelegate roleRelegate);

    JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc);

    List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc);

    void deleteRoleRelegate(String relegateNo);

    void changeRelegateValid(RoleRelegate roleRelegate);

    void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds);
}
