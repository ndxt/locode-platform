package net.locode.platform.application.po;

import com.centit.support.database.orm.GeneratorTime;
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
@Table(name = "F_COMPILE_PROBLEMS")
@Schema(title = "编译问题列", description="页面、API、工作流编译错误")
public class CompileProblems implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "problem_id")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Schema(title = "主键", description = "主键")
    private String problemId;

    @Column(name = "problem_type")
    @Schema(title = "关联表类型 1：工作流 2：页面设计 3：api网关", description = "关联表类型 1：工作流 2：页面设计 3：api网关")
    private String problemType;

    @Column(name = "relation_id")
    @Schema(title = "关联表(对象)id", description = "关联表id")
    private String relationId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID", description = "应用id")
    private String applicationId;

    @Column(name = "problem_level")
    @Schema(title = "问题等级", description = "警告、错误、致命错误")
    private String problemLevel;

    @Column(name = "problem_location")
    @Schema(title = "问题定位", description = "问题类型")
    private String problemLocation;

    @Column(name = "problem_content")
    @Schema(title = "问题描述", description = "问题描述")
    private String problemContent;

    @Column(name = "problem_state")
    @Schema(title = "问题状态", description = "问题状态")
    private String problemState;

    @Column(name = "check_time")
    @Schema(title = "检查时间", description = "检查时间")
    private Date checkTime;
}
