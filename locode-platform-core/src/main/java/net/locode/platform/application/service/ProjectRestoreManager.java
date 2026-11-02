package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

/** 固定同项目开发SHA或已核验发布版本及原生包；平台事务后只继续原恢复结果的Git提交。 */
public interface ProjectRestoreManager {
    JSONObject plan(String applicationId, String sourceCommitId, UserInfo user) throws Exception;
    JSONObject planRelease(String applicationId, String versionId, UserInfo user) throws Exception;
    JSONObject execute(String applicationId, JSONObject command, UserInfo user) throws Exception;
    JSONObject retry(String applicationId, String operationId, UserInfo user) throws Exception;
}
