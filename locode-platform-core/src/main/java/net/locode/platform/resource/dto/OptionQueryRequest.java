package net.locode.platform.resource.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Map;

@Data
@Schema(title = "统一选项查询参数")
public class OptionQueryRequest implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "选项来源", description = "dictionary、unit、user、unitUser")
    private String source;

    @Schema(title = "应用ID", description = "可选；用于从已授权应用解析租户上下文")
    private String applicationId;

    @Schema(title = "管理租户", description = "无应用上下文的管理页面所选租户，服务端验证调用方权限")
    private String topUnit;

    @Schema(title = "数据字典代码", description = "source 为 dictionary 时必填")
    private String catalogCode;

    @Schema(title = "代码或名称关键字")
    private String keyword;

    @Schema(title = "限定机构代码")
    private String unitCode;

    @Schema(title = "是否包含限定机构的全部下级机构")
    private Boolean includeSubUnits;

    @Schema(title = "权限表达式", description = "与 formulaCode 互斥")
    private String formula;

    @Schema(title = "预定义权限表达式代码", description = "与 formula 互斥")
    private String formulaCode;

    @Schema(title = "权限表达式计算参数")
    private Map<String, Object> calcParams;

    @Schema(title = "页码", defaultValue = "1")
    private Integer pageNo;

    @Schema(title = "每页条数", defaultValue = "50", maximum = "200")
    private Integer pageSize;
}
