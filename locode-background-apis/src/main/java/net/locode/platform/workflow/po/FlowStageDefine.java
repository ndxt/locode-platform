package net.locode.platform.workflow.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Entity
@Table(name = "F_FLOW_STAGE_DEFINE")
@Schema(title = "流程阶段定义")
public class FlowStageDefine implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "STAGE_ID")
    @Schema(title = "阶段ID")
    private String stageId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID")
    private String moduleId;

    @Column(name = "STAGE_CODE")
    @Schema(title = "阶段代码")
    private String stageCode;

    @Column(name = "STAGE_NAME")
    @Schema(title = "阶段名称")
    private String stageName;

    @Column(name = "Time_Limit")
    @Schema(title = "时间限制")
    private String timeLimit;

    @Column(name = "Expire_Opt")
    @Schema(title = "超时操作")
    private String expireOpt;

    @Column(name = "STAGE_ORDER")
    @Schema(title = "阶段排序")
    private Long stageOrder;

    @Column(name = "EXPIRE_CALL_API")
    @Schema(title = "超时调用API")
    private String expireCallApi;

    @Column(name = "Warning_Param")
    @Schema(title = "预警参数")
    private String warningParam;
}
