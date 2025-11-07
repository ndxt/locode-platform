package net.locode.platform.dde.model;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 循环节点信息实例
 * TODO 这个需要 和 所有的节点一样，重构
 */
@Schema(title = "循环节点信息实例")
@Data
@Deprecated
public class CycleVo {

    @Schema(title = "节点id")
    private String id;

    @Schema(title = "节点类型")
    private String type;

    @Schema(title = "循环类型: foreach, range")
    private String cycleType;

    @Schema(title = "区间循环:循环初始值,默认0")
    private String rangeBegin;

    @Schema(title = "区间循环:循环结束值，不包含这个值")
    private String rangeEnd;

    @Schema(title = "区间循环:每次循环递增值，默认1")
    private String rangeStep;

    @Schema(title = "数据对象")
    private String source;

    @Schema(title = "数组迭代循环:子集数据字段名")
    private String  subsetFieldName;

    @Schema(title = "赋值类型：复制或者引用  1:复制  2：引用")
    private String assignType;


    private Integer intRangeBegin;

    private Integer intRangeEnd;

    private Integer intRangeStep;

    public CycleVo(){
        intRangeBegin = 0;
        intRangeStep = 1;
        assignType = "2";
    }
}
