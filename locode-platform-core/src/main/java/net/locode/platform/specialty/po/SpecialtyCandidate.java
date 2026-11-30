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
@Table(name = "F_SPECIALTY_CANDIDATE")
@Schema(title = "知识候选当前修订")
public class SpecialtyCandidate implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "CANDIDATE_ID", length = 36)
    private String candidateId;

    @Column(name = "REVISION_NO")
    private Long revisionNo;

    @Column(name = "STATUS_CODE", length = 12)
    private String statusCode;

    @Column(name = "ENTRY_ID", length = 96)
    private String entryId;

    @Column(name = "VERSION_CODE", length = 32)
    private String versionCode;

    @Column(name = "BASE_REF", length = 128)
    private String baseRef;

    @Column(name = "TITLE_TEXT")
    private String titleText;

    @Column(name = "CONTENT_HASH", length = 32)
    private byte[] contentHash;

    @Column(name = "EVIDENCE_ID", length = 96)
    private String evidenceId;

    @Column(name = "ALLOW_EXTERNAL_AGENT")
    private Integer allowExternalAgent;

    @Column(name = "SNAPSHOT_REF")
    private JSONObject snapshotRef;

    @Column(name = "UPDATED_AT")
    private Date updatedAt;
}
