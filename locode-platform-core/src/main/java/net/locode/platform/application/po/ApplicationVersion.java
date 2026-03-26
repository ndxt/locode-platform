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

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_application_version")
@Schema(title = "应用版本")
public class ApplicationVersion implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APP_VERSION_ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Schema(title = "版本id", description = "版本id")
    private String appVersionId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "关联的应用", description = "关联的应用")
    private String applicationId;

    @Column(name = "VERSION_LABEL")
    @Schema(title = "版本标签", description = "版本标签")
    private String versionLabel;

    @Column(name = "SOURCE_TYPE")
    @Schema(title = "源头类别", description = "L : locode 平台  G：git仓库")
    private String sourceType;

    @Column(name = "VERSION_TYPE")
    @Schema(title = "版本（备份）类别", description = "D ： drift 开发版本 P：published 发布版本")
    private String versionType;

    @Column(name = "GIT_COMMIT_ID")
    @Schema(title = "git提交标签")
    private String gitCommitId;

    @Column(name = "BACKUP_FILE_PATH")
    @Schema(title = "备份文件路径", description = "备份文件路径")
    private String backupFilePath;

    @Column(name = "NOTE_INFO")
    @Schema(title = "备注信息", description = "备注信息")
    private String noteInfo;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建日期", description = "创建日期")
    private Date createTime;

    @Column(name = "CREATOR")
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "MERGE_STATUS")
    @Schema(title = "合并状态", description = "合并状态")
    private String mergeStatus;

    @Column(name = "MERGE_TIME")
    @Schema(title = "合并时间", description = "合并时间")
    private Date mergeTime;
}
