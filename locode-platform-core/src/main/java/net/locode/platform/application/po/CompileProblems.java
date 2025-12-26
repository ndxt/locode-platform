package net.locode.platform.application.po;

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
    @Schema(title = "主键", description = "主键")
    private String problemId;

    @Column(name = "relation_id")
    @Schema(title = "关联表id", description = "关联表id")
    private String relationId;

    @Column(name = "application_id")
    @Schema(title = "应用id", description = "应用id")
    private String applicationId;

    @Column(name = "problem_type")
    @Schema(title = "关联表类型 1：工作流 2：页面设计 3：api网关", description = "关联表类型 1：工作流 2：页面设计 3：api网关")
    private String problemType;

    @Column(name = "problem_level")
    @Schema(title = "问题等级", description = "警告、错误、致命错误")
    private String problemLevel;

    @Column(name = "problem_label")
    @Schema(title = "问题类型", description = "问题类型")
    private String problemLabel;

    @Column(name = "problem_content")
    @Schema(title = "问题备注", description = "问题备注")
    private String problemContent;

    @Column(name = "problem_state")
    @Schema(title = "问题状态", description = "问题状态")
    private String problemState;

    @Column(name = "check_time")
    @Schema(title = "检查时间", description = "检查时间")
    private Date checkTime;

    @Column(name = "check_user")
    @Schema(title = "检查人", description = "检查人")
    private String checkUser;

}
