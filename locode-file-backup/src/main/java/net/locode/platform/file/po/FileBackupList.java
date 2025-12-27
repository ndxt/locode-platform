package net.locode.platform.file.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Entity
@Table(name = "F_FILE_BACKUP_LIST")
@Schema(title = "备份文件列表")
public class FileBackupList implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "BACKUP_ID")
    @Schema(title = "备份ID")
    private String backupId;

    @Id
    @Column(name = "FILE_ID")
    @Schema(title = "文件ID")
    private String fileId;

    @Column(name = "BACKUP_STATUS")
    @Schema(title = "状态")
    private String backupStatus;
}
