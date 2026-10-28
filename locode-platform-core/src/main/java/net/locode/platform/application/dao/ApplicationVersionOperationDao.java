package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.application.po.ApplicationVersionOperation;
import org.springframework.stereotype.Repository;

import java.util.Date;
import java.util.List;

@Repository("applicationVersionOperationDao")
public class ApplicationVersionOperationDao extends BaseDaoImpl<ApplicationVersionOperation, String> {
    public ApplicationVersionOperation findByKey(String topUnit, String appId, String key, boolean forUpdate) {
        List<ApplicationVersionOperation> values = listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION "
            + "where TOP_UNIT=? and APPLICATION_ID=? and IDEMPOTENCY_KEY=?" + (forUpdate ? " for update" : ""), new Object[]{topUnit, appId, key});
        return values == null || values.isEmpty() ? null : values.get(0);
    }

    public ApplicationVersionOperation findForUpdate(String id) {
        List<ApplicationVersionOperation> values = listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION where OPERATION_ID=? for update", new Object[]{id});
        return values == null || values.isEmpty() ? null : values.get(0);
    }

    public List<ApplicationVersionOperation> listPending(String tenant, String app, String identity) {
        return listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION where TOP_UNIT=? and APPLICATION_ID=? "
                + "and PROJECT_IDENTITY=? and OPERATION_STATE not in ('SUCCEEDED','ABANDONED') order by CREATE_TIME,OPERATION_ID",
                new Object[]{tenant, app, identity});
    }

    public int insertIntent(ApplicationVersionOperation operation) {
        return DatabaseOptUtils.doExecuteSql(this, "insert into F_APPLICATION_VERSION_OPERATION "
            + "(OPERATION_ID,TOP_UNIT,APPLICATION_ID,PROJECT_IDENTITY,OPERATION_TYPE,IDEMPOTENCY_KEY,REQUEST_FINGERPRINT,"
            + "OPERATION_STATE,OPERATION_PHASE,EXPECTED_REVISION,EXPECTED_GENERATION,EXPECTED_HEAD,FROZEN_INPUT_JSON,CHECKPOINT_JSON,CREATE_TIME,LAST_UPDATE_TIME,CREATOR,LAST_OPERATOR) "
            + "values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", new Object[]{operation.getOperationId(), operation.getTopUnit(), operation.getApplicationId(), operation.getProjectIdentity(),
                operation.getOperationType(), operation.getIdempotencyKey(), operation.getRequestFingerprint(), operation.getOperationState(), operation.getOperationPhase(),
                operation.getExpectedRevision(), operation.getExpectedGeneration(), operation.getExpectedHead(), text(operation.getFrozenInputJson()), text(operation.getCheckpointJson()),
                operation.getCreateTime(), operation.getLastUpdateTime(), operation.getCreator(), operation.getLastOperator()});
    }

    /** The manager merges evidence under a row lock; SQL repeats state/phase and full scope CAS. */
    public int compareAndSet(ApplicationVersionOperation operation, String expectedState, String expectedPhase) {
        return DatabaseOptUtils.doExecuteSql(this, "update F_APPLICATION_VERSION_OPERATION set OPERATION_STATE=?,OPERATION_PHASE=?,"
            + "CONTENT_DIGEST=?,ARTIFACT_KEY=?,PROTECTION_ARTIFACT_KEY=?,CHECKPOINT_JSON=?,RESULT_JSON=?,ERROR_CODE=?,ERROR_DETAIL=?,LAST_UPDATE_TIME=?,LAST_OPERATOR=? "
            + "where OPERATION_ID=? and TOP_UNIT=? and APPLICATION_ID=? and PROJECT_IDENTITY=? and OPERATION_STATE=? and OPERATION_PHASE=?", new Object[]{
                operation.getOperationState(), operation.getOperationPhase(), operation.getContentDigest(), operation.getArtifactKey(), operation.getProtectionArtifactKey(),
                text(operation.getCheckpointJson()), text(operation.getResultJson()), operation.getErrorCode(), operation.getErrorDetail(), operation.getLastUpdateTime(), operation.getLastOperator(),
                operation.getOperationId(), operation.getTopUnit(), operation.getApplicationId(), operation.getProjectIdentity(), expectedState, expectedPhase});
    }

    public void assertSchemaAvailable() {
        DatabaseOptUtils.listObjectsBySql(this, "select OPERATION_ID,TOP_UNIT,APPLICATION_ID,PROJECT_IDENTITY,OPERATION_TYPE,IDEMPOTENCY_KEY,REQUEST_FINGERPRINT,"
            + "OPERATION_STATE,OPERATION_PHASE,EXPECTED_REVISION,EXPECTED_GENERATION,EXPECTED_HEAD,CONTENT_DIGEST,ARTIFACT_KEY,PROTECTION_ARTIFACT_KEY,"
            + "FROZEN_INPUT_JSON,CHECKPOINT_JSON,RESULT_JSON,ERROR_CODE,ERROR_DETAIL,CREATE_TIME,LAST_UPDATE_TIME,CREATOR,LAST_OPERATOR "
            + "from F_APPLICATION_VERSION_OPERATION where 1=0", new Object[]{});
    }

    public int markInterruptedRunning(Date now, String detail) {
        return DatabaseOptUtils.doExecuteSql(this, "update F_APPLICATION_VERSION_OPERATION set OPERATION_STATE='NEEDS_REVIEW',"
            + "ERROR_CODE='PROCESS_INTERRUPTED',ERROR_DETAIL=?,LAST_UPDATE_TIME=? where OPERATION_STATE='RUNNING'", new Object[]{detail, now});
    }

    private static String text(JSONObject value) { return value == null ? null : JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue); }
}
