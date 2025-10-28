package net.locode.platform.workflow.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_define")
@Schema(title = "流程定义")
public class FlowInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_CODE")
    @Schema(title = "流程代码")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String flowCode;

    @Id
    @Column(name = "flow_version")
    @Schema(title = "版本")
    private Long flowVersion;

    @Column(name = "FLOW_NAME")
    @Schema(title = "流程名称")
    private String flowName;

    @Column(name = "FLOW_CLASS")
    @Schema(title = "流程类别")
    private String flowClass;

    @Column(name = "FLOW_Publish_TIME")
    @Schema(title = "流程发布时间")
    private Date flowPublishTime;

    @Column(name = "FLOW_STATE")
    @Schema(title = "流程状态")
    private String flowState;

    @Column(name = "FLOW_JSON_DESC")
    @Schema(title = "流程图描述json")
    private String flowJsonDesc;

    @Column(name = "Time_Limit")
    @Schema(title = "时间限制")
    private String timeLimit;

    @Column(name = "Expire_Opt")
    @Schema(title = "预期操作")
    private String expireOpt;

    @Column(name = "Warning_Param")
    @Schema(title = "预警参数")
    private String warningParam;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块代码")
    private String moduleId;

    @Column(name = "AT_PUBLISH_DATE")
    @Schema(title = "定时发布时间")
    private Date atPublishDate;

    @Column(name = "APP_ID")
    @Schema(title = "关联应用")
    private String appId;

    @Column(name = "FIRST_NODE_ID")
    @Schema(title = "首节点ID")
    private String firstNodeId;

    @Column(name = "flow_tag")
    @Schema(title = "流程标签")
    private String flowTag;

    @Column(name = "FLOW_DESC")
    @Schema(title = "流程描述")
    private String flowDesc;

    @Column(name = "SOURCE_ID")
    @Schema(title = "源头追踪ID-用于备份")
    private String sourceId;
}
