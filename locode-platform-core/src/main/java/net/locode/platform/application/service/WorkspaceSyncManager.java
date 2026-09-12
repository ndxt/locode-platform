package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.system.po.UserInfo;

public interface WorkspaceSyncManager {
    JSONObject getSnapshot(String applicationId);

    JSONObject getChanges(String applicationId, String sinceRevision);

    JSONObject getContents(String applicationId, JSONArray items);

    JSONObject commit(String applicationId, WorkspaceSyncCommitCommand command, UserInfo currentUser);

    /** 仅供离线导入在同一事务内提交完整目录和全部草稿，不暴露为 HTTP 接口。 */
    JSONObject commitArchive(String applicationId, WorkspaceSyncCommitCommand command, UserInfo currentUser);

}
