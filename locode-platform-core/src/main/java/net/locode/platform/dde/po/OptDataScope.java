package net.locode.platform.dde.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "F_OPT_DATA_SCOPE")
@Schema(title = "操作数据范围")
public class OptDataScope {

    @Id
    @Column(name = "OPT_SCOPE_CODE", nullable = false, length = 16)
    @Schema(title = "数据权限")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String optScopeCode;

    @Column(name = "SCOPE_NAME", length = 64)
    @Schema(title = "数据权限名称")
    private String scopeName;

    @Column(name = "MODULE_ID", nullable = false, length = 16)
    @Schema(title = "业务模块")
    private String moduleId;

    @Column(name = "FILTER_CONDITION", nullable = false, length = 1024)
    @Schema(title = "过滤条件", description = "SQL where 片段，varchar(1024) NOT NULL。占位符：[表名.字段] 引用列；{currentUser|userUnits|userRanks|userStations|topUnitCode|subUnits|allSubUnits|...} 引用上下文变量或机构表达式")
    private String filterCondition;

    @Column(name = "SCOPE_MEMO", length = 1024)
    @Schema(title = "数据权限说明", description = "数据权限说明")
    private String scopeMemo;

    @Column(name = "last_updator", length = 32)
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
