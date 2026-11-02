package net.locode.platform.application.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import lombok.ToString;

import java.io.Serializable;
import java.util.Date;

/** Durable orchestration; an idle session never holds the project write gate. */
@Data
@Entity
@Table(name = "F_APPLICATION_IMPORT_SESSION")
@Schema(title = "模块导入持久会话")
public class ApplicationImportSession implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id @Column(name = "SESSION_ID", length = 22) private String sessionId;
    @Column(name = "TOP_UNIT", length = 32) private String topUnit;
    @Column(name = "APPLICATION_ID", length = 32) private String applicationId;
    @Column(name = "PROJECT_IDENTITY", length = 22) private String projectIdentity;
    @Column(name = "CREATOR", length = 32) private String creator;
    @Column(name = "IDEMPOTENCY_KEY", length = 64) @JSONField(serialize = false) private String idempotencyKey;
    @Column(name = "REQUEST_FINGERPRINT", length = 64) @JSONField(serialize = false) private String requestFingerprint;
    @Column(name = "SESSION_STATE", length = 32) private String sessionState;
    @Column(name = "SESSION_REVISION") private Long sessionRevision;
    @Column(name = "CONTENT_DIGEST", length = 64) private String contentDigest;
    @Column(name = "ARTIFACT_KEY", length = 255) @JSONField(serialize = false) @ToString.Exclude private String artifactKey;
    @Column(name = "CONTEXT_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject contextJson;
    @Column(name = "PLAN_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject planJson;
    @Column(name = "RESULT_JSON") @JSONField(serialize = false) @ToString.Exclude private JSONObject resultJson;
    @Column(name = "CREATE_TIME") private Date createTime;
    @Column(name = "LAST_UPDATE_TIME") private Date lastUpdateTime;
}
