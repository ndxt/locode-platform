package net.locode.platform.workflow.po;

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
@Table(name = "f_role_relegate")
@Schema(title = "行政角色委托（用于工作流）", description="这里的role 为框架的行政角色不是 办件的 flow_role")
public class RoleRelegate implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "RELEGATE_ID")
    @Schema(title = "委托ID")
    private String relegateId;

    @Column(name = "GRANTOR")
    @Schema(title = "委托人")
    private String grantor;

    @Column(name = "GRANTEE")
    @Schema(title = "被委托人")
    private String grantee;

    @Column(name = "RELEGATE_STATUS")
    @Schema(title = "委托状态", description = "T-有效/启用 F-无效/禁用")
    private String relegateStatus;

    @Column(name = "RELEGATE_TIME")
    @Schema(title = "委托时间")
    private Date relegateTime;

    @Column(name = "EXPIRE_TIME")
    @Schema(title = "过期时间")
    private Date expireTime;

    @Column(name = "UNIT_CODE")
    @Schema(title = "机构代码")
    private String unitCode;

    @Column(name = "ROLE_TYPE")
    @Schema(title = "角色类型", description = "XZ-行政角色 GW-岗位角色 BJ-项目/办件角色 EN-角色表达式 SF-预存表达式 RO-系统功能权限角色 OP-整模块委托")
    private String roleType;

    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "grant_Desc")
    @Schema(title = "委托描述")
    private String grantDesc;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "应用ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块")
    private String moduleId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户代码")
    private String topUnit;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    public void copy(RoleRelegate other) {

        this.relegateId = other.getRelegateId();
        this.topUnit = other.getTopUnit();
        this.grantor = other.getGrantor();
        this.grantee = other.getGrantee();
        this.relegateStatus = other.getRelegateStatus();
        this.relegateTime = other.getRelegateTime();
        this.expireTime = other.getExpireTime();
        this.unitCode = other.getUnitCode();
        this.roleType = other.getRoleType();
        this.roleCode = other.getRoleCode();
        this.grantDesc = other.getGrantDesc();
        this.lastUpdator = other.getLastUpdator();
        this.lastUpdateTime = other.getLastUpdateTime();
        this.applicationId = other.getApplicationId();
        this.moduleId = other.getModuleId();
    }
}
