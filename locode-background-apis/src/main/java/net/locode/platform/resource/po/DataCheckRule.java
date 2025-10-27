package net.locode.platform.resource.po;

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
@Table(name = "F_DATA_CHECK_RULE")
@Schema(title = "数据验证规则")
public class DataCheckRule implements Serializable {

    public static final String CHECK_VALUE_TAG ="checkValue";

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "RULE_ID")
    @Schema(title = "规则ID", description = "规则ID")
    private String ruleId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户", description = "所属租户")
    private String topUnit;

    @Column(name = "RULE_TYPE")
    @Schema(title = "规则类别", description = "规则类别")
    private String ruleType;

    @Column(name = "RULE_NAME")
    @Schema(title = "规则名称", description = "规则名称")
    private String ruleName;

    @Column(name = "RULE_FORMULA")
    @Schema(title = "规则脚本", description = "规则脚本")
    private String ruleFormula;

    @Column(name = "RULE_PARAM_SUM")
    @Schema(title = "规则参数个数", description = "规则参数个数")
    private Integer ruleParamSum;

    @Column(name = "RULE_PARAM_DESC")
    @Schema(title = "规则参数说明，名称、类型 json", description = "规则参数说明，名称、类型 json")
    private String ruleParamDesc;

    @Column(name = "FAULT_MESSAGE")
    @Schema(title = "不符合提示信息", description = "不符合提示信息")
    private String faultMessage;

    @Column(name = "RULE_DESC")
    @Schema(title = "规则使用说明", description = "规则使用说明")
    private String ruleDesc;

    @Column(name = "source_id")
    @Schema(title = "源头 ID")
    private String sourceId;
}
