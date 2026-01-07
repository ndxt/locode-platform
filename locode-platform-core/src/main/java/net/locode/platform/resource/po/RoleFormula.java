package net.locode.platform.resource.po;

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
@Table(name = "f_role_formula")
@Schema(title = "预定义权限表达式", description="预定义权限表达式")
public class RoleFormula implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FORMULA_CODE")
    @Schema(title = "表达式代码")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String formulaCode;

    @Column(name = "FORMULA_NAME")
    @Schema(title = "表达式名称")
    private String formulaName;

    @Column(name = "ROLE_FORMULA")
    @Schema(title = "权限表达式")
    private String roleFormula;

    @Column(name = "ROLE_TYPE")
    @Schema(title = "表达式类别", description = "用户/权限")
    private String roleType;

    @Column(name = "top_unit")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "FORMULA_DESC")
    @Schema(title = "表达式描述")
    private String formulaDesc;

    @Column(name = "SOURCE_ID")
    @Schema(title = "源头追踪ID-用于备份")
    private String sourceId;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "last_update_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
