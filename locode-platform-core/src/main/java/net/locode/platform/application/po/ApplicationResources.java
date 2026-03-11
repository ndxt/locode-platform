package net.locode.platform.application.po;

import com.centit.support.algorithm.BooleanBaseOpt;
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
@Table(name = "f_application_resources")
@Schema(title = "应用资源授权表")
public class ApplicationResources implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Id
    @Column(name = "resource_id")
    @Schema(title = "资源代码")
    private String resourceId;

    @Column(name = "top_unit")
    @Schema(title = "归属租户")
    private String topUnit;

    @Column(name = "resource_type")
    @Schema(title = "资源类别", description = "1 数据与服务 2 数据字典 /* 3 规则引擎 4 权限表达式 作为全局资源不和应用关联*/")
    private String resourceType;

    @Column(name = "ASSOCIATION_TYPE")
    @Schema(title = "关联类型", description = "R 只读关联，用于导入导出， W 可写关联")
    private String associationType;

    @Column(name = "allot_time")
    @Schema(title = "分配时间", description = "分配时间")
    private Date allotTime;

    @Column(name = "allot_user")
    @Schema(title = "分配人", description = "分配人")
    private String allotUser;

    @Column(name = "as_default")
    @Schema(title = "是否为默认关系数据库", description = "是否为默认关系数据库")
    private String asDefault;

    public ApplicationResources() {
        asDefault = BooleanBaseOpt.ONE_CHAR_FALSE;
        associationType = "R";
    }
}
