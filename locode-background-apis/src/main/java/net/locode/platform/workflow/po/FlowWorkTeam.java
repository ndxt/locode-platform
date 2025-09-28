package net.locode.platform.workflow.po;


import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dicitionary.DictionaryMap;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;

/**
 * create by scaffold
 * @author codefan@hotmail.com
 */
@Data
@Entity
@Table(name="WF_TEAM")
public class FlowWorkTeam implements java.io.Serializable {
    private static final long serialVersionUID =  1L;

    /**flowInstId 或者 flowGroupId */
    @Id
    @Column(name = "FLOW_INST_ID")
   // @ApiModelProperty(value = "流程实例id",required = true)
    private String flowInstId;

    @DictionaryMap(value="userCode", fieldName="userName")
    @Column(name = "USER_CODE")
   // @ApiModelProperty(value = "用户编号",required = true)
    private String userCode;

    @Column(name = "ROLE_CODE")
   // @ApiModelProperty(value = "办件角色编码",required = true)
    private String roleCode;



    @Column(name = "RUN_TOKEN")
   // @ApiModelProperty(value = "运行令牌")
    private String runToken;

    @Column(name = "AUTH_DESC")
   // @ApiModelProperty(value = "办件角色描述")
    private String  authDesc;

    @Column(name = "AUTH_TIME")
   // @ApiModelProperty(value = "设置时间")
    private Date  authTime;

    @Column(name = "USER_ORDER")
   // @ApiModelProperty(value = "角色排序")
    private Long userOrder;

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
