package net.locode.platform.specialty.po;

import com.alibaba.fastjson2.JSONArray;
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
@Table(name = "F_SPECIALTY_RELEASE")
@Schema(title = "知识发行批次")
public class SpecialtyRelease implements Serializable {
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "RELEASE_ID", length = 96)
    private String releaseId;

    @Column(name = "RELEASE_SEQ")
    private Long releaseSeq;

    @Column(name = "STATE_CODE", length = 16)
    private String stateCode;

    @Column(name = "REPO_KEY", length = 96)
    private String repoKey;

    @Column(name = "GIT_ALGORITHM", length = 8)
    private String gitAlgorithm;

    @Column(name = "PARENT_OID", length = 64)
    private String parentOid;

    @Column(name = "COMMIT_OID", length = 64)
    private String commitOid;

    @Column(name = "CATALOG_BASE_OID", length = 64)
    private String catalogBaseOid;

    @Column(name = "MANIFEST_PATH", length = 512)
    private String manifestPath;

    @Column(name = "MANIFEST_HASH", length = 32)
    private byte[] manifestHash;

    @Column(name = "ITEM_COUNT")
    private Integer itemCount;

    @Column(name = "CHANGESET_JSON")
    private JSONArray changesetJson;

    @Column(name = "CHANGESET_HASH", length = 32)
    private byte[] changesetHash;

    @Column(name = "FROZEN_INPUT_REF")
    private JSONObject frozenInputRef;

    @Column(name = "CREATED_AT")
    private Date createdAt;

    @Column(name = "CONFIRMED_AT")
    private Date confirmedAt;
}
