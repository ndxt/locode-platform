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
@Table(name = "f_flow_organize")
@Schema(title = "流程实例机构组织")
public class FlowOrganize implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Id
    @Column(name = "UNIT_CODE")
    @Schema(title = "机构代码")
    private String unitCode;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Column(name = "UNIT_ORDER")
    @Schema(title = "机构顺序")
    private Long unitOrder;

    @Column(name = "AUTH_DESC")
    @Schema(title = "授权描述")
    private String authDesc;

    @Column(name = "AUTH_TIME")
    @Schema(title = "授权时间")
    private Date authTime;

    /** default constructor */
    public FlowOrganize() {
    }

    public FlowOrganize(String flowInstId, String unitCode, String roleCode, Date  authtime) {
        this.flowInstId = flowInstId;
        this.unitCode = unitCode;
        this.roleCode = roleCode;
        this.authTime= authtime;
    }
}
