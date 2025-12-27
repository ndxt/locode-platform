package net.locode.platform.file.po;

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
@Table(name = "F_FILE_BACKUP_INFO")
@Schema(title = "备份信息表")
public class FileBackupInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "BACKUP_ID")
    @Schema(title = "备份ID")
    private String backupId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "应用系统")
    private String applicationId;

    @Column(name = "DEST_PATH")
    @Schema(title = "目标地址")
    private String destPath;

    @Column(name = "BEGIN_TIME")
    @Schema(title = "数据开始时间")
    private Date beginTime;

    @Column(name = "END_TIME")
    @Schema(title = "数据结束时间")
    private Date endTime;

    @Column(name = "CREATE_TIME")
    @Schema(title = "任务创建时间")
    private Date createTime;

    @Column(name = "COMPLETE_TIME")
    @Schema(title = "任务完成时间")
    private Date completeTime;

    @Column(name = "FILE_COUNT")
    @Schema(title = "备份文件数")
    private Integer fileCount;

    @Column(name = "SUCCESS_COUNT")
    @Schema(title = "成功备份数量")
    private Integer successCount;

    @Column(name = "ERROR_COUNT")
    @Schema(title = "备份失败数量")
    private Integer errorCount;
}
