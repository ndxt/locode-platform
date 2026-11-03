package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.UserInfo;

import java.io.InputStream;

/** Persistent source, explicit database preparation, independent publication and final draft import. */
public interface ProjectImportSessionManager {
    JSONObject create(String applicationId, JSONObject command, UserInfo user) throws Exception;
    JSONArray list(String applicationId, String idempotencyKey, UserInfo user);
    JSONObject get(String applicationId, String sessionId, UserInfo user);
    JSONObject saveDecisions(String applicationId, String sessionId, JSONObject command, UserInfo user);
    JSONObject retryPublications(String applicationId, String sessionId, JSONObject command, UserInfo user);
    void preparePublicationsWithinImport(String applicationId, String operationId, UserInfo user);
    void publishImported(String applicationId, String operationId, UserInfo user);
    JSONObject designPlan(String applicationId, String sessionId, JSONObject command, UserInfo user) throws Exception;
    JSONObject design(String applicationId, String sessionId, JSONObject command, UserInfo user) throws Exception;
    JSONObject verify(String applicationId, String sessionId, JSONObject command, UserInfo user) throws Exception;
    JSONObject importPlan(String applicationId, String sessionId, JSONObject command, UserInfo user) throws Exception;
    JSONObject execute(String applicationId, String sessionId, JSONObject command, UserInfo user) throws Exception;
    JSONObject abandon(String applicationId, String sessionId, JSONObject command, UserInfo user);
    JSONObject takeOver(String applicationId, String sessionId, JSONObject command, UserInfo user);
    JSONObject restoreSource(String applicationId, String sessionId, InputStream zip, UserInfo user) throws Exception;
    JSONObject retryDesign(String applicationId, String operationId, UserInfo user) throws Exception;
    void verifyAcceptedContent(String applicationId, String operationId, UserInfo user);
}
