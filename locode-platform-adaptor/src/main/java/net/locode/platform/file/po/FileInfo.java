package net.locode.platform.file.po;

import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.alibaba.fastjson2.writer.ObjectWriter;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.file.FileType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.lang.reflect.Type;
import java.util.Date;

@Data
@Entity
@Table(name = "F_file_info")
@Schema(title = "文件信息")
public class FileInfo {

    @Id
    @Column(name = "file_id")
    @Schema(title = "文件ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String fileId;

    @Column(name = "file_md5")
    @Schema(title = "文件MD5编码", description = "文件MD5编码")
    private String fileMd5;

    @Column(name = "top_unit")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "file_name")
    @Schema(title = "原始文件名称", description = "原始文件名称")
    private String fileName;

    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    private String libraryId;

    @Column(name = "folder_id")
    @Schema(title = "文件夹id", description = "文件夹id")
    private String folderId;

    @Column(name = "file_catalog")
    @Schema(title = "A:应用 B:组件 C:运行（附件）", description = "A:应用 B:组件 C:运行")
    private String fileCatalog;

    @Column(name = "file_type")
    @Schema(title = "文件后缀名", description = "文件后缀名")
    private String fileType;

    @Column(name = "file_Desc")
    @Schema(title = "文件内容描述")
    private String fileDesc;

    @Column(name = "file_state")
    @Schema(title = "C : 正在上传  N : 正常 Z:空文件 F:文件上传失败", description = "C : 正在上传  N : 正常 Z:空文件 F:文件上传失败")
    private String fileState;

    @Column(name = "file_size")
    @Schema(title = "文件大小")
    private Long fileSize;

    @Column(name = "download_times")
    @Schema(title = "下载次数")
    private Long downloadTimes;

    @Column(name = "application_id")
    @Schema(title = "关联应用ID")
    private String applicationId;

    @Column(name = "module_id")
    @Schema(title = "模块，或者表", description = "模块，或者表")
    private String moduleId;

    @Column(name = "opt_tag")
    @Schema(title = "一般用于关联到业务主体", description = "一般用于关联到业务主体")
    private String optTag;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @JSONField(serializeUsing = LastUpdateTimeWriter.class)
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "file_owner")
    @Schema(title = "文件属主")
    private String fileOwner;

    @Column(name = "file_unit")
    @Schema(title = "文件所属机构")
    private String fileUnit;

    @Column(name = "preview_file_md5")
    @Schema(title = "预览文件MD5")
    private String previewFileMd5;

    @Column(name = "preview_type")
    @Schema(title = "预览文件类别：pdf ： pdf只读文件", description = "pdf只读文件")
    private String previewType;

    @Schema(title = "文件夹路径", description = "文件夹路径")
    private String folderPath;

    public String getFileType() {
        if (StringUtils.isBlank(this.fileType) && StringUtils.isNotBlank(fileName)){
            return FileType.getFileExtName(fileName);
        }
        return this.fileType;
    }

    public FileInfo(){
        downloadTimes = 1L;
        fileState = "N";
    }

    public void addDownloadTimes() {
        if (this.downloadTimes == null) {
            downloadTimes = 1L;
        } else {
            downloadTimes += 1;
        }
    }

    public void copyNotNullProperty(FileInfo other) {
        if (StringUtils.isNotBlank(other.getFileMd5())) {
            this.fileMd5 = other.getFileMd5();
        }

        if (StringUtils.isNotBlank(other.getFileId())) {
            this.fileId = other.getFileId();
        }

        if (StringUtils.isNotBlank(other.getFileState())) {
            this.fileState = other.getFileState();
        }

        if (StringUtils.isNotBlank(other.getFileName())) {
            this.fileName = other.getFileName();
        }

        if (StringUtils.isNotBlank(other.getFileType())) {
            this.fileType = other.getFileType();
        }
        this.fileSize = other.getFileSize();
        /**
         * C : 正在上传  N : 正常 Z:空文件 F:文件上传失败  D:已删除
         */
        if (StringUtils.isNotBlank(other.getFileState())) {
            this.fileState = other.getFileState();
        }
        if (StringUtils.isNotBlank(other.getFileDesc())) {
            this.fileDesc = other.getFileDesc();
        }
        //this.indexState = other.getIndexState();
        //this.downloadTimes = other.getDownloadTimes();
        if (StringUtils.isNotBlank(other.getApplicationId())) {
            this.applicationId = other.getApplicationId();
        }
        if (StringUtils.isNotBlank(other.getModuleId())) {
            this.moduleId = other.getModuleId();
        }

        if (StringUtils.isNotBlank(other.getOptTag())) {
            this.optTag = other.getOptTag();
        }
        if (StringUtils.isNotBlank(other.getFileOwner())) {
            this.fileOwner = other.getFileOwner();
        }

        if (StringUtils.isNotBlank(other.getFileUnit())) {
            this.fileUnit = other.getFileUnit();
        }

        if (StringUtils.isNotBlank(other.getLibraryId())) {
            this.libraryId = other.getLibraryId();
        }
        if (StringUtils.isNotBlank(other.getFileMd5())) {
            this.fileMd5 = other.getFileMd5();
        }
    }

    /** Keep the HTTP epoch value without Fastjson's null-unsafe millis conversion to JSONObject. */
    public static final class LastUpdateTimeWriter implements ObjectWriter<Date> {
        @Override
        public void write(JSONWriter writer, Object value, Object fieldName, Type fieldType, long features) {
            if (value == null) {
                writer.writeNull();
            } else {
                writer.writeInt64(((Date) value).getTime());
            }
        }
    }
}
