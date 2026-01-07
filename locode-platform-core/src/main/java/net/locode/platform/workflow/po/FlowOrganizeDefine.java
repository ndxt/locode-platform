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
@Table(name = "f_flow_organize_define")
@Schema(title = "流程组织定义")
public class FlowOrganizeDefine implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID")
    private String moduleId;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "ROLE_NAME")
    @Schema(title = "角色名称")
    private String roleName;

    @Column(name = "ROLE_ORDER")
    @Schema(title = "角色顺序")
    private Long roleOrder;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间", description = "最后更新时间")
    private Date lastUpdateTime;
}
