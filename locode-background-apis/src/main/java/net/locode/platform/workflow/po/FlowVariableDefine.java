package net.locode.platform.workflow.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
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
@Table(name = "f_flow_variable_define")
@Schema(title = "流程变量定义")
public class FlowVariableDefine implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_VARIABLE_ID")
    @Schema(title = "主键id", description = "主键id")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String flowVariableId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块ID", description = "关联的流程业务id")
    private String moduleId;

    @Column(name = "VAR_VALUE")
    @Schema(title = "变量名", description = "变量名")
    private String varValue;

    @Column(name = "VAR_DESC")
    @Schema(title = "变量中文描述", description = "变量中文描述")
    private String varDesc;

    @Column(name = "VAR_TYPE")
    @Schema(title = "变量类型：E:集合 S:单值", description = "变量类型：E:集合 S:单值")
    private String varType;

    @Column(name = "DEFAULT_VALUE")
    @Schema(title = "变量默认值", description = "变量默认值")
    private String defaultValue;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "修改时间", description = "修改时间")
    private Date lastUpdateTime;
}
