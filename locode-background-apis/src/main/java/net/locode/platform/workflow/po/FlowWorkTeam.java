package net.locode.platform.workflow.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dicitionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * create by scaffold
 * @author codefan@hotmail.com
 */
@Data
@Entity
@Table(name = "f_flow_work_team")
@Schema(title = "流程办件角色成员", description="wf_team")
public class FlowWorkTeam implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "用户代码")
    @DictionaryMap(value="userCode", fieldName="userName")
    private String userCode;

    @Column(name = "RUN_TOKEN")
    @Schema(title = "运行令牌")
    private String runToken;

    @Column(name = "USER_ORDER")
    @Schema(title = "用户顺序")
    private Long userOrder;

    @Column(name = "AUTH_DESC")
    @Schema(title = "授权描述")
    private String authDesc;

    @Column(name = "AUTH_TIME")
    @Schema(title = "授权时间")
    private Date authTime;

    /** default constructor */
    public FlowWorkTeam() {
    }

    public FlowWorkTeam(String wfinstid, String usercode, String rolecode, String runToken, Date  authtime) {
        this.flowInstId = wfinstid;
        this.userCode = usercode;
        this.roleCode = rolecode;
        this.runToken = runToken;
        this.authTime= authtime;
    }

    public void copy(FlowWorkTeam other){
        this.setFlowInstId(other.getFlowInstId());
        this.setUserCode(other.getUserCode());
        this.setRoleCode(other.getRoleCode());
        this.setRunToken(other.getRunToken());
        this.authDesc= other.getAuthDesc();
        this.authTime= other.getAuthTime();
        this.userOrder = other.getUserOrder();
    }

    public void copyNotNullProperty(FlowWorkTeam other){
        if( other.getFlowInstId() != null)
            this.setFlowInstId(other.getFlowInstId());
        if( other.getUserCode() != null)
            this.setUserCode(other.getUserCode());
        if( other.getRoleCode() != null)
            this.setRoleCode(other.getRoleCode());
        if (StringUtils.isNotBlank(other.getRunToken()))
            this.setRunToken(other.getRunToken());
        if( other.getAuthDesc() != null)
            this.authDesc= other.getAuthDesc();
        if( other.getAuthTime() != null)
            this.authTime= other.getAuthTime();
        if( other.getUserOrder() != null)
            this.userOrder = other.getUserOrder();
    }
}
