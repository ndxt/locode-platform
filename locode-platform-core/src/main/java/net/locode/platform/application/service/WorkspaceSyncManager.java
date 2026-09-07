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

    JSONObject setMode(String applicationId, String mode, UserInfo currentUser);

    /**
     * 读取文件树清单（v1 同步路径）
     */
    JSONObject getFileTree(String applicationId);

    /**
     * v1 模式文件树整体回写；v2 模式拒绝（须走 commit）
     */
    JSONObject updateFileTree(String applicationId, JSONObject manifest, UserInfo currentUser);
}
