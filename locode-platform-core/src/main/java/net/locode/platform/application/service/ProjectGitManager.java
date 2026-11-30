package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

public interface ProjectGitManager {
    JSONObject status(String appId, UserInfo user) throws Exception;
    JSONArray commits(String appId, int count, UserInfo user) throws Exception;
    JSONObject objectHistory(String appId, String kind, String sourceId, int count, UserInfo user) throws Exception;
    JSONObject objectCurrent(String appId, String kind, String sourceId, UserInfo user);
    JSONObject commitObject(String appId, JSONObject command, UserInfo user) throws Exception;
    JSONObject commit(String appId, String commitId, UserInfo user) throws Exception;
    byte[] commitArchive(String appId, String commitId, UserInfo user) throws Exception;
    String file(String appId, String commitId, String path, UserInfo user) throws Exception;
    JSONArray diff(String appId, String oldCommit, String newCommit, UserInfo user) throws Exception;
    JSONObject snapshotPlan(String appId, UserInfo user) throws Exception;
    byte[] snapshotPlanArchive(String appId, String planId, UserInfo user) throws Exception;
    JSONObject snapshot(String appId, JSONObject command, UserInfo user) throws Exception;
    JSONObject retrySnapshot(String appId, String operationId, UserInfo user) throws Exception;
}
