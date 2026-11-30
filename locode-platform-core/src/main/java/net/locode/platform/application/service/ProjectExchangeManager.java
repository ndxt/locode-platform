package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.system.po.UserInfo;

public interface ProjectExchangeManager {
    JSONObject exportSources(String appId, String sourceType, String versionId, UserInfo user) throws Exception;
    JSONObject exportPlan(String appId, JSONObject request, UserInfo user) throws Exception;
    byte[] download(String appId, String planId, UserInfo user) throws Exception;
    JSONObject upload(String appId, byte[] bytes, UserInfo user) throws Exception;
    JSONObject registerUpload(String appId, ProjectArchivePackage archive, UserInfo user);
    ProjectArchivePackage uploadedArchive(String appId, String uploadId, UserInfo user);
}
