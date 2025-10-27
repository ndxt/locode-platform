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
@Table(name = "F_FILE_DOWNLOAD_AUTH")
@Schema(title = "文件下载授权", description="文件下载授权")
public class FileDownloadAuth implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "file_id")
    @Schema(title = "文件ID")
    private String fileId;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户id")
    private String userCode;

    @Column(name = "AUTH_TIME")
    @Schema(title = "授权时间")
    private Date authTime;

    @Column(name = "AUTHOR")
    @Schema(title = "授权人")
    private String author;

    @Column(name = "AUTH_DESC")
    @Schema(title = "授权说明")
    private String authDesc;
}
