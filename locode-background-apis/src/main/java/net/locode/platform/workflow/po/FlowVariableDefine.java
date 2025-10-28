package net.locode.platform.workflow.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_variable_define")
@Schema(title = "流程变量定义")
public class FlowVariableDefine implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_VARIABLE_ID")
    @Schema(title = "主键id", description = "主键id")
    private String flowVariableId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "关联的流程业务id")
    private String moduleId;

    @Column(name = "VARIABLE_NAME")
    @Schema(title = "变量名", description = "变量名")
    private String variableName;

    @Column(name = "VARIABLE_DESC")
    @Schema(title = "变量中文描述", description = "变量中文描述")
    private String variableDesc;

    @Column(name = "VARIABLE_TYPE")
    @Schema(title = "变量类型：E:集合 S:单值", description = "变量类型：E:集合 S:单值")
    private String variableType;

    @Column(name = "DEFAULT_VALUE")
    @Schema(title = "变量默认值", description = "变量默认值")
    private String defaultValue;

    @Column(name = "MODIFY_TIME")
    @Schema(title = "修改时间", description = "修改时间")
    private Date modifyTime;
}
