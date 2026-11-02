package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

/** Explicit same-project Git ref synchronization; never applies platform drafts. */
public interface ProjectGitSyncManager {
    JSONObject plan(String appId, JSONObject request, UserInfo user) throws Exception;
    JSONObject execute(String appId, JSONObject command, UserInfo user) throws Exception;
    JSONObject retry(String appId, String operationId, UserInfo user) throws Exception;
}
