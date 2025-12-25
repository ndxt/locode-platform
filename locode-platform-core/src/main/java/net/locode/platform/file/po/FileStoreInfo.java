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
@Table(name = "F_file_store_info")
@Schema(title = "文件存储信息")
public class FileStoreInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "file_md5")
    @Schema(title = "文件MD5编码", description = "文件MD5编码")
    private String fileMd5;

    @Column(name = "file_store_path")
    @Schema(title = "文件存储位置", description = "文件存储位置")
    private String fileStorePath;

    @Column(name = "file_size")
    @Schema(title = "文件大小", description = "文件大小")
    private Long fileSize;

    @Column(name = "file_reference_count")
    @Schema(title = "文件引用次数", description = "文件引用次数")
    private Integer fileReferenceCount;

    @Column(name = "is_temp")
    @Schema(title = "是否临时文件", description = "是否临时文件")
    private Boolean isTemp;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;

    public FileStoreInfo() {
        fileReferenceCount = 1;
        isTemp = false;
    }
}
