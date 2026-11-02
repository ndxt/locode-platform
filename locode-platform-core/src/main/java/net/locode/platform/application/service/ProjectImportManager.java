package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.system.po.UserInfo;

/** 冻结导入包持久化和显式重试；实际领域写入由独立平台事务执行。 */
public interface ProjectImportManager {
    /** Session intent has already been accepted atomically with its durable stage pointer. */
    JSONObject executeAccepted(String applicationId, ApplicationVersionOperation operation, ProjectArchivePackage archive, UserInfo user);
    JSONObject execute(String applicationId, JSONObject command, UserInfo user) throws Exception;
    JSONObject retry(String applicationId, String operationId, UserInfo user) throws Exception;
}
