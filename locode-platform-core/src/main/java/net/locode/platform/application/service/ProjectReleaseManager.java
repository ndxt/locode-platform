package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.system.po.UserInfo;

public interface ProjectReleaseManager {
    JSONObject plan(String appId, UserInfo user) throws Exception;
    byte[] downloadPlan(String appId, String planId, UserInfo user) throws Exception;
    JSONObject execute(String appId, JSONObject request, UserInfo user) throws Exception;
    JSONObject retry(String appId, String operationId, UserInfo user) throws Exception;
    JSONArray list(String appId, int limit, UserInfo user);
    JSONObject get(String appId, String versionId, UserInfo user);
    ProjectArchivePackage getReleasedArchive(String appId, String versionId, UserInfo user) throws Exception;
}
