package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.system.po.UserInfo;

/** 只读导入选择和实际目标证明；不创建领域对象或来源映射。 */
public interface ProjectImportPlanManager {
    JSONObject plan(String applicationId, JSONObject command, UserInfo user);
    JSONObject planArchive(String applicationId, JSONObject command, ProjectArchivePackage archive, UserInfo user);
    JSONObject planArchivePrepared(String applicationId, JSONObject command, ProjectArchivePackage archive,
                                  com.alibaba.fastjson2.JSONArray preparedBindings, UserInfo user);
    FrozenPlan getFrozenPlan(String applicationId, String planId, String fingerprint, UserInfo user);
}
