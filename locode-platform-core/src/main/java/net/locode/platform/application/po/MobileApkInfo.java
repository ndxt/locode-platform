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
@Table(name = "F_MOBILE_APK_INFO")
@Schema(title = "移动应用APP安装包信息", description="移动应用APP安装包信息")
public class MobileApkInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APK_ID")
    @Schema(title = "应用安装包id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String apkId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "关联应用")
    private String applicationId;

    @Column(name = "APK_TYPE")
    @Schema(title = "设备类别")
    private String apkType;

    @Column(name = "APK_VERSION")
    @Schema(title = "发行版本号")
    private String apkVersion;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "PUBLISH_DATE")
    @Schema(title = "发型日期")
    private Date publishDate;

    @Column(name = "PUBLISH_DESC")
    @Schema(title = "发行版本描述")
    private String publishDesc;

    @Column(name = "APK_FILE_NAME")
    @Schema(title = "安装包文件名")
    private String apkFileName;

    @Column(name = "APK_FILE_ID")
    @Schema(title = "文件id")
    private String apkFileId;

    @Column(name = "APK_FILE_SIZE")
    @Schema(title = "文件大小")
    private Long apkFileSize;

    @Column(name = "CREATOR")
    @Schema(title = "上传人员")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "上传时间")
    private Date createTime;
}
