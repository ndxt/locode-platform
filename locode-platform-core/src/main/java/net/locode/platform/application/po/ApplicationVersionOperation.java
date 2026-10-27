package net.locode.platform.application.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import lombok.ToString;

import java.io.Serializable;
import java.util.Date;

/** Durable intent and evidence. No worker, lease, command payload or credential belongs here. */
@Data
@Entity
@Table(name = "F_APPLICATION_VERSION_OPERATION")
@Schema(title = "项目版本操作记录")
public class ApplicationVersionOperation implements Serializable {
    private static final long serialVersionUID = 1L;
    public enum Type { SNAPSHOT, RESTORE, RELEASE, IMPORT, GIT_SYNC }
    public enum State { RUNNING, NEEDS_REVIEW, FAILED, SUCCEEDED, ABANDONED }
    public enum Phase { PREPARED, ARTIFACT_READY, DB_APPLIED, LOCAL_COMMITTED, TAG_CREATED, BRANCH_PUSHED, TAG_PUSHED, REMOTE_VERIFIED, COMPLETED }

    @Id @Column(name = "OPERATION_ID", length = 22) @ValueGenerator(strategy = GeneratorType.UUID22)
    private String operationId;
    @Column(name = "TOP_UNIT", length = 32) private String topUnit;
    @Column(name = "APPLICATION_ID", length = 32) private String applicationId;
    @Column(name = "PROJECT_IDENTITY", length = 22) private String projectIdentity;
    @Column(name = "OPERATION_TYPE", length = 16) private String operationType;
    @Column(name = "IDEMPOTENCY_KEY", length = 64) @JSONField(serialize = false) private String idempotencyKey;
    @Column(name = "REQUEST_FINGERPRINT", length = 64) @JSONField(serialize = false) private String requestFingerprint;
    @Column(name = "OPERATION_STATE", length = 16) private String operationState;
    @Column(name = "OPERATION_PHASE", length = 32) private String operationPhase;
    @Column(name = "EXPECTED_REVISION") @JSONField(serializeFeatures = JSONWriter.Feature.WriteLongAsString) private Long expectedRevision;
    @Column(name = "EXPECTED_GENERATION") @JSONField(serializeFeatures = JSONWriter.Feature.WriteLongAsString) private Long expectedGeneration;
    @Column(name = "EXPECTED_HEAD", length = 64) private String expectedHead;
    @Column(name = "CONTENT_DIGEST", length = 64) private String contentDigest;
    @Column(name = "ARTIFACT_KEY", length = 255) @JSONField(serialize = false) @ToString.Exclude private String artifactKey;
    @Column(name = "PROTECTION_ARTIFACT_KEY", length = 255) @JSONField(serialize = false) @ToString.Exclude private String protectionArtifactKey;
    @Column(name = "FROZEN_INPUT_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject frozenInputJson;
    @Column(name = "CHECKPOINT_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject checkpointJson;
    @Column(name = "RESULT_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject resultJson;
    @Column(name = "ERROR_CODE", length = 64) private String errorCode;
    @Column(name = "ERROR_DETAIL", length = 2000) private String errorDetail;
    @Column(name = "CREATE_TIME") private Date createTime;
    @Column(name = "LAST_UPDATE_TIME") private Date lastUpdateTime;
    @Column(name = "CREATOR", length = 32) private String creator;
    @Column(name = "LAST_OPERATOR", length = 32) private String lastOperator;

    @JSONField(serialize = false) public Type getType() { return Type.valueOf(operationType); }
    @JSONField(serialize = false) public State getState() { return State.valueOf(operationState); }
    @JSONField(serialize = false) public Phase getPhase() { return Phase.valueOf(operationPhase); }
}
