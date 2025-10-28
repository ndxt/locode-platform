package net.locode.platform.workflow.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_runtime_warning")
@Schema(title = "流程运行时预警信息", description="流程运行时预警信息")
public class FlowRuntimeWarning implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "WARNING_ID")
    @Schema(title = "预警ID")
    private String warningId;

    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Column(name = "NODE_INST_ID")
    @Schema(title = "节点实例ID")
    private String nodeInstId;

    @Column(name = "FLOW_STAGE_ID")
    @Schema(title = "流程阶段")
    private String flowStageId;

    @Column(name = "OBJ_TYPE")
    @Schema(title = "预警对象类型")
    private String objType;

    @Column(name = "WARNING_TYPE")
    @Schema(title = "预警类型")
    private String warningType;

    @Column(name = "WARNING_TIME")
    @Schema(title = "预警时间")
    private Date warningTime;

    @Column(name = "SEND_USERS")
    @Schema(title = "发送用户")
    private String sendUsers;

    @Column(name = "WARNING_MSG")
    @Schema(title = "预警消息")
    private String warningMsg;
}
