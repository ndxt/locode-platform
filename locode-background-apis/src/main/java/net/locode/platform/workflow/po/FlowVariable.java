package net.locode.platform.workflow.po;

import com.centit.support.algorithm.StringBaseOpt;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.List;


/**
 * create by scaffold
 *
 * @author codefan@hotmail.com
 */
@Data
@Entity
@Table(name = "WF_FLOW_VARIABLE")
public class FlowVariable implements java.io.Serializable {
    private static final long serialVersionUID = 1L;

    @Column(name = "FLOW_INST_ID")
    @Id
    private String flowInstId;

    @Column(name = "RUN_TOKEN")
    private String runToken;
    @Column(name = "VAR_NAME")
    private String varName;

    @Column(name = "VAR_VALUE")
    private String varValue;

    @Column(name = "VAR_TYPE")
    //E:集合 S:单个字符串
    private String varType;

    // Constructors
    /**
     * default constructor
     */
    public FlowVariable() {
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
