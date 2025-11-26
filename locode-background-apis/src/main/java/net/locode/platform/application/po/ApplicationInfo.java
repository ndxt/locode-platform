package net.locode.platform.application.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_APPLICATION_INFO")
@Schema(title = "应用信息对象")
public class ApplicationInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "APP_NAME")
    @Schema(title = "应用名")
    private String appName;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户(顶级)机构")
    @NotBlank
    private String topUnit;

    @Column(name = "APP_STATUS")
    @Schema(title = "应用状态")
    private String appStatus;

    @Column(name = "APP_TYPE")
    @Schema(title = "应用类型")
    private String appType;

    @Column(name = "APP_ROUTE")
    @Schema(title = "应用路由")
    private String appRoute;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "git_config")
    @Schema(title = "代码资源库配置")
    private String gitConfig;

    @Column(name = "IM_GROUP_ID")
    @Schema(title = "即时消息用户组")
    private String imGroupId;

    @Column(name = "LOGO_FILE_ID")
    @Schema(title = "LOGO文件")
    private String logoFileId;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "APP_SET_UP")
    @Schema(title = "应用设置", description = "对应page_flow")
    private String appSetUp;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "Export_config")
    @Schema(title = "应用导出关系信息", description = "用于应用导出, 包括：数据字典、规则 等，不包括 服务资源")
    private String exportConfig;

    @Column(name = "CREATOR")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "LAST_UPDATOR")
    @Schema(title = "最后修改人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "修改时间")
    private Date lastUpdateTime;

    @Schema(title = "项目经理", description = "项目经理")
    @Transient
    private String projectManager;
}
