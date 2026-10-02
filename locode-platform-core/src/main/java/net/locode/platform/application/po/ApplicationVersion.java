package net.locode.platform.application.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_application_version")
@Schema(title = "应用版本")
public class ApplicationVersion implements Serializable {
    private static final long serialVersionUID = 1L;
    public enum ReleaseState { PREPARING, SYNC_PENDING, RELEASED, FAILED }

    @Id
    @Column(name = "APP_VERSION_ID", length = 32)
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Schema(title = "版本id", description = "版本id")
    private String appVersionId;

    @Column(name = "APPLICATION_ID", length = 32)
    @Schema(title = "关联的应用", description = "关联的应用")
    private String applicationId;

    @Column(name = "TOP_UNIT", length = 32)
    private String topUnit;

    @Column(name = "PROJECT_IDENTITY", length = 22)
    private String projectIdentity;

    @Column(name = "VERSION_LABEL", length = 200)
    @Schema(title = "版本标签", description = "版本标签")
    private String versionLabel;

    @Column(name = "FORMAT_VERSION")
    private Integer formatVersion;

    @Column(name = "CONTENT_DIGEST", length = 64)
    private String contentDigest;

    @Column(name = "REPOSITORY_KEY", length = 64)
    private String repositoryKey;

    @Column(name = "GIT_COMMIT_ID", length = 64)
    @Schema(title = "git提交标签")
    private String gitCommitId;

    @Column(name = "TAG_NAME", length = 255)
    private String tagName;

    @Column(name = "TAG_OBJECT_ID", length = 64)
    private String tagObjectId;

    @Column(name = "RELEASE_STATE", length = 16)
    private String releaseState;

    @Column(name = "OPERATION_ID", length = 22)
    private String operationId;

    @Column(name = "NOTE_INFO", length = 2000)
    @Schema(title = "备注信息", description = "备注信息")
    private String noteInfo;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建日期", description = "创建日期")
    private Date createTime;

    @Column(name = "CREATOR", length = 32)
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "RELEASE_TIME")
    private Date releaseTime;
}
