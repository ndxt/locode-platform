package net.locode.platform.workflow.po;

import com.centit.support.algorithm.StringBaseOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

@Data
@Entity
@Table(name = "f_flow_variable_instance")
@Schema(title = "流程变量实例")
public class FlowVariable implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Id
    @Column(name = "Run_Token")
    @Schema(title = "运行令牌")
    private String runToken;

    @Id
    @Column(name = "VAR_NAME")
    @Schema(title = "变量名")
    private String varName;

    @Column(name = "VAR_VALUE")
    @Schema(title = "变量值")
    private String varValue;

    @Column(name = "Var_Type")
    @Schema(title = "变量类型")
    private String varType;

    // Constructors
    public FlowVariable() {
    }

    /**
     * @param flowInstId 流程节点
     * @param runToken 令牌
     * @param varName 变量名
     * @param varValue 值
     * @param varType    E:集合 S:单个字符串
     */
    public FlowVariable(String flowInstId, String runToken, String varName, String varValue, String varType) {
        this.flowInstId = flowInstId;
        this.runToken = runToken;
        this.varName = varName;
        this.varValue = varValue;
        this.varType = varType;
    }

    public static String FLOW_VARIABLE_TYPE_COLLECTION = "E";
    public static String FLOW_VARIABLE_TYPE_SINGLE = "S";

    public List<String> getVarList() {
        if (FLOW_VARIABLE_TYPE_COLLECTION.equals(varType)) {
            return StringBaseOpt.objectToStringList(this.varValue);
        }
        List<String> sVS = new ArrayList<>();
        sVS.add(varValue);
        return sVS;
    }

    public void copy(FlowVariable other) {
        this.setFlowInstId(other.getFlowInstId());
        this.setRunToken(other.getRunToken());
        this.setVarName(other.getVarName());
        this.varValue = other.getVarValue();
        this.varType = other.getVarType();
    }

    public void copyNotNullProperty(FlowVariable other) {
        if (other.getFlowInstId() != null)
            this.setFlowInstId(other.getFlowInstId());
        if (StringUtils.isNotBlank(other.getRunToken()))
            this.setRunToken(other.getRunToken());
        if (other.getVarName() != null)
            this.setVarName(other.getVarName());
        if (other.getVarValue() != null)
            this.varValue = other.getVarValue();
        if (other.getVarType() != null)
            this.varType = other.getVarType();
    }

    public void clearProperties() {
        this.varValue = null;
        this.varType = null;
    }
}
