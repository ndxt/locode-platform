package net.locode.platform.specialty.po;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.util.Date;

@Getter
@Setter
@Entity
@Table(name = "F_SPECIALTY_OPERATION")
@Schema(title = "永久维护操作回执")
public class SpecialtyOperation implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "OPERATION_ID", length = 96)
    private String operationId;

    @Column(name = "ACTION_CODE", length = 48)
    private String actionCode;

    @Column(name = "ACTOR_CODE", length = 32)
    private String actorCode;

    @Column(name = "CHANNEL_CODE", length = 8)
    private String channelCode;

    @Column(name = "REQUEST_HASH", length = 32)
    private byte[] requestHash;

    @Column(name = "INPUT_REF")
    private JSONObject inputRef;

    @Column(name = "STATE_CODE", length = 16)
    private String stateCode;

    @Column(name = "RELEASE_ID", length = 96)
    private String releaseId;

    @Column(name = "CANDIDATE_ID", length = 36)
    private String candidateId;

    @Column(name = "RESULT_REVISION")
    private Long resultRevision;

    @Column(name = "SNAPSHOT_EXTERNAL_OK")
    private Integer snapshotExternalOk;

    @Column(name = "RESULT_JSON")
    private JSONObject resultJson;

    @Column(name = "ERROR_DETAIL")
    private JSONObject errorDetail;

    @Column(name = "CREATED_AT")
    private Date createdAt;

    @Column(name = "FINISHED_AT")
    private Date finishedAt;
}
