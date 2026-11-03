package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.system.po.UserInfo;

public interface ApplicationVersionOperationManager {
    OperationBeginResult begin(String appId, ApplicationVersionOperation.Type type, String key, String fingerprint,
                               String expectedRevision, String expectedGeneration, JSONObject frozenInput, UserInfo user);
    OperationBeginResult beginInTransaction(String appId, ApplicationVersionOperation.Type type, String key, String fingerprint,
                               String expectedRevision, String expectedGeneration, JSONObject frozenInput, UserInfo user);
    JSONObject getOperation(String appId, String operationId, UserInfo user);
    JSONObject getByIdempotency(String appId, String key, UserInfo user);
    ApplicationVersionOperation getInternal(String appId, String operationId, UserInfo user);
    ApplicationVersionOperation getForUpdate(String appId, String operationId, UserInfo user);
    JSONArray listPending(String appId, UserInfo user);
    JSONObject resolveUnaccepted(String appId, JSONObject tracking, UserInfo user);
    JSONObject reconcile(String appId, String operationId, JSONObject command, UserInfo user);
    JSONObject takeOver(String appId, String operationId, JSONObject command, UserInfo user);
    JSONObject resetTracking(String appId, JSONObject command, UserInfo user);
    ApplicationVersionOperation getInternalByIdempotency(String appId, String key, UserInfo user);
    ApplicationVersionOperation recordPhase(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase,
        ApplicationVersionOperation.Phase nextPhase, JSONObject checkpoint, String artifactKey,
        String protectionArtifactKey, String contentDigest, UserInfo user);
    ApplicationVersionOperation recordDbApplied(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase,
        JSONObject checkpoint, JSONObject result, UserInfo user);
    ApplicationVersionOperation markSucceeded(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase, JSONObject result, UserInfo user);
    ApplicationVersionOperation markSucceededInTransaction(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase, JSONObject result, UserInfo user);
    ApplicationVersionOperation markFailed(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase, String errorCode, String safeDetail, UserInfo user);
    ApplicationVersionOperation markNeedsReview(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase, String errorCode, String safeDetail, UserInfo user);
    ApplicationVersionOperation retry(String appId, String operationId, ApplicationVersionOperation.Phase expectedPhase, UserInfo user);
    JSONObject abandonGitSync(String appId, String operationId, JSONObject command, UserInfo user);
    JSONObject abandonManualGitSync(String appId, String operationId, JSONObject command, UserInfo user);
    int recoverInterruptedOperations();
}
