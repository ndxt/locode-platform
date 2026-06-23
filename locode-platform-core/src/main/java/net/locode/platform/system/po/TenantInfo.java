package net.locode.platform.system.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "f_tenant_info")
@Schema(title = "租户信息表")
public class TenantInfo {

    @Id
    @Column(name = "top_unit")
    @Schema(title = "租户机构代码")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:T")
    private String topUnit;

    @Column(name = "tenant_name")
    @Schema(title = "租户名称")
    private String tenantName;

    @Column(name = "tenant_route")
    @Schema(title = "租户路由")
    private String tenantRoute;

    @Column(name = "own_user")
    @Schema(title = "租户所有人")
    private String ownUser;

    @Column(name = "tenant_status")
    @Schema(title = "租户状态", description = "T-正常 F-已注销")
    private String tenantStatus;

    @Column(name = "tenant_desc")
    @Schema(title = "租户描述")
    private String tenantDesc;

    @Column(name = "use_limit_time")
    @Schema(title = "使用时间限制")
    private Date useLimitTime;

    @Column(name = "tenant_fee")
    @Schema(title = "剩余费用")
    private Long tenantFee;

    @Column(name = "service_number_limit")
    @Schema(title = "服务数量限制")
    private Long serviceNumberLimit;

    @Column(name = "app_number_limit")
    @Schema(title = "应用数量限制")
    private Long appNumberLimit;

    @Column(name = "file_space_limit")
    @Schema(title = "文件空间限制")
    private Long fileSpaceLimit;

    @Column(name = "FILE_SPACE_SIZE")
    @Schema(title = "文件空间大小")
    private Long fileSpaceSize;

    @Column(name = "FILE_SPACE_STAT_TIME")
    @Schema(title = "文件空间统计时间")
    private Date fileSpaceStatTime;

    @Column(name = "data_space_limit")
    @Schema(title = "数据空间限制，暂未启动")
    private Long dataSpaceLimit;

    @Column(name = "user_number_limit")
    @Schema(title = "用户数量限制")
    private Long userNumberLimit;

    @Column(name = "unit_number_limit")
    @Schema(title = "机构数量限制")
    private Long unitNumberLimit;

    @Column(name = "gateway_url")
    @Schema(title = "租户门户入口", description = "source_url")
    private String gatewayUrl;

    @Column(name = "LOGO_FILE_ID")
    @Schema(title = "租户logo文件")
    private String logoFileId;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
