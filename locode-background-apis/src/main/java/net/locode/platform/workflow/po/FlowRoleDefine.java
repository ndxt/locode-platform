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
@Table(name = "f_flow_role_define")
@Schema(title = "流程角色定义", description="流程角色定义")
public class FlowRoleDefine implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_ROLE_ID")
    @Schema(title = "主键id", description = "主键id")
    private String flowRoleId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "关联的流程业务id")
    private String moduleId;

    @Column(name = "ROLE_CODE")
    @Schema(title = "办件角色code", description = "办件角色code")
    private String roleCode;

    @Column(name = "ROLE_NAME")
    @Schema(title = "办件角色名称", description = "办件角色名称")
    private String roleName;

    @Column(name = "FORMULA_CODE")
    @Schema(title = "办件角色的约束范围", description = "办件角色的约束范围")
    private String formulaCode;

    @Column(name = "ROLE_ORDER")
    @Schema(title = "办件角色排序", description = "办件角色排序")
    private Long roleOrder;

    @Column(name = "updator")
    @Schema(title = "修改人")
    private String updator;

    @Column(name = "LAST_UPATE_TIME")
    @Schema(title = "修改时间", description = "修改时间")
    private Date lastUpateTime;
}
