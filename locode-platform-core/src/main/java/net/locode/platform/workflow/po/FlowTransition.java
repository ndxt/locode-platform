package net.locode.platform.workflow.po;

import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Entity
@Table(name = "F_Flow_Transition")
@Schema(title = "流程的节点流转", description="流程的节点流转")
public class FlowTransition implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "TRANS_ID")
    @Schema(title = "流转ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String transId;

    @Column(name = "FLOW_VERSION")
    @Schema(title = "流程版本")
    private Integer flowVersion;

    @Column(name = "FLOW_CODE")
    @Schema(title = "流程代码")
    private String flowCode;

    @Column(name = "TRANS_NAME")
    @Schema(title = "流转名称")
    private String transName;

    @Column(name = "START_NODE_ID")
    @Schema(title = "开始节点")
    private String startNodeId;

    @Column(name = "END_NODE_ID")
    @Schema(title = "结束节点")
    private String endNodeId;

    @Column(name = "TRANS_CONDITION")
    @Schema(title = "流转条件")
    private String transCondition;

    @Column(name = "TRANS_DESC")
    @Schema(title = "流转说明")
    private String transDesc;

    @Column(name = "Limit_Type")
    @Schema(title = "时间限制类型")
    private String limitType;

    @Column(name = "Time_Limit")
    @Schema(title = "时间限制")
    private String timeLimit;

    @Column(name = "can_ignore")
    @Schema(title = "是否可以忽略")
    private Boolean canIgnore;

    @JSONField(serialize=false)
    @Transient
    private FlowInfo flowDefine;

    // Constructors
    /** default constructor */
    public FlowTransition() {
        this.canIgnore= true;
        this.limitType = NodeInfo.TIME_LIMIT_TYPE_IGNORE;
    }

    public void copy(FlowTransition other){
        //this.setTransId(other.getTransId());
        this.setFlowDefine(other.getFlowDefine());
        this.transName = other.getTransName();
        this.transDesc = other.getTransDesc();
        this.startNodeId = other.getStartNodeId();
        this.endNodeId = other.getEndNodeId();
        this.transCondition = other.getTransCondition();
        this.limitType = other.getLimitType();
        this.timeLimit = other.getTimeLimit();
        this.canIgnore= other.getCanIgnore();
    }

    public void copyNotNullProperty(FlowTransition other){
        /*if( other.getTransId() != null)
            this.setTransId(other.getTransId());*/
        if( other.getFlowDefine() != null)
            this.setFlowDefine(other.getFlowDefine());
        if( other.getTransName() != null)
            this.transName = other.getTransName();
        if( other.getTransDesc() != null)
            this.transDesc = other.getTransDesc();
        if( other.getStartNodeId() != null)
            this.startNodeId = other.getStartNodeId();
        if( other.getEndNodeId() != null)
            this.endNodeId = other.getEndNodeId();
        if( other.getTransCondition() != null)
            this.transCondition = other.getTransCondition();
        if( other.getLimitType() != null)
            this.limitType= other.getLimitType();
        if( other.getTimeLimit() != null)
            this.limitType= other.getTimeLimit();
        if( other.getCanIgnore() != null)
            this.canIgnore= other.getCanIgnore();
    }


}
