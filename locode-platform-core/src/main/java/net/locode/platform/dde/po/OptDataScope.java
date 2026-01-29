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

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_OPT_DATA_SCOPE")
@Schema(title = "操作数据范围")
public class OptDataScope implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "OPT_SCOPE_CODE")
    @Schema(title = "数据权限")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String optScopeCode;

    @Column(name = "SCOPE_NAME")
    @Schema(title = "数据权限名称")
    private String scopeName;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块")
    private String moduleId;

    @Column(name = "FILTER_CONDITION")
    @Schema(title = "过滤条件", description = "条件语句，可以有的参数 [currentUser] 用户信息 [userRanks] 用户职务 [userUnits] 用户机构代码")
    private String filterCondition;

    @Column(name = "SCOPE_MEMO")
    @Schema(title = "数据权限说明", description = "数据权限说明")
    private String scopeMemo;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
